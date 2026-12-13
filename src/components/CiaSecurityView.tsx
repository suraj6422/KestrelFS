import React, { useEffect, useState } from 'react';
import {
  AuditRecordDto,
  clearAuditHistoryApi,
  fetchAuditLogApi,
  RbacRole,
  updateAuditPrivacyApi,
} from '../services/vaultApi';
import { ActivityLogEntry, VaultFile } from '../types/kestrel';

interface CiaSecurityViewProps {
  files: VaultFile[];
  trashedFiles: VaultFile[];
  activityLogs: ActivityLogEntry[];
  activeRole: RbacRole;
  onChangeRole: (role: RbacRole, passcode?: string) => Promise<void>;
  onRemediateFile: (fileId: string) => void;
  onRemediateAll: () => void;
  onRestoreFromTrash: (file: VaultFile) => Promise<void>;
}

export const CiaSecurityView: React.FC<CiaSecurityViewProps> = ({
  files,
  trashedFiles,
  activityLogs,
  activeRole,
  onChangeRole,
  onRemediateFile,
  onRemediateAll,
  onRestoreFromTrash,
}) => {
  const [auditRecords, setAuditRecords] = useState<AuditRecordDto[]>([]);
  const [privacyMinimize, setPrivacyMinimize] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [showPasscodePrompt, setShowPasscodePrompt] = useState(false);

  const alertFiles = files.filter((f) => f.hasAlert);
  const encryptedCount = files.filter(
    (f) => f.ciaStatus !== 'unencrypted' && f.ciaStatus !== 'quarantined'
  ).length;
  const verifiedIntegrityCount = files.filter((f) => f.ciaStatus !== 'drift').length;

  const loadAudit = async () => {
    try {
      const data = await fetchAuditLogApi();
      setAuditRecords(data.records);
      setPrivacyMinimize(data.config.privacyMinimizePaths);
    } catch {
      // ignore if viewer/unauthenticated
    }
  };

  useEffect(() => {
    loadAudit();
  }, [activeRole, files.length, trashedFiles.length]);

  const handleRoleSwitch = async (nextRole: RbacRole) => {
    setRoleError(null);
    if (nextRole === 'admin') {
      try {
        await onChangeRole('admin', adminPasscode || undefined);
        setShowPasscodePrompt(false);
        setAdminPasscode('');
      } catch (err) {
        setShowPasscodePrompt(true);
        setRoleError(err instanceof Error ? err.message : 'Admin passcode required.');
      }
      return;
    }
    try {
      await onChangeRole(nextRole);
      setShowPasscodePrompt(false);
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const handleTogglePrivacy = async () => {
    const next = !privacyMinimize;
    try {
      await updateAuditPrivacyApi({ privacyMinimizePaths: next });
      setPrivacyMinimize(next);
      loadAudit();
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Admin role required to update privacy policy.');
    }
  };

  const handleClearHistory = async () => {
    try {
      await clearAuditHistoryApi();
      loadAudit();
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Admin role required to clear audit history.');
    }
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            CIA Triad Security Posture &amp; RBAC
          </h1>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Confidentiality (AES-256-GCM), Integrity (SHA-256), Availability (3-node replication), and Least-Privilege Access
          </p>
        </div>

        {alertFiles.length > 0 && (
          <button
            type="button"
            onClick={onRemediateAll}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg hover:bg-light-primary-container transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              verified_user
            </span>
            <span>Enforce CIA across {alertFiles.length} alerts</span>
          </button>
        )}
      </div>

      {/* RBAC Role Switcher & Privacy Controls */}
      <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              Session Authorization (RBAC)
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Principle of Least Privilege: Viewer (read/preview), Operator (save/seal/trash), Admin (permanent delete &amp; audit policy)
            </p>
          </div>
          <div className="flex items-center gap-gutter-xs p-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            {(['viewer', 'operator', 'admin'] as RbacRole[]).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => handleRoleSwitch(role)}
                className={`px-gutter-sm py-1 rounded text-label-sm capitalize transition-colors ${
                  activeRole === role
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>

        {showPasscodePrompt && (
          <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
            <input
              type="password"
              value={adminPasscode}
              onChange={(e) => setAdminPasscode(e.target.value)}
              placeholder="Enter VAULT_ADMIN_PASSCODE..."
              className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm py-1 text-body-sm"
            />
            <button
              type="button"
              onClick={() => handleRoleSwitch('admin')}
              className="px-gutter-md py-1 rounded bg-light-primary text-light-on-primary text-label-sm"
            >
              Verify Elevation
            </button>
          </div>
        )}

        {roleError && (
          <p className="text-body-sm text-light-error dark:text-dark-error">{roleError}</p>
        )}
      </section>

      {/* CIA Triad Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <article className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Confidentiality
            </span>
            <span className="material-symbols-outlined text-headline-md text-success dark:text-emerald-400" aria-hidden="true">
              lock
            </span>
          </div>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {encryptedCount}/{files.length} indexed
          </p>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            AES-256-GCM authenticated sealing with scrypt key derivation
          </p>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Integrity
            </span>
            <span className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary" aria-hidden="true">
              fingerprint
            </span>
          </div>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            {verifiedIntegrityCount}/{files.length} verified
          </p>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Continuous SHA-256 verification and tamper-chained audit log
          </p>
        </article>

        <article className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Availability
            </span>
            <span className="material-symbols-outlined text-headline-md text-success dark:text-emerald-400" aria-hidden="true">
              cloud_done
            </span>
          </div>
          <p className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            3/3 nodes
          </p>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Immutable backup snapshots &amp; reversible Trash recovery
          </p>
        </article>
      </div>

      {/* Pending Remediation Table */}
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
          Files Requiring CIA Attention ({alertFiles.length})
        </h2>
        <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
          {alertFiles.length === 0 ? (
            <div className="p-gutter-lg text-center text-body-md text-success dark:text-emerald-400">
              All monitored vault files satisfy Confidentiality, Integrity, and Availability policies.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                <tr>
                  <th className="px-gutter-sm py-gutter-sm text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    File
                  </th>
                  <th className="px-gutter-sm py-gutter-sm text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Finding
                  </th>
                  <th className="px-gutter-sm py-gutter-sm text-label-sm uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {alertFiles.map((file) => (
                  <tr key={file.id}>
                    <td className="px-gutter-sm py-gutter-sm">
                      <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface block">
                        {file.name}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {file.category}
                      </span>
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm text-warning dark:text-amber-400">
                      {file.ciaBadgeText} · {file.integrity}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm">
                      <button
                        type="button"
                        onClick={() => onRemediateFile(file.id)}
                        className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-label-lg hover:bg-light-primary-container"
                      >
                        Seal &amp; Verify
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Vault Trash & Recovery */}
      {trashedFiles.length > 0 && (
        <section className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Vault Trash &amp; Recovery ({trashedFiles.length})
          </h2>
          <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {trashedFiles.map((file) => (
              <div key={file.id} className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-md">
                <div>
                  <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface block">
                    {file.name}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {file.category} · Reversible Trash
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreFromTrash(file)}
                  className="px-gutter-md py-gutter-xs rounded border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary text-label-lg"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tamper-Evident Security Audit Log & Privacy Controls */}
      <section className="flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Tamper-Evident Security Audit Log
          </h2>
          <div className="flex items-center gap-gutter-sm">
            <label className="flex items-center gap-gutter-xs text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer">
              <input
                type="checkbox"
                checked={privacyMinimize}
                onChange={handleTogglePrivacy}
              />
              <span>Minimize filenames in logs</span>
            </label>
            <button
              type="button"
              onClick={handleClearHistory}
              className="px-gutter-sm py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container"
            >
              Clear history
            </button>
          </div>
        </div>
        <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          {auditRecords.length > 0
            ? auditRecords.slice(0, 12).map((rec) => (
                <div
                  key={rec.id}
                  className="px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary mr-2">
                      [{rec.event}]
                    </span>
                    <span className="text-body-sm text-light-on-surface dark:text-dark-on-surface">
                      {rec.resourceRef} — {rec.detail}
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {rec.actorRole} · {rec.outcome} · #{rec.chainHash.slice(0, 8)}
                  </span>
                </div>
              ))
            : activityLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-md"
                >
                  <div className="flex items-center gap-gutter-sm">
                    <span
                      className="material-symbols-outlined text-body-md text-light-primary dark:text-dark-primary"
                      aria-hidden="true"
                    >
                      {entry.icon}
                    </span>
                    <span className="text-body-md text-light-on-surface dark:text-dark-on-surface">
                      {entry.title}
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {entry.meta}
                  </span>
                </div>
              ))}
        </div>
      </section>
    </div>
  );
};
