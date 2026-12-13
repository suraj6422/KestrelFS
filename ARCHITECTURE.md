# KestrelFS System & Security Architecture (`ARCHITECTURE.md`)

## 1. High-Level Layered Topology

```
+-----------------------------------------------------------------------+
| Browser Client (React 19 + Vite + Tailwind CSS v4)                    |
| - UI Views: SmartExplorer, MlCategorization, SmartSearch, CiaSecurity |
| - Safety Modals: SaveCategoryModal, DocumentAnalyzerModal, FileActionModal, FilePreviewModal, DeleteConfirm |
| - In-Memory Auth Token (src/services/vaultApi.ts) — zero WebStorage   |
+-----------------------------------+-----------------------------------+
                                    | HTTPS / Fetch + Bearer HMAC Token
                                    v
+-----------------------------------------------------------------------+
| Express API Boundary (server/app.ts)                                  |
| - Security Headers (nosniff, no-referrer, Permissions-Policy)         |
| - RBAC Middleware (server/auth.ts): viewer / operator / admin         |
| - Request & Path Validation (server/validation.ts)                    |
| - Sandboxed Preview Handler (server/preview.ts) + Strict CSP          |
| - Gemini AI Integration (@google/genai, server-side GEMINI_API_KEY)   |
+-----------------------------------+-----------------------------------+
                                    |
          +-------------------------+-------------------------+
          v                                                   v
+----------------------------------+     +------------------------------+
| SecurityMonitorService           |     | AuditLogService              |
| (server/securityMonitor.ts)      |     | (server/audit.ts)            |
| - Magic-byte quarantine          |     | - SHA-256 hash chaining      |
| - AES-256-GCM + scrypt KDF       |     | - Secret & OS path redaction |
| - Bulk mutation burst detection  |     | - Retention & privacy rules  |
| - Folders, Move/Copy & Snapshots |     +------------------------------+
+----------------------------------+
          |
          v
+-----------------------------------------------------------------------+
| Confined Filesystem Vault (vault_storage/, mode 0o700)                |
| - Confined directories (<= 5 levels, symlink & hidden dir blocked)    |
| - Active vault files + .vault-index.json                              |
| - .quarantine/  (auto-isolated executables & spoofed extensions)      |
| - .trash/       (reversible soft deletions awaiting restore/purge)    |
| - .snapshots/   (immutable backup copies written atomically on save)  |
+-----------------------------------------------------------------------+
```

## 2. Module Responsibilities
- **`server.ts` & `server/app.ts`**: Express bootstrap, Vite dev/prod static serving, global security headers, route registration, confined filesystem routes (`/api/vault/tree`, `/api/vault/folders`, `/api/vault/move`, `/api/vault/copy`, `/api/vault/download`), Gemini AI endpoints (`/api/nl-query`, `/api/agent-command`, `/api/categorize`, `/api/decisions/evaluate`, `/api/analyze-doc`, `/api/semantic-embed-search`), and fail-closed error handling.
- **`server/validation.ts`**: `validateFileName`, `validateFolderPath`, `validateArchiveEntryPath`, `resolveSafeVaultPath`, `resolveSafeFolderDir`, `resolveSafeVaultFileInFolder`, `resolveMimeTypeForFile`, `inspectFileSignature`, `atomicWriteSecureFile`, and `sanitizeTextInput`.
- **`server/crypto.ts`**: `sealBufferAes256Gcm`, `unsealBufferAes256Gcm`, `computeSha256`, `hashPasscode`, `verifyPasscode`.
- **`server/auth.ts`**: Least-privilege RBAC matrix (`viewer`, `operator`, `admin`), HMAC-SHA256 session token issuance/verification, and `requirePermission` middleware.
- **`server/preview.ts`**: Isolated text/metadata preview builder with byte/character caps, executable blocking, XSS sequence neutralization, and `default-src 'none'; sandbox` CSP headers.
- **`server/securityMonitor.ts`**: Vault storage controller managing confined subfolders, atomic disk saves, move/rename (with GCM AAD re-sealing), copy/duplication, `.quarantine`, `.trash`, `.snapshots`, AES-256-GCM sealing, SHA-256 verification, and bulk mutation burst detection.
- **`server/audit.ts`**: Tamper-evident hash-chained audit trail with credential/path redaction and configurable privacy minimization.
- **`server/vaultSeed.ts`**: Populates non-sensitive initial sample files into `vault_storage/` on first boot so preview, seal, integrity verification, and Trash/Undo work immediately.
