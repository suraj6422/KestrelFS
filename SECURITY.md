# KestrelFS Security Architecture & Policy (`SECURITY.md`)

## 1. Security Posture & Design Principles
KestrelFS is engineered around **Security by Design**, **Least Privilege**, **Zero Trust for Untrusted Inputs**, **Defense in Depth**, and **Fail-Secure Defaults**. Every file name, byte stream, archive entry, natural-language query, and AI classification prompt is treated as untrusted until validated against strict allowlists and canonical directory boundaries.

## 2. Cryptographic Standards & Key Management
- **Authenticated Encryption**: Files sealed by KestrelFS are encrypted server-side using **AES-256-GCM** (`server/crypto.ts`) with:
  - A fresh 96-bit (`12`-byte) CSPRNG nonce (`crypto.randomBytes(12)`) per write.
  - A 128-bit (`16`-byte) authentication tag (`authTagLength: 16`) bound via Additional Authenticated Data (`aad`) to the canonical filename context.
  - A unique 16-byte CSPRNG salt and **scrypt** (`N=16384, r=8, p=1`) key derivation per sealed envelope.
- **Integrity Hashing**: SHA-256 digests (`computeSha256`) are computed on plaintext bytes before sealing and verified in constant time (`crypto.timingSafeEqual`) upon unsealing and explicit integrity checks.
- **Passcode Hashing**: Admin elevation passcodes use `scrypt` with a 16-byte CSPRNG salt (`hashPasscode` / `verifyPasscode`). *(Design decision: native Node `crypto.scryptSync` was selected over third-party Argon2id native C++ bindings to keep the native supply chain minimal and zero-dependency; see `DEPENDENCIES.md`.)*
- **Secret Hygiene**: `GEMINI_API_KEY`, `VAULT_MASTER_KEY`, `VAULT_ADMIN_PASSCODE`, and `SESSION_SECRET` are consumed strictly from server-side environment variables (`process.env`). When `VAULT_MASTER_KEY` or `SESSION_SECRET` are omitted in local development, KestrelFS generates a CSPRNG ephemeral key in process memory and never falls back to hardcoded secrets.

## 3. Filesystem & Path Confinement
- **Single-Boundary Sandbox**: Disk operations are confined to `vault_storage/` (with isolated subdirectories `.trash`, `.quarantine`, and `.snapshots`, created with `0o700` permissions).
- **Traversal & Injection Prevention** (`server/validation.ts`):
  - Rejects path separators (`/` and `\`), URL-encoded traversal (`%2e%2e%2f`), `..`, drive prefixes / Windows Alternate Data Streams (`:`), UNC prefixes (`\\`), leading `~`, null bytes, ASCII control characters, reserved device names (`CON`, `PRN`, `AUX`, `NUL`, etc.), `.env`, `.htaccess`, and shell metacharacters.
  - Canonicalizes paths with `fs.realpathSync` and verifies `candidate.startsWith(resolvedBase + path.sep)`.
  - Rejects symbolic links (`lstat.isSymbolicLink()`) and multi-linked hard links (`lstat.nlink > 1`).
  - Performs atomic writes using CSPRNG temporary filenames opened with `O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW` at `0o600`, synced with `fs.fsyncSync`, then renamed (`fs.renameSync`) to prevent partial writes and TOCTOU races.
- **Archive Guard**: `validateArchiveEntryPath` blocks ZIP Slip traversal (`../`, leading `/`, `:`), oversized entries (`> 50 MB`), and decompression bombs (expansion ratio `> 100` above `1 MB`).

## 4. Malware, Ransomware & Sandboxed Preview Controls
- **Magic-Byte & Extension Mismatch Inspection**: `inspectFileSignature` inspects leading magic bytes (`PE/MZ`, `ELF`, `Mach-O`, `%PDF-`, `PNG`, `JPEG`, `ZIP`, script shebangs/`<script>`). Executables and mismatched extensions (e.g., an `MZ` binary named `.pdf`) are automatically redirected into `.quarantine` and force-sealed with AES-256-GCM.
- **Bulk Anomaly / Ransomware Burst Guard**: `SecurityMonitorService.recordMutationAndCheckBurst` flags bursts exceeding 8 mutations within 10 seconds and halts rapid Trash deletions with HTTP `429 BULK_DELETE_GUARD`.
- **Sandboxed Preview (`server/preview.ts`)**:
  - Caps reads at `256 KB` and `6,000` characters.
  - Blocks preview rendering of executables completely (`blocked_executable`).
  - Neutralizes `<script>`, inline event handlers (`on*=`), `javascript:`/`vbscript:` schemes, `<iframe>`, `<object>`, and `<embed>`.
  - Sends `Content-Security-Policy: default-src 'none'; sandbox` on preview responses; React renders output inside `<pre>` text nodes without `dangerouslySetInnerHTML`.

## 5. Authentication, RBAC & Reversible Deletion
- **RBAC Roles** (`server/auth.ts`):
  - `viewer`: `vault:read`, `vault:preview`, `audit:read`
  - `operator` (default least-privilege session): adds `vault:write`, `vault:seal`, `vault:trash`, `vault:restore`
  - `admin` (requires `VAULT_ADMIN_PASSCODE` when configured): adds `vault:permanent_delete`, `audit:manage`
- **Token Handling**: Sessions use HMAC-SHA256 signed claims held strictly in client memory (`src/services/vaultApi.ts`), never persisted in `localStorage` or `sessionStorage`.
- **Deletion Safety**: `POST /api/vault/trash` performs reversible soft deletion with UI undo (`POST /api/vault/restore`). `DELETE /api/vault/permanent` requires the `admin` role and explicit `confirmPermanent: true`.

## 6. Privacy & Error Handling
- `AuditLogService` (`server/audit.ts`) chains records via SHA-256 (`chainHash`), redacts API keys/tokens/OS paths before storage (`redactSensitiveText`), supports configurable path minimization and retention limits, and allows admins to clear history.
- Express error middleware (`server/app.ts`) catches internal errors and returns sanitized error codes without stack traces or host paths.

## 7. Known Limitations & Operational Assumptions
- **SSD Wear-Leveling**: Unlinking a file from `.trash` via `fs.unlinkSync` delegates block reclamation to the host OS and filesystem; physical flash wear-leveling prevents guaranteed sector-level erasure without full-disk encryption (BitLocker/FileVault/LUKS).
- **Local Demo Session Model**: The built-in RBAC session issuer supports local workspace role switching and optional `VAULT_ADMIN_PASSCODE`; production multi-user deployments should front `/api/auth/session` with an external OIDC/SSO identity provider.
- **Signature Inspection Scope**: Magic-byte inspection detects common binary/script spoofing and does not replace a full OS-level AV/EDR engine.
