import crypto from 'crypto';

export type AuditEventType =
  | 'FILE_CREATED'
  | 'FILE_MODIFIED'
  | 'FILE_SEALED'
  | 'INTEGRITY_VERIFIED'
  | 'FILE_PREVIEWED'
  | 'FILE_DOWNLOADED'
  | 'FILE_MOVED'
  | 'FILE_COPIED'
  | 'FOLDER_CREATED'
  | 'FILE_TRASHED'
  | 'FILE_RESTORED'
  | 'FILE_DELETED_PERMANENT'
  | 'FILE_QUARANTINED'
  | 'ACCESS_DENIED'
  | 'ROLE_CHANGED'
  | 'SECURITY_WARNING'
  | 'BULK_ANOMALY'
  | 'HISTORY_CLEARED';

export interface AuditRecord {
  id: string;
  timestamp: string;
  event: AuditEventType;
  actorRole: string;
  resourceRef: string; // privacy-minimized resource identifier (never full OS paths or secrets)
  outcome: 'ALLOWED' | 'BLOCKED' | 'WARNED';
  detail: string;
  chainHash: string;
}

const SECRET_PATTERNS = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /sk-[0-9A-Za-z]{16,}/g,
  /ghp_[0-9A-Za-z]{20,}/g,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /(password|passcode|secret|token|apikey|api_key)\s*[:=]\s*\S+/gi,
];

/**
 * Redacts potential credentials, tokens, and full filesystem paths before logging.
 */
export function redactSensitiveText(input: string): string {
  let out = input;
  for (const pat of SECRET_PATTERNS) {
    out = out.replace(pat, '[REDACTED]');
  }
  // Minimize any absolute filesystem path prefixes (e.g. /Users/alice/... or C:\Users\...)
  out = out.replace(/([A-Za-z]:)?(\/[A-Za-z0-9._-]+){3,}/g, '[REDACTED_PATH]');
  return out.slice(0, 240);
}

/**
 * Privacy-minimized filename reference (keeps short display name or masked hash).
 */
export function minimizeResourceRef(fileName: string, privacyMinimize = true): string {
  const safe = redactSensitiveText(fileName);
  if (!privacyMinimize) return safe;
  const digest = crypto.createHash('sha256').update(safe).digest('hex').slice(0, 8);
  const extIdx = safe.lastIndexOf('.');
  const ext = extIdx > 0 ? safe.slice(extIdx) : '';
  return `vault:${digest}${ext}`;
}

class AuditLogService {
  private records: AuditRecord[] = [];
  private retentionLimit = 500;
  private lastChainHash = '0'.repeat(64);
  private privacyMinimizePaths = false;

  public setRetentionLimit(limit: number): void {
    this.retentionLimit = Math.max(50, Math.min(5000, limit));
    if (this.records.length > this.retentionLimit) {
      this.records = this.records.slice(0, this.retentionLimit);
    }
  }

  public setPrivacyMinimization(enabled: boolean): void {
    this.privacyMinimizePaths = enabled;
  }

  public getConfig() {
    return {
      retentionLimit: this.retentionLimit,
      privacyMinimizePaths: this.privacyMinimizePaths,
      totalEntries: this.records.length,
    };
  }

  public append(params: {
    event: AuditEventType;
    actorRole: string;
    resourceName: string;
    outcome: AuditRecord['outcome'];
    detail: string;
  }): AuditRecord {
    const timestamp = new Date().toISOString();
    const resourceRef = minimizeResourceRef(params.resourceName, this.privacyMinimizePaths);
    const detail = redactSensitiveText(params.detail);

    const payload = `${this.lastChainHash}|${timestamp}|${params.event}|${params.actorRole}|${resourceRef}|${params.outcome}|${detail}`;
    const chainHash = crypto.createHash('sha256').update(payload).digest('hex');
    this.lastChainHash = chainHash;

    const record: AuditRecord = {
      id: `aud-${crypto.randomBytes(6).toString('hex')}`,
      timestamp,
      event: params.event,
      actorRole: params.actorRole,
      resourceRef,
      outcome: params.outcome,
      detail,
      chainHash,
    };

    this.records.unshift(record);
    if (this.records.length > this.retentionLimit) {
      this.records = this.records.slice(0, this.retentionLimit);
    }

    return record;
  }

  public list(limit = 100): AuditRecord[] {
    return this.records.slice(0, Math.min(limit, this.retentionLimit));
  }

  public clearHistory(actorRole: string): number {
    const cleared = this.records.length;
    this.records = [];
    this.append({
      event: 'HISTORY_CLEARED',
      actorRole,
      resourceName: 'audit-history',
      outcome: 'ALLOWED',
      detail: `Cleared ${cleared} prior audit entries per user privacy control`,
    });
    return cleared;
  }
}

export const auditLog = new AuditLogService();
