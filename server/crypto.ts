import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit NIST recommended GCM nonce
const AUTH_TAG_LENGTH = 16;
const SALT_LENGTH = 16;

// Master key comes strictly from server environment variable, or CSPRNG ephemeral in-memory fallback (never hardcoded)
const EPHEMERAL_RUNTIME_MASTER = crypto.randomBytes(32);

function getVaultMasterSecret(): Buffer {
  const envSecret = process.env.VAULT_MASTER_KEY;
  if (envSecret && envSecret.length >= 16 && envSecret !== 'MY_VAULT_MASTER_KEY') {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return EPHEMERAL_RUNTIME_MASTER;
}

export interface SealedEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  plaintextSha256: string;
}

/**
 * Derives a 256-bit key using scrypt with a unique CSPRNG salt.
 */
function deriveKey(salt: Buffer): Buffer {
  return crypto.scryptSync(getVaultMasterSecret(), salt, 32, { N: 16384, r: 8, p: 1 });
}

/**
 * Computes SHA-256 hex digest of a Buffer.
 */
export function computeSha256(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Formats short digest for display without exposing sensitive file metadata.
 */
export function shortDigest(hex: string): string {
  if (hex.length < 10) return hex;
  return `${hex.slice(0, 4)}...${hex.slice(-4)}`;
}

/**
 * Encrypts plaintext buffer using AES-256-GCM with CSPRNG IV and per-file salt.
 */
export function sealBufferAes256Gcm(plaintext: Buffer, associatedData = 'kestrelfs-v1'): SealedEnvelope {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = deriveKey(salt);
  const plaintextSha256 = computeSha256(plaintext);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  cipher.setAAD(Buffer.from(associatedData, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    alg: 'aes-256-gcm',
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    plaintextSha256,
  };
}

/**
 * Decrypts and authenticates an AES-256-GCM envelope. Throws if tampered or invalid.
 */
export function unsealBufferAes256Gcm(
  envelope: SealedEnvelope,
  associatedData = 'kestrelfs-v1'
): Buffer {
  if (envelope.alg !== 'aes-256-gcm' || envelope.v !== 1) {
    throw new Error('Unsupported encryption envelope version or algorithm.');
  }

  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');

  const key = deriveKey(salt);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAAD(Buffer.from(associatedData, 'utf8'));
  decipher.setAuthTag(tag);

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  const actualHash = computeSha256(plaintext);
  if (
    !crypto.timingSafeEqual(
      Buffer.from(actualHash, 'hex'),
      Buffer.from(envelope.plaintextSha256, 'hex')
    )
  ) {
    throw new Error('SHA-256 integrity mismatch after decryption.');
  }

  return plaintext;
}

/**
 * Hashes a user/admin passcode using scrypt with CSPRNG 16-byte salt.
 */
export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}
