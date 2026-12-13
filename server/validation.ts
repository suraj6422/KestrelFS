import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export class SecurityValidationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, code = 'VALIDATION_ERROR', statusCode = 400) {
    super(message);
    this.name = 'SecurityValidationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB hard DoS cap
export const MAX_FILENAME_LENGTH = 180;

const FORBIDDEN_BASENAMES = new Set([
  '.',
  '..',
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'lpt1',
  'lpt2',
  '.env',
  '.htaccess',
]);

const EXECUTABLE_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.sys',
  '.bat',
  '.cmd',
  '.ps1',
  '.sh',
  '.bash',
  '.zsh',
  '.msi',
  '.scr',
  '.com',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.app',
  '.dmg',
  '.deb',
  '.rpm',
]);

/**
 * Validates and normalizes a single filename (rejects traversal, null bytes,
 * UNC paths, Windows ADS streams, shell metacharacters, and control chars).
 */
export function validateFileName(rawName: unknown): string {
  if (typeof rawName !== 'string') {
    throw new SecurityValidationError('Filename must be a string.', 'INVALID_FILENAME');
  }

  const trimmed = rawName.trim();
  if (!trimmed || trimmed.length > MAX_FILENAME_LENGTH) {
    throw new SecurityValidationError(
      `Filename must be between 1 and ${MAX_FILENAME_LENGTH} characters.`,
      'INVALID_FILENAME_LENGTH'
    );
  }

  // Block null bytes and ASCII control characters
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new SecurityValidationError('Filename contains forbidden control characters.', 'INVALID_CHAR');
  }

  // Decode URI attempts to catch encoded traversal like %2e%2e%2f
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    throw new SecurityValidationError('Malformed percent-encoded filename.', 'MALFORMED_ENCODING');
  }

  // Block path separators, UNC paths, Windows drive letters / ADS colons, and traversal tokens
  if (
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    decoded.includes('/') ||
    decoded.includes('\\') ||
    trimmed.includes('..') ||
    decoded.includes('..') ||
    trimmed.includes(':') ||
    trimmed.startsWith('~')
  ) {
    throw new SecurityValidationError(
      'Path traversal, directory separators, drive prefixes, and alternate data streams are not permitted.',
      'PATH_TRAVERSAL_BLOCKED',
      403
    );
  }

  // Block shell command-injection characters in filenames
  if (/[;&|`$<>!{}*?\[\]]/.test(trimmed)) {
    throw new SecurityValidationError(
      'Filename contains disallowed shell or wildcard characters.',
      'UNSAFE_FILENAME_CHARS'
    );
  }

  if (FORBIDDEN_BASENAMES.has(trimmed.toLowerCase())) {
    throw new SecurityValidationError('Reserved system filename is not allowed.', 'RESERVED_FILENAME');
  }

  return trimmed;
}

/**
 * Validates an archive entry path against ZIP Slip / path traversal and decompression bomb limits.
 */
export function validateArchiveEntryPath(
  entryPath: string,
  uncompressedSize: number,
  compressedSize: number
): { safeRelativePath: string; ratio: number } {
  if (!entryPath || typeof entryPath !== 'string') {
    throw new SecurityValidationError('Archive entry path is invalid.', 'ZIP_SLIP_BLOCKED', 403);
  }
  if (/[\x00-\x1f\x7f]/.test(entryPath) || entryPath.startsWith('/') || entryPath.startsWith('\\')) {
    throw new SecurityValidationError('Absolute or control-char archive entry blocked.', 'ZIP_SLIP_BLOCKED', 403);
  }
  if (entryPath.includes(':')) {
    throw new SecurityValidationError('Drive/stream archive entry blocked.', 'ZIP_SLIP_BLOCKED', 403);
  }

  const normalized = path.posix.normalize(entryPath.replace(/\\/g, '/'));
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new SecurityValidationError('Archive entry escapes target directory (ZIP Slip blocked).', 'ZIP_SLIP_BLOCKED', 403);
  }

  if (uncompressedSize > MAX_UPLOAD_BYTES * 5) {
    throw new SecurityValidationError('Archive entry exceeds maximum extraction size.', 'ARCHIVE_BOMB_BLOCKED', 413);
  }

  const ratio = compressedSize > 0 ? uncompressedSize / compressedSize : uncompressedSize;
  if (ratio > 100 && uncompressedSize > 1024 * 1024) {
    throw new SecurityValidationError(
      'Suspicious archive compression ratio detected (decompression bomb blocked).',
      'ARCHIVE_BOMB_BLOCKED',
      413
    );
  }

  return { safeRelativePath: normalized, ratio };
}

/**
 * Resolves a validated filename strictly inside the vault base directory,
 * enforcing canonical boundary confinement and rejecting symlinks / reparse points.
 */
export function resolveSafeVaultPath(baseDir: string, fileName: string): string {
  const safeName = validateFileName(fileName);
  const resolvedBase = fs.realpathSync(baseDir);
  const candidate = path.resolve(resolvedBase, safeName);

  // Strict directory boundary check with trailing path separator
  if (!candidate.startsWith(resolvedBase + path.sep)) {
    throw new SecurityValidationError(
      'Resolved path escaped authorized vault boundary.',
      'PATH_BOUNDARY_VIOLATION',
      403
    );
  }

  // Symlink / Hardlink / Reparse point verification if target already exists
  if (fs.existsSync(candidate)) {
    const lstat = fs.lstatSync(candidate);
    if (lstat.isSymbolicLink()) {
      throw new SecurityValidationError(
        'Symbolic links are rejected inside the secure vault.',
        'SYMLINK_BLOCKED',
        403
      );
    }
    if (lstat.nlink > 1) {
      throw new SecurityValidationError(
        'Multi-linked hard links are rejected inside the secure vault.',
        'HARDLINK_BLOCKED',
        403
      );
    }
    const realCandidate = fs.realpathSync(candidate);
    if (!realCandidate.startsWith(resolvedBase + path.sep)) {
      throw new SecurityValidationError(
        'Canonical path resolved outside vault boundary.',
        'SYMLINK_ESCAPE_BLOCKED',
        403
      );
    }
  }

  return candidate;
}

/**
 * Validates a relative folder path inside the vault (e.g. "Legal & Contracts/Q4").
 * Empty string or undefined maps to "" (vault root).
 */
export function validateFolderPath(rawFolder: unknown): string {
  if (rawFolder === undefined || rawFolder === null || rawFolder === '') {
    return '';
  }
  if (typeof rawFolder !== 'string') {
    throw new SecurityValidationError('Folder path must be a string.', 'INVALID_FOLDER_PATH');
  }
  const trimmed = rawFolder.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '';
  if (trimmed.length > 220) {
    throw new SecurityValidationError('Folder path exceeds maximum length.', 'INVALID_FOLDER_PATH');
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new SecurityValidationError('Folder path contains forbidden control characters.', 'INVALID_CHAR');
  }
  if (trimmed.includes('\\') || trimmed.includes(':') || trimmed.startsWith('~') || /[;&|`$<>!{}*?\[\]]/.test(trimmed)) {
    throw new SecurityValidationError(
      'Folder path contains disallowed separators, drive prefixes, or shell characters.',
      'PATH_TRAVERSAL_BLOCKED',
      403
    );
  }
  const segments = trimmed.split('/').filter(Boolean);
  if (segments.length > 5) {
    throw new SecurityValidationError('Folder nesting depth exceeds maximum of 5 levels.', 'FOLDER_DEPTH_EXCEEDED');
  }
  const cleanSegments = segments.map((seg) => {
    const safeSeg = validateFileName(seg);
    if (safeSeg.startsWith('.')) {
      throw new SecurityValidationError('Hidden system folders cannot be accessed directly.', 'RESERVED_FOLDER', 403);
    }
    return safeSeg;
  });
  return cleanSegments.join('/');
}

/**
 * Resolves and optionally creates a safe subdirectory strictly inside baseDir,
 * verifying no segment is a symlink or multi-linked hard link.
 */
export function resolveSafeFolderDir(
  baseDir: string,
  folderPath: string,
  createIfMissing = false
): string {
  const safeFolder = validateFolderPath(folderPath);
  const resolvedBase = fs.realpathSync(baseDir);
  if (!safeFolder) return resolvedBase;

  let current = resolvedBase;
  for (const segment of safeFolder.split('/')) {
    current = path.join(current, segment);
    if (!current.startsWith(resolvedBase + path.sep)) {
      throw new SecurityValidationError('Folder escaped vault boundary.', 'PATH_BOUNDARY_VIOLATION', 403);
    }
    if (fs.existsSync(current)) {
      const lstat = fs.lstatSync(current);
      if (lstat.isSymbolicLink() || !lstat.isDirectory()) {
        throw new SecurityValidationError('Folder segment is not a regular directory.', 'SYMLINK_BLOCKED', 403);
      }
      const real = fs.realpathSync(current);
      if (!real.startsWith(resolvedBase + path.sep)) {
        throw new SecurityValidationError('Canonical folder path escaped boundary.', 'SYMLINK_ESCAPE_BLOCKED', 403);
      }
    } else if (createIfMissing) {
      fs.mkdirSync(current, { mode: 0o700 });
    } else {
      throw new SecurityValidationError('Target folder does not exist.', 'FOLDER_NOT_FOUND', 404);
    }
  }
  return current;
}

/**
 * Resolves a file inside an optional validated subfolder of baseDir.
 */
export function resolveSafeVaultFileInFolder(
  baseDir: string,
  folderPath: string,
  fileName: string,
  createFolder = false
): { folderDir: string; filePath: string; normalizedFolder: string; safeName: string } {
  const normalizedFolder = validateFolderPath(folderPath);
  const safeName = validateFileName(fileName);
  const folderDir = resolveSafeFolderDir(baseDir, normalizedFolder, createFolder);
  const filePath = resolveSafeVaultPath(folderDir, safeName);
  return { folderDir, filePath, normalizedFolder, safeName };
}

export interface FileInspectionResult {
  detectedKind: 'pdf' | 'png' | 'jpeg' | 'zip' | 'executable_pe' | 'executable_elf' | 'executable_macho' | 'script' | 'text' | 'binary';
  isExecutable: boolean;
  extensionMismatch: boolean;
  suspiciousFlags: string[];
}

/**
 * Inspects file magic bytes against extension to detect disguised executables,
 * extension spoofing, and script/macro hazards.
 */
export function inspectFileSignature(fileName: string, content: Buffer): FileInspectionResult {
  const ext = path.extname(fileName).toLowerCase();
  const suspiciousFlags: string[] = [];

  let detectedKind: FileInspectionResult['detectedKind'] = 'binary';

  if (content.length >= 2 && content[0] === 0x4d && content[1] === 0x5a) {
    detectedKind = 'executable_pe';
  } else if (
    content.length >= 4 &&
    content[0] === 0x7f &&
    content[1] === 0x45 &&
    content[2] === 0x4c &&
    content[3] === 0x46
  ) {
    detectedKind = 'executable_elf';
  } else if (
    content.length >= 4 &&
    ((content[0] === 0xcf && content[1] === 0xfa && content[2] === 0xed && content[3] === 0xfe) ||
      (content[0] === 0xfe && content[1] === 0xed && content[2] === 0xfa && content[3] === 0xce))
  ) {
    detectedKind = 'executable_macho';
  } else if (content.subarray(0, 5).toString('ascii') === '%PDF-') {
    detectedKind = 'pdf';
  } else if (
    content.length >= 8 &&
    content[0] === 0x89 &&
    content[1] === 0x50 &&
    content[2] === 0x4e &&
    content[3] === 0x47
  ) {
    detectedKind = 'png';
  } else if (content.length >= 3 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff) {
    detectedKind = 'jpeg';
  } else if (content.length >= 4 && content[0] === 0x50 && content[1] === 0x4b && content[2] === 0x03 && content[3] === 0x04) {
    detectedKind = 'zip';
  } else {
    const headText = content.subarray(0, 512).toString('utf8');
    if (/^#!/.test(headText) || /<script[\s>]/i.test(headText)) {
      detectedKind = 'script';
    } else if (!content.subarray(0, 512).includes(0x00)) {
      detectedKind = 'text';
    }
  }

  const isBinaryExec =
    detectedKind === 'executable_pe' ||
    detectedKind === 'executable_elf' ||
    detectedKind === 'executable_macho';
  const isExecutable = isBinaryExec || EXECUTABLE_EXTENSIONS.has(ext);

  if (isExecutable) {
    suspiciousFlags.push('Executable or script signature detected — auto-execution disabled');
  }

  let extensionMismatch = false;
  if (isBinaryExec && !EXECUTABLE_EXTENSIONS.has(ext)) {
    extensionMismatch = true;
    suspiciousFlags.push(`Executable binary (${detectedKind}) disguised with ${ext || 'unknown'} extension`);
  } else if (ext === '.pdf' && detectedKind !== 'pdf' && content.length > 0) {
    extensionMismatch = true;
    suspiciousFlags.push(`File claims .pdf extension but signature is ${detectedKind}`);
  } else if ((ext === '.jpg' || ext === '.jpeg') && detectedKind !== 'jpeg' && content.length > 0) {
    extensionMismatch = true;
    suspiciousFlags.push(`File claims JPEG extension but signature is ${detectedKind}`);
  } else if (ext === '.png' && detectedKind !== 'png' && content.length > 0) {
    extensionMismatch = true;
    suspiciousFlags.push(`File claims PNG extension but signature is ${detectedKind}`);
  }

  return {
    detectedKind,
    isExecutable,
    extensionMismatch,
    suspiciousFlags,
  };
}

/**
 * Atomic write using a CSPRNG temporary file with restrictive 0o600 permissions
 * followed by atomic rename, preventing partial writes and TOCTOU races.
 */
export function atomicWriteSecureFile(
  baseDir: string,
  targetPath: string,
  data: Buffer,
  allowOverwrite = false
): void {
  if (!allowOverwrite && fs.existsSync(targetPath)) {
    throw new SecurityValidationError(
      'Destination file already exists; overwrite blocked by default.',
      'OVERWRITE_PREVENTED',
      409
    );
  }

  const resolvedBase = fs.realpathSync(baseDir);
  const targetDir = path.dirname(targetPath);
  if (
    !targetPath.startsWith(resolvedBase + path.sep) ||
    (targetDir !== resolvedBase && !targetDir.startsWith(resolvedBase + path.sep))
  ) {
    throw new SecurityValidationError('Target outside vault boundary.', 'PATH_BOUNDARY_VIOLATION', 403);
  }

  const tmpName = `.tmp-${crypto.randomBytes(12).toString('hex')}`;
  const tmpPath = path.join(targetDir, tmpName);
  let fd: number | null = null;
  try {
    // O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW prevents symlink/TOCTOU pre-creation races
    const flags =
      fs.constants.O_WRONLY |
      fs.constants.O_CREAT |
      fs.constants.O_EXCL |
      (fs.constants.O_NOFOLLOW || 0);
    fd = fs.openSync(tmpPath, flags, 0o600);
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
    throw err;
  }
}

export function sanitizeTextInput(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim().slice(0, maxLen);
}

const EXTENSION_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.step': 'text/plain',
  '.pem': 'text/plain',
  '.cr3': 'application/octet-stream',
};

export function resolveMimeTypeForFile(fileName: string, providedMime?: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (EXTENSION_MIME_MAP[ext]) {
    return EXTENSION_MIME_MAP[ext];
  }
  if (providedMime && /^[a-z]+\/[a-z0-9.+-]+$/i.test(providedMime)) {
    return providedMime;
  }
  return 'application/octet-stream';
}
