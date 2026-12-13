# KestrelFS Threat Model (`THREAT_MODEL.md`)

## 1. System Scope & Trust Boundaries
- **Trust Boundary A (Browser UI <-> Express API)**: Untrusted HTTP requests, filenames, uploaded bytes, search queries, and role switches enter `/api/*`.
- **Trust Boundary B (Express API <-> `vault_storage/` Filesystem)**: File writes, reads, previews, Trash moves, and permanent deletes interact with local OS storage.
- **Trust Boundary C (Express API <-> Gemini AI Service)**: Sanitized metadata context is transmitted to `@google/genai` when `GEMINI_API_KEY` is configured.

## 2. Assets to Protect
1. Encrypted and plaintext vault documents inside `vault_storage/`.
2. Master encryption key (`VAULT_MASTER_KEY`), session signing secret (`SESSION_SECRET`), admin passcode (`VAULT_ADMIN_PASSCODE`), and `GEMINI_API_KEY`.
3. Tamper-evident audit history and user metadata privacy.
4. Browser execution origin (XSS prevention during file preview and search display).

## 3. Threat Analysis & Mitigations (STRIDE)

| Threat Category | Attack Scenario / Vector | Mitigation Implemented | Verification Reference |
| --- | --- | --- | --- |
| **Spoofing / Broken Access Control** | Unauthenticated API access or `viewer` / `operator` attempting admin permanent deletion or audit clearing | HMAC-SHA256 Bearer session verification (`verifySessionToken`) + `requirePermission()` RBAC checks on every `/api/vault/*` route; optional `VAULT_ADMIN_PASSCODE` scrypt verification | `tests/security.test.ts` Suite 6 |
| **Path & Symlink Traversal** | Filenames using `../`, `..\\`, `%2e%2e%2f`, UNC `\\host\share`, NTFS ADS `:stream`, null bytes, or vault symlinks/hardlinks pointing to `/etc/passwd` | `validateFileName()` + `resolveSafeVaultPath()` canonical `realpathSync` boundary check + `lstatSync` symlink/hardlink rejection + `O_NOFOLLOW` temp file creation | `tests/security.test.ts` Suite 1 |
| **ZIP Slip & Archive Bombs** | Malicious archive entry containing `../../evil.sh` or `1000:1` compression bomb | `validateArchiveEntryPath()` normalizes POSIX paths, blocks escapes/colons/absolute paths, and caps uncompressed size & expansion ratio | `tests/security.test.ts` Suite 2 |
| **Malware Spoofing & Ransomware** | Disguised PE (`MZ`) or ELF binary uploaded as `.pdf`; high-velocity bulk deletion/encryption script | `inspectFileSignature()` compares magic bytes vs. extension and auto-quarantines + AES-256-GCM seals suspicious payloads; `recordMutationAndCheckBurst()` blocks `> 8` ops/10s with `429` | `tests/security.test.ts` Suites 3 & 6 |
| **Tampering (Data at Rest & Logs)** | Modifying encrypted vault bytes or tampering with audit log entries | AES-256-GCM 16-byte authentication tag bound to filename AAD + SHA-256 digest check on unseal; SHA-256 hash-chained `AuditLogService` | `tests/security.test.ts` Suites 4 & 6 |
| **XSS / Malicious Preview Execution** | Uploading HTML/JS payload or oversized text file and triggering file preview | `generateSandboxedPreview()` caps reads at 256 KB / 6,000 chars, strips `<script>`/`on*`/`javascript:`/`<iframe>`, sets `Content-Security-Policy: default-src 'none'; sandbox`, and UI renders `<pre>` text nodes only | `tests/security.test.ts` Suite 5 |
| **Information Disclosure** | Stack traces, host filesystem paths, or `GEMINI_API_KEY` leaking in error JSON or audit logs | Express error handler returns generic messages/codes; `redactSensitiveText()` scrubs API keys, Bearer tokens, and deep filesystem paths | `tests/security.test.ts` Suite 6 |
| **Accidental / Unrecoverable Data Loss** | Mistaken deletion of active file | Default `POST /api/vault/trash` moves file to `.trash` with UI Undo (`POST /api/vault/restore`); immutable `.snapshots` copy written on save | `tests/security.test.ts` Suite 6 |
| **Prompt Injection via Filenames/Snippets** | Crafted filename attempting to hijack Gemini NL search/agent output | Inputs truncated & control-stripped (`sanitizeTextInput`); prompts explicitly instruct model to treat file metadata strictly as untrusted data; output parsed via strict JSON schema (`responseSchema`) | `server/app.ts` |
