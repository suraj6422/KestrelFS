# KestrelFS Security Test & Verification Report (`SECURITY_TEST_REPORT.md`)

## 1. Test Execution Summary
All results below reflect actual commands executed against the current codebase.

### Automated Security & Integration Suite (`npm test`)
- **Command**: `npm test` (`tsx --test tests/security.test.ts`)
- **Result**: **Passed (19 / 19 tests passed, 0 failed across 8 suites)**
- **Covered Controls**:
  1. **Path Handling & Boundary Confinement (4/4 passed)**:
     - Blocked directory traversal (`../../etc/passwd`, `..\\..\\Windows\\System32\\cmd.exe`, `%2e%2e%2fsecret.txt`), UNC paths, NTFS ADS streams (`:`), null bytes, shell metacharacters, `.env`, and reserved names (`CON`).
     - Rejected vault symbolic link escapes (`SYMLINK_BLOCKED`).
     - Rejected multi-linked hard links (`HARDLINK_BLOCKED`).
     - Blocked unintended overwrites (`OVERWRITE_PREVENTED`).
  2. **Archive Safety (3/3 passed)**:
     - Blocked ZIP Slip relative/absolute/drive entry paths (`ZIP_SLIP_BLOCKED`).
     - Blocked decompression bombs exceeding size or expansion ratio thresholds (`ARCHIVE_BOMB_BLOCKED`).
     - Allowed safe relative archive paths within bounds.
  3. **Malware & Extension Mismatch Quarantine (1/1 passed)**:
     - Detected Windows PE (`MZ`) executable disguised as `innocent_invoice.pdf`, automatically routed it to `.quarantine`, and force-sealed it with AES-256-GCM.
  4. **Cryptography & Integrity (2/2 passed)**:
     - Verified AES-256-GCM round-trip sealing/unsealing, SHA-256 digest matching, AAD mismatch rejection, and ciphertext byte-tampering rejection.
     - Verified salted `scrypt` passcode hashing and constant-time comparison.
  5. **Sandboxed File Preview (2/2 passed)**:
     - Verified inline `<script>`, `onerror=`, and `javascript:` neutralization, `6,000`-character truncation, and `Content-Security-Policy: default-src 'none'; sandbox`.
     - Blocked preview rendering for ELF binary executables (`blocked_executable`).
  6. **HTTP RBAC, Trash/Undo, Bulk Guard & Audit Chain (4/4 passed)**:
     - Rejected unauthenticated calls (`401`); enforced `viewer` read-only permissions (`403` on write); enforced `operator` restriction against permanent deletion (`403`); enforced `admin` explicit confirmation requirement (`400` without `confirmPermanent: true`, `200` when confirmed).
     - Verified HTTP traversal rejection (`403 PATH_TRAVERSAL_BLOCKED`) without leaking stack traces.
     - Verified bulk deletion burst rate guard triggering HTTP `429 BULK_DELETE_GUARD`.
     - Verified audit log redaction of API keys, Bearer tokens, and deep filesystem paths alongside 64-hex SHA-256 `chainHash` generation.
  7. **Confined Subfolders, Move/Rename AAD Re-sealing, Copy, Download & AI Auth Boundaries (3/3 passed)**:
     - Blocked folder path traversal (`legal/../secret`, `../outside`), hidden `.` directories, nesting > 5 levels, and symlinked subdirectories (`SYMLINK_BLOCKED`).
     - Verified confined folder creation, subfolder file saves, atomic move/rename with AES-256-GCM AAD re-sealing (`verifyIntegrity` & decryption pass under new filename), copy/duplication, and overwrite blocking (`OVERWRITE_PREVENTED`).
     - Verified HTTP RBAC (`401` on unauthenticated AI routes, `403` for `viewer` folder creation) and safe download headers (`Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`).

### Dependency & Supply Chain Audit (`bun audit`)
- **Command**: `bun audit`
- **Result**: **`No vulnerabilities found (checked 261 packages)`**
