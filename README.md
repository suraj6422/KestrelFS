# KestrelFS

**KestrelFS** is an AI-assisted, security-first smart file explorer and confined vault workspace. It pairs automated ML file classification, structured document analysis, calibrated decision scoring, and multimodal vector search with defense-in-depth filesystem security (AES-256-GCM sealing, SHA-256 integrity checks, least-privilege RBAC, magic-byte quarantine, and sandboxed previews).

---

## Core Features

### Confined Vault Filesystem
- **Directory & File Operations**: Create confined nested folders (up to 5 levels), upload and save files into target folders, duplicate/copy files, atomically move or rename files (automatically re-sealing AES-256-GCM AAD under the updated filename), and download unsealed attachments with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **Reversible Trash & Immutable Snapshots**: Soft-delete files to `.trash/` with one-click Undo/Restore, atomic snapshot backups in `.snapshots/`, and admin-confirmed permanent deletion.
- **Customizable Workspace**: Switch between **Smart File Explorer**, **ML Categorization & Tagging**, **Smart Search**, and **CIA Security Posture** views with light/dark mode, accent themes, and compact/comfortable table density.

### Server-Side AI & ML Workflows
- **Document & File Analysis (`gemini-4-hydrogen`)**: Inspect uploaded `.pdf`, `.docx`, `.xlsx`, `.pptx`, `.csv`, `.txt`, or image files (or existing vault files) to generate grounded summaries, extracted structured fields, and Q&A.
- **Calibrated Sort, Score & Decide (`gemini-decision-1`)**: Evaluate incoming files via the Gemini Decisions API for category routing (`choice`), sensitivity tier (`score` rubric 1–4), encryption need (`noul`), and auto-routing safety (`noul`).
- **Multimodal Smart Search (`gemini-embedding-2` & `gemini-4-hydrogen`)**: Search by natural language intent or rank files via cosine similarity using text plus optional reference images, audio, or PDFs.
- **Kestrel Agent Command Bar**: Execute natural-language vault triage and policy actions across indexed files.

### Security by Design
- **Path & Boundary Confinement**: Rejects directory/encoded traversal, UNC/device paths, NTFS ADS streams, null bytes, shell metacharacters, hidden `.` directories, symbolic links, hard links, and unintended overwrites (`409 OVERWRITE_PREVENTED`).
- **Archive & Malware Guards**: Validates archive entries against ZIP Slip and decompression bombs, inspects magic bytes on upload, and auto-quarantines disguised or executable payloads (`MZ`/`PE`, `ELF`, Mach-O, shebang scripts) into `.quarantine/` force-sealed with AES-256-GCM.
- **Cryptography & Access Control**: Authenticated encryption (`AES-256-GCM` with per-file filename AAD), `scrypt` salted passcodes, HMAC-SHA256 bearer sessions held only in client memory, least-privilege RBAC (`viewer`, `operator`, `admin`), and bulk-mutation velocity burst detection (`429 BULK_DELETE_GUARD`).
- **Sandboxed Previews & Audit Chain**: Neutralizes script/event-handler payloads with `Content-Security-Policy: default-src 'none'; sandbox` and records events in a SHA-256 hash-chained audit trail with automatic secret and OS-path redaction.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4
- **Backend**: Node.js, Express (`server.ts` & `server/`)
- **AI SDK**: `@google/genai` (server-side proxy routes under `/api/*`)
- **Testing**: Node.js built-in test runner via `tsx --test`

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and configure as needed:

```bash
cp .env.example .env
```

| Variable | Required | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | For AI features | Server-side Gemini API key (never exposed to browser code) |
| `APP_URL` | Optional | Public URL where the app is hosted |
| `VAULT_MASTER_KEY` | Optional | 32+ character master secret for AES-256-GCM sealing (ephemeral CSPRNG key used in dev if omitted) |
| `VAULT_ADMIN_PASSCODE` | Optional | Passcode required to elevate a session to the `admin` role |
| `PORT` | Optional | Server port (defaults to `3000`) |

### 3. Run in Development
```bash
npm run dev
```
The Express + Vite server listens on `http://localhost:3000`.

### 4. Verify Tests, Types & Build
```bash
npm test       # Runs tests/security.test.ts (19 tests across 8 suites)
npm run lint   # Runs tsc --noEmit
npm run build  # Builds client bundle to dist/
```

---

## Project Structure

```text
├── server.ts                  # Express + Vite/static production server entry point
├── server/
│   ├── app.ts                 # API routes, security headers, Gemini AI endpoints
│   ├── audit.ts               # Hash-chained audit logger with secret/path redaction
│   ├── auth.ts                # HMAC session tokens and viewer/operator/admin RBAC
│   ├── crypto.ts              # AES-256-GCM sealing, SHA-256 digests, scrypt passcodes
│   ├── preview.ts             # Sandboxed preview renderer with CSP enforcement
│   ├── securityMonitor.ts     # Vault storage engine (folders, move/copy, trash, quarantine)
│   ├── validation.ts          # Path confinement, magic-byte inspection, atomic file writes
│   └── vaultSeed.ts           # Non-sensitive initial sample files for sandbox startup
├── src/
│   ├── App.tsx                # Workspace shell, role session sync, and modal orchestration
│   ├── components/            # Explorer, ML Categorization, Smart Search, CIA Security, Modals
│   ├── services/vaultApi.ts   # Authenticated API client (in-memory token only)
│   └── types/kestrel.ts       # Shared client TypeScript interfaces
└── tests/
    └── security.test.ts       # Filesystem, crypto, RBAC, preview, and HTTP integration tests
```

---

## Security Documentation

Detailed security documentation is maintained in the repository root:
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — System and security boundary topology
- [`SECURITY.md`](SECURITY.md) — Security controls and cryptographic design
- [`THREAT_MODEL.md`](THREAT_MODEL.md) — Threat actors, assets, and mitigations
- [`SECURITY_CHECKLIST.md`](SECURITY_CHECKLIST.md) — Verification checklist
- [`SECURITY_TEST_REPORT.md`](SECURITY_TEST_REPORT.md) — Executed security test and dependency audit results
- [`DEPENDENCIES.md`](DEPENDENCIES.md) — Dependency inventory and audit notes
