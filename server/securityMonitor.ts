import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { auditLog } from './audit';
import {
  computeSha256,
  SealedEnvelope,
  sealBufferAes256Gcm,
  shortDigest,
  unsealBufferAes256Gcm,
} from './crypto';
import {
  atomicWriteSecureFile,
  inspectFileSignature,
  MAX_UPLOAD_BYTES,
  resolveMimeTypeForFile,
  resolveSafeFolderDir,
  resolveSafeVaultFileInFolder,
  resolveSafeVaultPath,
  SecurityValidationError,
  validateFileName,
  validateFolderPath,
} from './validation';

export interface VaultDiskRecord {
  id: string;
  name: string;
  folder: string;
  mimeType: string;
  category: string;
  sizeBytes: number;
  sha256: string;
  encrypted: boolean;
  quarantined: boolean;
  trashed: boolean;
  suspiciousFlags: string[];
  createdAt: string;
  updatedAt: string;
}

export class SecurityMonitorService {
  private readonly vaultRoot: string;
  private readonly trashDir: string;
  private readonly quarantineDir: string;
  private readonly snapshotDir: string;
  private readonly indexFilePath: string;
  private mutationTimestamps: number[] = [];
  private records = new Map<string, VaultDiskRecord>();
  private bulkAnomalyActive = false;

  constructor(rootDir = path.resolve(process.cwd(), 'vault_storage')) {
    this.vaultRoot = rootDir;
    this.trashDir = path.join(this.vaultRoot, '.trash');
    this.quarantineDir = path.join(this.vaultRoot, '.quarantine');
    this.snapshotDir = path.join(this.vaultRoot, '.snapshots');
    this.indexFilePath = path.join(this.vaultRoot, '.vault-index.json');
    this.ensureDirectories();
    this.loadIndex();
  }

  private ensureDirectories(): void {
    for (const dir of [this.vaultRoot, this.trashDir, this.quarantineDir, this.snapshotDir]) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      }
    }
  }

  private loadIndex(): void {
    try {
      if (fs.existsSync(this.indexFilePath)) {
        const lstat = fs.lstatSync(this.indexFilePath);
        if (!lstat.isSymbolicLink() && lstat.isFile()) {
          const parsed = JSON.parse(fs.readFileSync(this.indexFilePath, 'utf8')) as VaultDiskRecord[];
          if (Array.isArray(parsed)) {
            for (const rec of parsed) {
              if (rec && typeof rec.name === 'string') {
                this.records.set(rec.name, {
                  ...rec,
                  folder: typeof rec.folder === 'string' ? rec.folder : '',
                  mimeType:
                    typeof rec.mimeType === 'string'
                      ? rec.mimeType
                      : resolveMimeTypeForFile(rec.name),
                });
              }
            }
          }
        }
      }
    } catch {
      // Fail-safe: keep empty index if unreadable
    }
  }

  private persistIndex(): void {
    try {
      const payload = Buffer.from(JSON.stringify(Array.from(this.records.values()), null, 2), 'utf8');
      atomicWriteSecureFile(this.vaultRoot, this.indexFilePath, payload, true);
    } catch {
      // Non-fatal metadata persistence fallback
    }
  }

  public getVaultRoot(): string {
    this.ensureDirectories();
    return this.vaultRoot;
  }

  /**
   * Detects ransomware-like bulk modification or mass deletion bursts (> 8 ops in 10 seconds).
   */
  public recordMutationAndCheckBurst(actorRole: string, opName: string): {
    burstDetected: boolean;
    recentCount: number;
  } {
    const now = Date.now();
    this.mutationTimestamps = this.mutationTimestamps.filter((t) => now - t < 10_000);
    this.mutationTimestamps.push(now);

    if (this.mutationTimestamps.length > 8) {
      this.bulkAnomalyActive = true;
      auditLog.append({
        event: 'BULK_ANOMALY',
        actorRole,
        resourceName: opName,
        outcome: 'WARNED',
        detail: `High-velocity bulk modification detected (${this.mutationTimestamps.length} ops/10s)`,
      });
      return { burstDetected: true, recentCount: this.mutationTimestamps.length };
    }
    return { burstDetected: false, recentCount: this.mutationTimestamps.length };
  }

  public clearBulkAnomaly(): void {
    this.bulkAnomalyActive = false;
    this.mutationTimestamps = [];
  }

  public isBulkAnomalyActive(): boolean {
    return this.bulkAnomalyActive;
  }

  public createFolder(folderPath: string, actorRole: string): string {
    this.ensureDirectories();
    const safeFolder = validateFolderPath(folderPath);
    if (!safeFolder) {
      throw new SecurityValidationError('Folder path is required.', 'INVALID_FOLDER_PATH');
    }
    resolveSafeFolderDir(this.vaultRoot, safeFolder, true);
    auditLog.append({
      event: 'FOLDER_CREATED',
      actorRole,
      resourceName: safeFolder,
      outcome: 'ALLOWED',
      detail: `Created confined directory '${safeFolder}' (mode 0700)`,
    });
    return safeFolder;
  }

  public listFolders(): string[] {
    this.ensureDirectories();
    const results: string[] = [];
    const walk = (dir: string, relPrefix: string, depth: number) => {
      if (depth > 5) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        const lstat = fs.lstatSync(full);
        if (lstat.isSymbolicLink() || !lstat.isDirectory()) continue;
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        results.push(rel);
        walk(full, rel, depth + 1);
      }
    };
    walk(this.vaultRoot, '', 0);
    return results.sort();
  }

  /**
   * Saves a file securely inside the vault sandbox, checks magic bytes,
   * optionally encrypts with AES-256-GCM, and creates an immutable snapshot backup.
   */
  public saveFile(params: {
    fileName: string;
    content: Buffer;
    category: string;
    encryptOnSave: boolean;
    actorRole: string;
    allowOverwrite?: boolean;
    folder?: string;
    mimeType?: string;
  }): VaultDiskRecord {
    this.ensureDirectories();
    if (params.content.length > MAX_UPLOAD_BYTES) {
      throw new SecurityValidationError(
        `File exceeds maximum allowed size (${MAX_UPLOAD_BYTES} bytes).`,
        'FILE_TOO_LARGE',
        413
      );
    }

    const safeName = validateFileName(params.fileName);
    const normalizedFolder = validateFolderPath(params.folder ?? '');
    const inspection = inspectFileSignature(safeName, params.content);
    const sha256 = computeSha256(params.content);
    const shouldQuarantine = inspection.isExecutable || inspection.extensionMismatch;
    const resolvedMime = resolveMimeTypeForFile(safeName, params.mimeType);

    let targetBase = this.quarantineDir;
    let targetPath: string;
    let finalFolder = '';
    if (shouldQuarantine) {
      targetPath = resolveSafeVaultPath(this.quarantineDir, safeName);
    } else {
      targetBase = this.vaultRoot;
      const resolved = resolveSafeVaultFileInFolder(this.vaultRoot, normalizedFolder, safeName, true);
      targetPath = resolved.filePath;
      finalFolder = resolved.normalizedFolder;
    }

    let diskPayload = params.content;
    let encrypted = false;

    if (params.encryptOnSave || shouldQuarantine) {
      const envelope = sealBufferAes256Gcm(params.content, safeName);
      diskPayload = Buffer.from(JSON.stringify(envelope), 'utf8');
      encrypted = true;
    }

    atomicWriteSecureFile(targetBase, targetPath, diskPayload, Boolean(params.allowOverwrite));

    // Create immutable snapshot copy for recovery
    const snapName = `${safeName}.${sha256.slice(0, 8)}.bak`;
    const snapPath = resolveSafeVaultPath(this.snapshotDir, snapName);
    atomicWriteSecureFile(this.snapshotDir, snapPath, diskPayload, true);

    const record: VaultDiskRecord = {
      id: `disk-${crypto.createHash('sha256').update(safeName).digest('hex').slice(0, 10)}`,
      name: safeName,
      folder: finalFolder,
      mimeType: resolvedMime,
      category: params.category,
      sizeBytes: params.content.length,
      sha256,
      encrypted,
      quarantined: shouldQuarantine,
      trashed: false,
      suspiciousFlags: inspection.suspiciousFlags,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.records.set(safeName, record);
    this.persistIndex();

    auditLog.append({
      event: shouldQuarantine ? 'FILE_QUARANTINED' : 'FILE_CREATED',
      actorRole: params.actorRole,
      resourceName: finalFolder ? `${finalFolder}/${safeName}` : safeName,
      outcome: shouldQuarantine ? 'WARNED' : 'ALLOWED',
      detail: shouldQuarantine
        ? `Quarantined suspicious file: ${inspection.suspiciousFlags.join('; ')}`
        : `Saved (${encrypted ? 'AES-256-GCM' : 'Plaintext'}) · SHA-256 ${shortDigest(sha256)}`,
    });

    return record;
  }

  public readFileBytes(fileName: string): { buffer: Buffer; record: VaultDiskRecord } {
    this.ensureDirectories();
    const safeName = validateFileName(fileName);
    const existing = this.records.get(safeName);
    if (existing?.trashed) {
      throw new SecurityValidationError('File is currently in Trash. Restore before reading.', 'FILE_TRASHED', 409);
    }

    const filePath = existing?.quarantined
      ? resolveSafeVaultPath(this.quarantineDir, safeName)
      : resolveSafeVaultFileInFolder(this.vaultRoot, existing?.folder || '', safeName, false).filePath;

    if (!fs.existsSync(filePath)) {
      throw new SecurityValidationError('Requested file does not exist in vault.', 'NOT_FOUND', 404);
    }

    const raw = fs.readFileSync(filePath);
    if (existing?.encrypted) {
      const envelope = JSON.parse(raw.toString('utf8')) as SealedEnvelope;
      const plaintext = unsealBufferAes256Gcm(envelope, safeName);
      return { buffer: plaintext, record: existing };
    }

    const fallbackRecord: VaultDiskRecord = existing || {
      id: `disk-${crypto.createHash('sha256').update(safeName).digest('hex').slice(0, 10)}`,
      name: safeName,
      folder: '',
      mimeType: resolveMimeTypeForFile(safeName),
      category: 'Uncategorized',
      sizeBytes: raw.length,
      sha256: computeSha256(raw),
      encrypted: false,
      quarantined: false,
      trashed: false,
      suspiciousFlags: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return { buffer: raw, record: fallbackRecord };
  }

  public sealFile(fileName: string, actorRole: string): VaultDiskRecord {
    const { buffer, record } = this.readFileBytes(fileName);
    const baseDir = record.quarantined ? this.quarantineDir : this.vaultRoot;
    const targetPath = record.quarantined
      ? resolveSafeVaultPath(this.quarantineDir, record.name)
      : resolveSafeVaultFileInFolder(this.vaultRoot, record.folder || '', record.name, true).filePath;

    const envelope = sealBufferAes256Gcm(buffer, record.name);
    atomicWriteSecureFile(baseDir, targetPath, Buffer.from(JSON.stringify(envelope), 'utf8'), true);

    const updated: VaultDiskRecord = {
      ...record,
      encrypted: true,
      sha256: envelope.plaintextSha256,
      updatedAt: new Date().toISOString(),
    };
    this.records.set(record.name, updated);
    this.persistIndex();

    auditLog.append({
      event: 'FILE_SEALED',
      actorRole,
      resourceName: record.name,
      outcome: 'ALLOWED',
      detail: `Sealed with AES-256-GCM · SHA-256 ${shortDigest(updated.sha256)}`,
    });

    return updated;
  }

  public verifyIntegrity(fileName: string, actorRole: string): {
    verified: boolean;
    expectedSha256: string;
    actualSha256: string;
  } {
    const { buffer, record } = this.readFileBytes(fileName);
    const actualSha256 = computeSha256(buffer);
    const verified = actualSha256 === record.sha256;

    auditLog.append({
      event: 'INTEGRITY_VERIFIED',
      actorRole,
      resourceName: record.name,
      outcome: verified ? 'ALLOWED' : 'WARNED',
      detail: verified
        ? `SHA-256 verified (${shortDigest(actualSha256)})`
        : `Integrity drift detected (expected ${shortDigest(record.sha256)}, got ${shortDigest(actualSha256)})`,
    });

    return { verified, expectedSha256: record.sha256, actualSha256 };
  }

  public moveOrRenameFile(params: {
    fileName: string;
    newFileName?: string;
    targetFolder?: string;
    actorRole: string;
  }): VaultDiskRecord {
    this.ensureDirectories();
    const { buffer, record } = this.readFileBytes(params.fileName);
    if (record.quarantined) {
      throw new SecurityValidationError('Quarantined files cannot be moved or renamed.', 'QUARANTINE_LOCKED', 403);
    }

    const oldName = record.name;
    const oldFolder = record.folder || '';
    const nextName = params.newFileName ? validateFileName(params.newFileName) : oldName;
    const nextFolder = params.targetFolder !== undefined ? validateFolderPath(params.targetFolder) : oldFolder;

    if (nextName === oldName && nextFolder === oldFolder) {
      return record;
    }

    const oldResolved = resolveSafeVaultFileInFolder(this.vaultRoot, oldFolder, oldName, false);
    const nextResolved = resolveSafeVaultFileInFolder(this.vaultRoot, nextFolder, nextName, true);
    if (fs.existsSync(nextResolved.filePath)) {
      throw new SecurityValidationError(
        'Destination file already exists; overwrite blocked by default.',
        'OVERWRITE_PREVENTED',
        409
      );
    }

    const payload = record.encrypted
      ? Buffer.from(JSON.stringify(sealBufferAes256Gcm(buffer, nextName)), 'utf8')
      : buffer;

    atomicWriteSecureFile(this.vaultRoot, nextResolved.filePath, payload, false);
    fs.unlinkSync(oldResolved.filePath);

    if (nextName !== oldName) {
      this.records.delete(oldName);
    }

    const updated: VaultDiskRecord = {
      ...record,
      id: `disk-${crypto.createHash('sha256').update(nextName).digest('hex').slice(0, 10)}`,
      name: nextName,
      folder: nextFolder,
      mimeType: resolveMimeTypeForFile(nextName, record.mimeType),
      updatedAt: new Date().toISOString(),
    };
    this.records.set(nextName, updated);
    this.persistIndex();

    auditLog.append({
      event: 'FILE_MOVED',
      actorRole: params.actorRole,
      resourceName: nextFolder ? `${nextFolder}/${nextName}` : nextName,
      outcome: 'ALLOWED',
      detail: `Moved/renamed '${oldName}' -> '${nextFolder ? `${nextFolder}/` : ''}${nextName}'`,
    });

    return updated;
  }

  public copyFile(params: {
    fileName: string;
    copyName: string;
    targetFolder?: string;
    actorRole: string;
  }): VaultDiskRecord {
    const { buffer, record } = this.readFileBytes(params.fileName);
    if (record.quarantined) {
      throw new SecurityValidationError('Quarantined files cannot be copied.', 'QUARANTINE_LOCKED', 403);
    }

    const nextFolder = params.targetFolder !== undefined ? validateFolderPath(params.targetFolder) : record.folder || '';
    const copied = this.saveFile({
      fileName: params.copyName,
      content: buffer,
      category: record.category,
      encryptOnSave: record.encrypted,
      actorRole: params.actorRole,
      allowOverwrite: false,
      folder: nextFolder,
      mimeType: record.mimeType,
    });

    auditLog.append({
      event: 'FILE_COPIED',
      actorRole: params.actorRole,
      resourceName: nextFolder ? `${nextFolder}/${copied.name}` : copied.name,
      outcome: 'ALLOWED',
      detail: `Duplicated '${record.name}' -> '${copied.name}'`,
    });

    return copied;
  }

  public moveToTrash(fileName: string, actorRole: string): VaultDiskRecord {
    this.ensureDirectories();
    const safeName = validateFileName(fileName);
    const record = this.records.get(safeName);
    const sourcePath = record?.quarantined
      ? resolveSafeVaultPath(this.quarantineDir, safeName)
      : resolveSafeVaultFileInFolder(this.vaultRoot, record?.folder || '', safeName, false).filePath;

    if (!fs.existsSync(sourcePath)) {
      throw new SecurityValidationError('File not found in vault.', 'NOT_FOUND', 404);
    }

    const trashPath = resolveSafeVaultPath(this.trashDir, safeName);
    const bytes = fs.readFileSync(sourcePath);
    atomicWriteSecureFile(this.trashDir, trashPath, bytes, true);
    fs.unlinkSync(sourcePath);

    const updated: VaultDiskRecord = {
      ...(record || {
        id: `disk-${crypto.createHash('sha256').update(safeName).digest('hex').slice(0, 10)}`,
        name: safeName,
        folder: '',
        mimeType: resolveMimeTypeForFile(safeName),
        category: 'Legal & Contracts',
        sizeBytes: bytes.length,
        sha256: computeSha256(bytes),
        encrypted: false,
        quarantined: false,
        suspiciousFlags: [],
        createdAt: new Date().toISOString(),
      }),
      trashed: true,
      updatedAt: new Date().toISOString(),
    };
    this.records.set(safeName, updated);
    this.persistIndex();

    auditLog.append({
      event: 'FILE_TRASHED',
      actorRole,
      resourceName: safeName,
      outcome: 'ALLOWED',
      detail: 'Moved file to reversible Trash bin (undo available)',
    });

    return updated;
  }

  public restoreFromTrash(fileName: string, actorRole: string): VaultDiskRecord {
    this.ensureDirectories();
    const safeName = validateFileName(fileName);
    const trashPath = resolveSafeVaultPath(this.trashDir, safeName);
    if (!fs.existsSync(trashPath)) {
      throw new SecurityValidationError('File not found in Trash.', 'NOT_FOUND', 404);
    }

    const record = this.records.get(safeName);
    const destBase = record?.quarantined ? this.quarantineDir : this.vaultRoot;
    const destPath = record?.quarantined
      ? resolveSafeVaultPath(this.quarantineDir, safeName)
      : resolveSafeVaultFileInFolder(this.vaultRoot, record?.folder || '', safeName, true).filePath;

    const bytes = fs.readFileSync(trashPath);
    atomicWriteSecureFile(destBase, destPath, bytes, true);
    fs.unlinkSync(trashPath);

    const updated: VaultDiskRecord = {
      ...(record || {
        id: `disk-${crypto.createHash('sha256').update(safeName).digest('hex').slice(0, 10)}`,
        name: safeName,
        folder: '',
        mimeType: resolveMimeTypeForFile(safeName),
        category: 'Legal & Contracts',
        sizeBytes: bytes.length,
        sha256: computeSha256(bytes),
        encrypted: false,
        quarantined: false,
        suspiciousFlags: [],
        createdAt: new Date().toISOString(),
      }),
      trashed: false,
      updatedAt: new Date().toISOString(),
    };
    this.records.set(safeName, updated);
    this.persistIndex();

    auditLog.append({
      event: 'FILE_RESTORED',
      actorRole,
      resourceName: safeName,
      outcome: 'ALLOWED',
      detail: 'Restored file from Trash back to active vault',
    });

    return updated;
  }

  public permanentlyDeleteFromTrash(fileName: string, actorRole: string): void {
    this.ensureDirectories();
    const safeName = validateFileName(fileName);
    const trashPath = resolveSafeVaultPath(this.trashDir, safeName);
    if (!fs.existsSync(trashPath)) {
      throw new SecurityValidationError('File not found in Trash.', 'NOT_FOUND', 404);
    }
    fs.unlinkSync(trashPath);
    this.records.delete(safeName);
    this.persistIndex();

    auditLog.append({
      event: 'FILE_DELETED_PERMANENT',
      actorRole,
      resourceName: safeName,
      outcome: 'ALLOWED',
      detail: 'Permanently deleted file from Trash (confirmed destructive action)',
    });
  }

  public listRecords(): VaultDiskRecord[] {
    return Array.from(this.records.values());
  }
}

export const securityMonitor = new SecurityMonitorService();

