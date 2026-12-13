# KestrelFS Dependency & Supply Chain Inventory (`DEPENDENCIES.md`)

## 1. Audit Summary
- **Lockfile / Package Manager**: `bun.lock`
- **Audit Command**: `bun audit`
- **Audit Status**: **0 vulnerabilities found across 261 packages**

## 2. Production Dependencies (`package.json`)
| Package | Version | Purpose | Security & Supply Chain Notes |
| --- | --- | --- | --- |
| `@google/genai` | `^3.9.0` | Server-side Gemini AI integration (`gemini-4-hydrogen`) | Invoked exclusively from Express (`/api/nl-query`, `/api/agent-command`, `/api/categorize`) using `process.env.GEMINI_API_KEY`. Never bundled in browser JS. |
| `express` | `^4.21.2` | HTTP API & middleware server | `x-powered-by` disabled; JSON body capped at `12mb`; global defensive headers and RBAC middleware applied. |
| `dotenv` | `^17.2.3` | Server-side `.env` loading | Loaded strictly on server startup; `.env` is gitignored. |
| `react` / `react-dom` | `^19.0.1` | Client SPA UI rendering | Strict JSX escaping; zero `dangerouslySetInnerHTML` or `innerHTML` sinks. |
| `lucide-react` | `^0.546.0` | Icon primitives | Static UI icons only. |
| `motion` | `^12.23.24` | UI animations | Client-side transitions only. |
| `@tailwindcss/vite` / `@vitejs/plugin-react` / `vite` | `^4.3.3` / `^6.1.1` / `^8.3.0` | Frontend build & dev middleware | Configured in `vite.config.ts`; Express owns the server entry (`server.ts`). |

## 3. Native & Minimal-Dependency Choices
- **Cryptography & KDF**: Implemented exclusively with Node.js built-in `node:crypto` (`aes-256-gcm`, `sha256`, `hmac`, `scryptSync`, `timingSafeEqual`, `randomBytes`) rather than adding extra third-party crypto or native C++ binding packages, minimizing supply-chain attack surface.
- **Filesystem & Validation**: Implemented directly with Node.js `node:fs` (`realpathSync`, `lstatSync`, `openSync` with `O_CREAT | O_EXCL | O_NOFOLLOW`, `fsyncSync`, `renameSync`) and `node:path`.
