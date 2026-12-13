# KestrelFS Security Verification Checklist (`SECURITY_CHECKLIST.md`)

| Control Domain | Requirement | Status | Implementation Location |
| --- | --- | --- | --- |
| **Path & Link Validation** | Reject `..`, separators, URL-encoded traversal, UNC, ADS, null bytes, control chars | Verified | `server/validation.ts` (`validateFileName`) |
| **Canonical Boundary** | Verify `realpathSync` stays inside `vault_storage/` | Verified | `server/validation.ts` (`resolveSafeVaultPath`) |
| **Symlink & Hardlink Guard** | Reject symlinks (`isSymbolicLink`) and multi-links (`nlink > 1`) | Verified | `server/validation.ts` (`resolveSafeVaultPath`) |
| **Atomic File Writes** | CSPRNG temp file + `O_EXCL`/`O_NOFOLLOW` + `0o600` + `fsync` + `rename` | Verified | `server/validation.ts` (`atomicWriteSecureFile`) |
| **Overwrite Protection** | Block unintended overwrite unless `allowOverwrite` explicitly permitted | Verified | `server/validation.ts` (`atomicWriteSecureFile`) |
| **ZIP Slip & Bombs** | Block relative escape entries and extreme compression ratios | Verified | `server/validation.ts` (`validateArchiveEntryPath`) |
| **Encryption at Rest** | AES-256-GCM with 12-byte CSPRNG IV, filename AAD, 16-byte tag, per-file scrypt salt | Verified | `server/crypto.ts` (`sealBufferAes256Gcm`) |
| **Integrity Verification** | SHA-256 digest checked with `timingSafeEqual` on unseal & `/api/vault/verify` | Verified | `server/crypto.ts`, `server/securityMonitor.ts` |
| **Secret Management** | Zero hardcoded API keys, master keys, or passwords; `.env.example` placeholders only | Verified | `server/crypto.ts`, `server/auth.ts`, `.env.example` |
| **RBAC & Least Privilege** | Default `operator` role; `viewer` restricted to read/preview; `admin` required for permanent delete & audit clear | Verified | `server/auth.ts` (`requirePermission`) |
| **Token Storage Safety** | Session Bearer token held in JS memory only (never `localStorage`/`sessionStorage`) | Verified | `src/services/vaultApi.ts` |
| **Malware & Extension Check** | Inspect magic bytes (`PE/ELF/Mach-O/PDF/PNG/JPEG/ZIP`), quarantine & seal mismatches | Verified | `server/validation.ts`, `server/securityMonitor.ts` |
| **Bulk Mutation Guard** | Flag/halt bursts `> 8` ops in 10 seconds with HTTP `429` | Verified | `server/securityMonitor.ts`, `server/app.ts` |
| **Sandboxed File Preview** | Byte/char limits, block executables, neutralize scripts, `CSP: default-src 'none'; sandbox` | Verified | `server/preview.ts`, `src/components/FilePreviewModal.tsx` |
| **Safe Deletion & Recovery** | Soft-delete Trash + Undo restore + Admin permanent delete confirmation modal | Verified | `server/securityMonitor.ts`, `src/components/DeleteConfirmModal.tsx` |
| **Privacy & Audit Chain** | SHA-256 hash-chained audit records with secret/path redaction & history clear | Verified | `server/audit.ts`, `src/components/CiaSecurityView.tsx` |
| **Safe Error Handling** | Sanitized JSON errors; no stack traces or host paths exposed to clients | Verified | `server/app.ts` |
| **Supply Chain Audit** | `bun audit` executed cleanly (`0` vulnerabilities across 261 packages) | Verified | `DEPENDENCIES.md`, `SECURITY_TEST_REPORT.md` |
