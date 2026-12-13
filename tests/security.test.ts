import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { auditLog, redactSensitiveText } from '../server/audit';
import { createApiApp } from '../server/app';
import {
  computeSha256,
  hashPasscode,
  sealBufferAes256Gcm,
  unsealBufferAes256Gcm,
  verifyPasscode,
} from '../server/crypto';
import { generateSandboxedPreview, MAX_PREVIEW_CHARS } from '../server/preview';
import { SecurityMonitorService, securityMonitor } from '../server/securityMonitor';
import {
  atomicWriteSecureFile,
  inspectFileSignature,
  resolveSafeFolderDir,
  resolveSafeVaultPath,
  SecurityValidationError,
  validateArchiveEntryPath,
  validateFileName,
  validateFolderPath,
} from '../server/validation';

describe('KestrelFS Security & Filesystem Hardening Suite', () => {
  let tempRoot: string;
  let isolatedMonitor: SecurityMonitorService;
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kestrelfs-sec-test-'));
    isolatedMonitor = new SecurityMonitorService(tempRoot);

    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    fs.rmSync(tempRoot, { recursive: true, force: true });
    securityMonitor.clearBulkAnomaly();
  });

  describe('1. Secure Path Handling & Traversal Prevention', () => {
    it('blocks directory traversal, encoded traversal, UNC paths, ADS streams, null bytes, and shell metacharacters', () => {
      const maliciousNames = [
        '../../etc/passwd',
        '..\\..\\Windows\\System32\\cmd.exe',
        '%2e%2e%2fsecret.txt',
        '\\\\fileserver\\share\\payload.pdf',
        'C:\\Users\\admin\\keys.pem',
        'report.pdf:hidden_ads_stream',
        'doc.txt\x00.pdf',
        'invoice.pdf; rm -rf /',
        'notes.txt && cat /etc/shadow',
        '$(whoami).txt',
        '~root/.ssh/id_rsa',
        '.env',
        'CON',
      ];

      for (const bad of maliciousNames) {
        assert.throws(
          () => validateFileName(bad),
          (err: unknown) => err instanceof SecurityValidationError
        );
      }
    });

    it('rejects symbolic link escapes inside the vault boundary', () => {
      const outsideSecret = path.join(os.tmpdir(), `outside-secret-${Date.now()}.txt`);
      fs.writeFileSync(outsideSecret, 'TOP_SECRET_HOST_FILE', 'utf8');
      const symlinkPath = path.join(tempRoot, 'linked_secret.txt');

      try {
        fs.symlinkSync(outsideSecret, symlinkPath);
        assert.throws(
          () => resolveSafeVaultPath(tempRoot, 'linked_secret.txt'),
          (err: unknown) =>
            err instanceof SecurityValidationError && err.code === 'SYMLINK_BLOCKED'
        );
      } finally {
        if (fs.existsSync(symlinkPath)) fs.unlinkSync(symlinkPath);
        if (fs.existsSync(outsideSecret)) fs.unlinkSync(outsideSecret);
      }
    });

    it('rejects multi-linked hard links inside the vault boundary', () => {
      const primary = path.join(tempRoot, 'hard_a.txt');
      const linkCopy = path.join(tempRoot, 'hard_b.txt');
      fs.writeFileSync(primary, 'hello', 'utf8');
      fs.linkSync(primary, linkCopy);

      try {
        assert.throws(
          () => resolveSafeVaultPath(tempRoot, 'hard_b.txt'),
          (err: unknown) =>
            err instanceof SecurityValidationError && err.code === 'HARDLINK_BLOCKED'
        );
      } finally {
        if (fs.existsSync(linkCopy)) fs.unlinkSync(linkCopy);
        if (fs.existsSync(primary)) fs.unlinkSync(primary);
      }
    });

    it('prevents accidental file overwrite unless explicitly authorized', () => {
      const target = resolveSafeVaultPath(tempRoot, 'unique_contract.pdf');
      atomicWriteSecureFile(tempRoot, target, Buffer.from('%PDF-1.7\nOriginal'), false);
      assert.throws(
        () => atomicWriteSecureFile(tempRoot, target, Buffer.from('%PDF-1.7\nOverwrite'), false),
        (err: unknown) =>
          err instanceof SecurityValidationError && err.code === 'OVERWRITE_PREVENTED'
      );
      fs.unlinkSync(target);
    });
  });

  describe('2. Archive Safety (ZIP Slip & Decompression Bomb Guard)', () => {
    it('blocks ZIP Slip relative escapes and absolute archive entry paths', () => {
      assert.throws(
        () => validateArchiveEntryPath('../../evil.sh', 1024, 256),
        (err: unknown) =>
          err instanceof SecurityValidationError && err.code === 'ZIP_SLIP_BLOCKED'
      );
      assert.throws(
        () => validateArchiveEntryPath('/etc/cron.d/backdoor', 512, 128),
        (err: unknown) =>
          err instanceof SecurityValidationError && err.code === 'ZIP_SLIP_BLOCKED'
      );
      assert.throws(
        () => validateArchiveEntryPath('C:payload.exe', 512, 128),
        (err: unknown) =>
          err instanceof SecurityValidationError && err.code === 'ZIP_SLIP_BLOCKED'
      );
    });

    it('blocks decompression bombs with extreme expansion ratios or excessive sizes', () => {
      assert.throws(
        () => validateArchiveEntryPath('nested/huge.bin', 20 * 1024 * 1024, 1024),
        (err: unknown) =>
          err instanceof SecurityValidationError && err.code === 'ARCHIVE_BOMB_BLOCKED'
      );
      assert.throws(
        () => validateArchiveEntryPath('nested/oversize.bin', 80 * 1024 * 1024, 40 * 1024 * 1024),
        (err: unknown) =>
          err instanceof SecurityValidationError && err.code === 'ARCHIVE_BOMB_BLOCKED'
      );
    });

    it('permits clean relative archive entries within limits', () => {
      const result = validateArchiveEntryPath('docs/q4_summary.pdf', 4096, 1024);
      assert.equal(result.safeRelativePath, 'docs/q4_summary.pdf');
      assert.equal(result.ratio, 4);
    });
  });

  describe('3. Malware, Executable & Extension-Mismatch Quarantine', () => {
    it('detects PE/ELF executables disguised as safe extensions and auto-quarantines them', () => {
      const fakePdfBytes = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]); // MZ PE header
      const inspection = inspectFileSignature('innocent_invoice.pdf', fakePdfBytes);
      assert.equal(inspection.detectedKind, 'executable_pe');
      assert.equal(inspection.isExecutable, true);
      assert.equal(inspection.extensionMismatch, true);

      const saved = isolatedMonitor.saveFile({
        fileName: 'innocent_invoice.pdf',
        content: fakePdfBytes,
        category: 'Legal & Contracts',
        encryptOnSave: false,
        actorRole: 'operator',
        allowOverwrite: true,
      });

      assert.equal(saved.quarantined, true);
      assert.equal(saved.encrypted, true); // Quarantined files are force-sealed
      assert.equal(fs.existsSync(path.join(tempRoot, '.quarantine', 'innocent_invoice.pdf')), true);
      assert.equal(fs.existsSync(path.join(tempRoot, 'innocent_invoice.pdf')), false);
    });
  });

  describe('4. Cryptography (AES-256-GCM, scrypt KDF, SHA-256 Integrity)', () => {
    it('seals, unseals, and detects ciphertext or auth tag tampering', () => {
      const plaintext = Buffer.from('Confidential M&A Term Sheet 2026', 'utf8');
      const envelope = sealBufferAes256Gcm(plaintext, 'term_sheet.pdf');

      const restored = unsealBufferAes256Gcm(envelope, 'term_sheet.pdf');
      assert.equal(restored.toString('utf8'), plaintext.toString('utf8'));
      assert.equal(computeSha256(restored), envelope.plaintextSha256);

      // Tamper with AAD context
      assert.throws(() => unsealBufferAes256Gcm(envelope, 'wrong_file.pdf'));

      // Tamper with ciphertext byte
      const tampered = { ...envelope };
      const buf = Buffer.from(tampered.ciphertext, 'base64');
      buf[0] ^= 0xff;
      tampered.ciphertext = buf.toString('base64');
      assert.throws(() => unsealBufferAes256Gcm(tampered, 'term_sheet.pdf'));
    });

    it('hashes and verifies passcodes securely using scrypt with CSPRNG salt', () => {
      const stored = hashPasscode('VaultAdmin!2026');
      assert.equal(verifyPasscode('VaultAdmin!2026', stored), true);
      assert.equal(verifyPasscode('WrongPasscode', stored), false);
    });
  });

  describe('5. Sandboxed File Preview System', () => {
    it('neutralizes inline scripts and enforces size truncation and strict CSP', () => {
      const xssText =
        'Header\n<script>alert("xss")</script>\n<img src=x onerror="stealCookies()">\njavascript:alert(1)\n' +
        'A'.repeat(MAX_PREVIEW_CHARS + 500);
      const preview = generateSandboxedPreview('notes.txt', Buffer.from(xssText, 'utf8'));

      assert.equal(preview.safeMode, 'sandboxed_text');
      assert.equal(preview.cspHeader, "default-src 'none'; sandbox");
      assert.equal(preview.truncated, true);
      assert.equal(preview.contentPreview.includes('<script>'), false);
      assert.equal(preview.contentPreview.includes('onerror='), false);
      assert.equal(preview.contentPreview.includes('javascript:'), false);
      assert.ok(preview.warnings.length > 0);
    });

    it('blocks executable previews completely', () => {
      const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]);
      const preview = generateSandboxedPreview('runner.bin', elf);
      assert.equal(preview.safeMode, 'blocked_executable');
      assert.equal(preview.cspHeader, "default-src 'none'; sandbox");
    });
  });

  describe('6. End-to-End HTTP RBAC, Trash/Undo, Bulk Guard, & Audit Log Integrity', () => {
    async function api(
      method: string,
      route: string,
      token?: string,
      body?: unknown
    ): Promise<{ status: number; json: Record<string, unknown>; headers: Headers }> {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${baseUrl}${route}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json()) as Record<string, unknown>;
      return { status: res.status, json, headers: res.headers };
    }

    it('rejects unauthenticated requests and enforces least-privilege RBAC across viewer/operator/admin', async () => {
      const unauthed = await api('GET', '/api/vault/files');
      assert.equal(unauthed.status, 401);

      const viewerSess = await api('POST', '/api/auth/session', undefined, { role: 'viewer' });
      assert.equal(viewerSess.status, 200);
      const viewerToken = String(viewerSess.json.token);

      // Viewer can list & preview, but cannot save or trash
      const listRes = await api('GET', '/api/vault/files', viewerToken);
      assert.equal(listRes.status, 200);

      const viewerSave = await api('POST', '/api/vault/save', viewerToken, {
        fileName: 'viewer_blocked.txt',
        category: 'Legal & Contracts',
        contentText: 'hello',
      });
      assert.equal(viewerSave.status, 403);

      // Operator can save, preview, trash, restore, but cannot permanently delete or clear audit logs
      const opSess = await api('POST', '/api/auth/session', undefined, { role: 'operator' });
      const opToken = String(opSess.json.token);

      const opSave = await api('POST', '/api/vault/save', opToken, {
        fileName: 'rbac_test_doc.txt',
        category: 'Legal & Contracts',
        encryptOnSave: true,
        contentText: 'Verified Legal Brief <script>bad()</script>',
        allowOverwrite: true,
      });
      assert.equal(opSave.status, 201);

      const opPreview = await api('POST', '/api/vault/preview', opToken, {
        fileName: 'rbac_test_doc.txt',
      });
      assert.equal(opPreview.status, 200);
      assert.equal(opPreview.headers.get('content-security-policy'), "default-src 'none'; sandbox");
      assert.equal(String(opPreview.json.contentPreview).includes('<script>'), false);

      // Move to Trash & Restore (Undo)
      const opTrash = await api('POST', '/api/vault/trash', opToken, {
        fileName: 'rbac_test_doc.txt',
      });
      assert.equal(opTrash.status, 200);
      assert.equal(opTrash.json.undoAvailable, true);

      const opPermDelete = await api('DELETE', '/api/vault/permanent', opToken, {
        fileName: 'rbac_test_doc.txt',
        confirmPermanent: true,
      });
      assert.equal(opPermDelete.status, 403); // Operators forbidden from permanent delete

      const opRestore = await api('POST', '/api/vault/restore', opToken, {
        fileName: 'rbac_test_doc.txt',
      });
      assert.equal(opRestore.status, 200);

      // Admin must confirm permanent delete explicitly
      const adminSess = await api('POST', '/api/auth/session', undefined, { role: 'admin' });
      const adminToken = String(adminSess.json.token);

      await api('POST', '/api/vault/trash', adminToken, { fileName: 'rbac_test_doc.txt' });
      const unconfirmedDelete = await api('DELETE', '/api/vault/permanent', adminToken, {
        fileName: 'rbac_test_doc.txt',
        confirmPermanent: false,
      });
      assert.equal(unconfirmedDelete.status, 400);

      const confirmedDelete = await api('DELETE', '/api/vault/permanent', adminToken, {
        fileName: 'rbac_test_doc.txt',
        confirmPermanent: true,
      });
      assert.equal(confirmedDelete.status, 200);
      assert.equal(confirmedDelete.json.deleted, true);
    });

    it('rejects traversal via HTTP API without leaking stack traces or OS paths', async () => {
      const opSess = await api('POST', '/api/auth/session', undefined, { role: 'operator' });
      const opToken = String(opSess.json.token);

      const res = await api('POST', '/api/vault/save', opToken, {
        fileName: '../../etc/shadow',
        category: 'Code & Keys',
        contentText: 'evil',
      });
      assert.equal(res.status, 403);
      assert.equal(res.json.code, 'PATH_TRAVERSAL_BLOCKED');
      assert.equal('stack' in res.json, false);
    });

    it('detects ransomware-like bulk deletion bursts with HTTP 429', async () => {
      securityMonitor.clearBulkAnomaly();
      const opSess = await api('POST', '/api/auth/session', undefined, { role: 'operator' });
      const opToken = String(opSess.json.token);

      // Trigger > 8 rapid mutations
      let blocked429 = false;
      for (let i = 0; i < 10; i++) {
        const res = await api('POST', '/api/vault/trash', opToken, {
          fileName: `nonexistent_burst_${i}.txt`,
        });
        if (res.status === 429) {
          blocked429 = true;
          assert.equal(res.json.code, 'BULK_DELETE_GUARD');
          break;
        }
      }
      assert.equal(blocked429, true);
      securityMonitor.clearBulkAnomaly();
    });

    it('redacts credentials and absolute filesystem paths in audit logs and maintains hash chain', () => {
      const redacted = redactSensitiveText(
        'Leaked AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234 at /Users/alice/private/vault/key.pem with Bearer abcdef123456'
      );
      assert.equal(redacted.includes('AIza'), false);
      assert.equal(redacted.includes('/Users/alice'), false);
      assert.equal(redacted.includes('abcdef123456'), false);

      const rec = auditLog.append({
        event: 'SECURITY_WARNING',
        actorRole: 'operator',
        resourceName: 'test_doc.pdf',
        outcome: 'WARNED',
        detail: 'Test event with Bearer secretTokenValue99',
      });
      assert.equal(rec.chainHash.length, 64);
      assert.equal(rec.detail.includes('secretTokenValue99'), false);
    });
  });

  describe('7. Confined Subfolders, Move/Rename AAD Re-sealing, Copy, Download, & AI Auth Boundaries', () => {
    it('blocks folder path traversal, hidden directories, excessive nesting, and symlink folder escapes', () => {
      const badFolders = [
        'legal/../secret',
        '../outside',
        '.trash/sub',
        'Legal/.hidden',
        'a/b/c/d/e/f/g',
        'folder;rm -rf /',
      ];
      for (const bad of badFolders) {
        assert.throws(
          () => validateFolderPath(bad),
          (err: unknown) => err instanceof SecurityValidationError
        );
      }

      const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-dir-'));
      const symFolder = path.join(tempRoot, 'linked_dir');
      try {
        fs.symlinkSync(outsideDir, symFolder);
        assert.throws(
          () => resolveSafeFolderDir(tempRoot, 'linked_dir', false),
          (err: unknown) =>
            err instanceof SecurityValidationError && err.code === 'SYMLINK_BLOCKED'
        );
      } finally {
        if (fs.existsSync(symFolder)) fs.unlinkSync(symFolder);
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it('creates confined folders, saves files inside folders, re-seals GCM AAD on rename, and duplicates safely', () => {
      const folder = isolatedMonitor.createFolder('Legal/Q4', 'operator');
      assert.equal(folder, 'Legal/Q4');
      assert.equal(isolatedMonitor.listFolders().includes('Legal/Q4'), true);

      const saved = isolatedMonitor.saveFile({
        fileName: 'nda_draft.txt',
        content: Buffer.from('Confidential NDA payload v1', 'utf8'),
        category: 'Legal & Contracts',
        encryptOnSave: true,
        actorRole: 'operator',
        folder: 'Legal/Q4',
        allowOverwrite: true,
      });
      assert.equal(saved.folder, 'Legal/Q4');
      assert.equal(fs.existsSync(path.join(tempRoot, 'Legal', 'Q4', 'nda_draft.txt')), true);

      const moved = isolatedMonitor.moveOrRenameFile({
        fileName: 'nda_draft.txt',
        newFileName: 'nda_final.txt',
        targetFolder: 'Legal/Signed',
        actorRole: 'operator',
      });
      assert.equal(moved.name, 'nda_final.txt');
      assert.equal(moved.folder, 'Legal/Signed');
      assert.equal(fs.existsSync(path.join(tempRoot, 'Legal', 'Q4', 'nda_draft.txt')), false);
      assert.equal(fs.existsSync(path.join(tempRoot, 'Legal', 'Signed', 'nda_final.txt')), true);

      // Re-sealed GCM envelope must decrypt & verify cleanly under the new filename AAD
      const verify = isolatedMonitor.verifyIntegrity('nda_final.txt', 'operator');
      assert.equal(verify.verified, true);
      const readBack = isolatedMonitor.readFileBytes('nda_final.txt');
      assert.equal(readBack.buffer.toString('utf8'), 'Confidential NDA payload v1');

      const copied = isolatedMonitor.copyFile({
        fileName: 'nda_final.txt',
        copyName: 'nda_final_copy.txt',
        targetFolder: 'Legal/Q4',
        actorRole: 'operator',
      });
      assert.equal(copied.name, 'nda_final_copy.txt');
      assert.equal(copied.folder, 'Legal/Q4');
      assert.equal(copied.sha256, moved.sha256);

      // Prevent overwrite on duplicate copy
      assert.throws(
        () =>
          isolatedMonitor.copyFile({
            fileName: 'nda_final.txt',
            copyName: 'nda_final_copy.txt',
            targetFolder: 'Legal/Q4',
            actorRole: 'operator',
          }),
        (err: unknown) =>
          err instanceof SecurityValidationError && err.code === 'OVERWRITE_PREVENTED'
      );
    });

    it('enforces HTTP RBAC and security headers across folders, tree, move, copy, download, and AI routes', async () => {
      async function apiRaw(
        method: string,
        route: string,
        token?: string,
        body?: unknown
      ): Promise<Response> {
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        return fetch(`${baseUrl}${route}`, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
      }

      // Unauthenticated AI endpoints must be rejected
      for (const route of ['/api/decisions/evaluate', '/api/analyze-doc', '/api/semantic-embed-search']) {
        const unauthed = await apiRaw('POST', route, undefined, { query: 'test' });
        assert.equal(unauthed.status, 401);
      }

      const viewerRes = await apiRaw('POST', '/api/auth/session', undefined, { role: 'viewer' });
      const viewerToken = String(((await viewerRes.json()) as { token: string }).token);

      const opRes = await apiRaw('POST', '/api/auth/session', undefined, { role: 'operator' });
      const opToken = String(((await opRes.json()) as { token: string }).token);

      const adminRes = await apiRaw('POST', '/api/auth/session', undefined, { role: 'admin' });
      const adminToken = String(((await adminRes.json()) as { token: string }).token);

      // Viewer denied mutating filesystem routes
      const viewerFolder = await apiRaw('POST', '/api/vault/folders', viewerToken, {
        folderPath: 'ViewerDenied',
      });
      assert.equal(viewerFolder.status, 403);

      // Operator creates folder, saves file, moves, copies, and downloads with nosniff attachment headers
      const folderCreate = await apiRaw('POST', '/api/vault/folders', opToken, {
        folderPath: 'Contracts/TestRun',
      });
      assert.equal(folderCreate.status, 201);

      const saveRes = await apiRaw('POST', '/api/vault/save', opToken, {
        fileName: 'http_fs_test.txt',
        folder: 'Contracts/TestRun',
        category: 'Legal & Contracts',
        encryptOnSave: true,
        contentText: 'Confined HTTP filesystem payload',
        allowOverwrite: true,
      });
      assert.equal(saveRes.status, 201);

      const moveRes = await apiRaw('POST', '/api/vault/move', opToken, {
        fileName: 'http_fs_test.txt',
        newFileName: 'http_fs_moved.txt',
        targetFolder: 'Contracts/TestRun',
      });
      assert.equal(moveRes.status, 200);

      const copyRes = await apiRaw('POST', '/api/vault/copy', opToken, {
        fileName: 'http_fs_moved.txt',
        copyName: 'http_fs_copy.txt',
        targetFolder: 'Contracts/TestRun',
      });
      assert.equal(copyRes.status, 201);

      const treeRes = await apiRaw('GET', '/api/vault/tree', viewerToken);
      assert.equal(treeRes.status, 200);
      const treeJson = (await treeRes.json()) as { folders: string[]; files: Array<{ name: string }> };
      assert.equal(treeJson.folders.includes('Contracts/TestRun'), true);
      assert.equal(treeJson.files.some((f) => f.name === 'http_fs_moved.txt'), true);

      const dlRes = await apiRaw(
        'GET',
        '/api/vault/download?fileName=http_fs_moved.txt',
        viewerToken
      );
      assert.equal(dlRes.status, 200);
      assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(
        dlRes.headers.get('content-disposition'),
        'attachment; filename="http_fs_moved.txt"'
      );
      const dlBody = await dlRes.text();
      assert.equal(dlBody, 'Confined HTTP filesystem payload');

      // Clean up test files from real vault_storage
      for (const name of ['http_fs_moved.txt', 'http_fs_copy.txt']) {
        await apiRaw('POST', '/api/vault/trash', adminToken, { fileName: name });
        await apiRaw('DELETE', '/api/vault/permanent', adminToken, {
          fileName: name,
          confirmPermanent: true,
        });
      }
      const contractsDir = path.resolve(process.cwd(), 'vault_storage', 'Contracts');
      if (fs.existsSync(contractsDir)) {
        fs.rmSync(contractsDir, { recursive: true, force: true });
      }
    });
  });
});

