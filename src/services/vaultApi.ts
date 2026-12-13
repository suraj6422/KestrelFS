export type RbacRole = 'viewer' | 'operator' | 'admin';

export interface AuditRecordDto {
  id: string;
  timestamp: string;
  event: string;
  actorRole: string;
  resourceRef: string;
  outcome: 'ALLOWED' | 'BLOCKED' | 'WARNED';
  detail: string;
  chainHash: string;
}

export interface SandboxedPreviewDto {
  safeMode: 'sandboxed_text' | 'sandboxed_metadata' | 'blocked_executable';
  cspHeader: string;
  contentPreview: string;
  truncated: boolean;
  warnings: string[];
  detectedKind: string;
  byteLength: number;
}

export interface VaultDiskRecordDto {
  id: string;
  name: string;
  folder: string;
  mimeType: string;
  category: string;
  sizeBytes: number;
  sha256: string;
  encrypted: boolean;
  quarantined: boolean;
  trashed: boolean;
  suspiciousFlags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DecisionAnswerNoul {
  type: 'noul';
  noul: number;
  confidence: number;
}

export interface DecisionAnswerChoice {
  type: 'choice';
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface DecisionAnswerScore {
  type: 'score';
  score: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface DecisionEvaluationDto {
  model: string;
  answers: {
    category_route?: DecisionAnswerChoice;
    sensitivity_tier?: DecisionAnswerScore;
    requires_encryption?: DecisionAnswerNoul;
    safe_for_auto_route?: DecisionAnswerNoul;
  };
  rubricLegend: string[];
}

export interface DocumentAnalysisDto {
  model: string;
  fileName: string;
  mimeType: string;
  summary: string;
  answer: string;
  keyPoints: string[];
  extractedData: Array<{ field: string; value: string }>;
  suggestedCategory: string;
  suggestedTags: string[];
}

export interface EmbedSearchMatchDto {
  id: string;
  similarity: number;
  score: number;
  why: string;
}

export interface EmbedSearchResponseDto {
  model: string;
  dimensions: number;
  matches: EmbedSearchMatchDto[];
}

// Session token held strictly in JS memory (never in localStorage or sessionStorage)
let inMemoryToken: string | null = null;
let currentRole: RbacRole = 'operator';

export async function ensureSession(role: RbacRole = currentRole, passcode?: string): Promise<{
  token: string;
  role: RbacRole;
}> {
  const res = await fetch('/api/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, passcode }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to establish authenticated session.');
  }
  inMemoryToken = data.token;
  currentRole = data.role;
  return { token: data.token, role: data.role };
}

export function getActiveRole(): RbacRole {
  return currentRole;
}

async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!inMemoryToken) {
    await ensureSession(currentRole);
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${inMemoryToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...init, headers });
}

export async function fetchVaultTreeApi(): Promise<{
  folders: string[];
  files: VaultDiskRecordDto[];
}> {
  const res = await authedFetch('/api/vault/tree');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to read vault directory tree.');
  return data;
}

export async function createFolderApi(folderPath: string): Promise<{
  folder: string;
  folders: string[];
}> {
  const res = await authedFetch('/api/vault/folders', {
    method: 'POST',
    body: JSON.stringify({ folderPath }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to create folder.');
  return data;
}

export async function moveOrRenameFileApi(params: {
  fileName: string;
  newFileName?: string;
  targetFolder?: string;
}): Promise<{ record: VaultDiskRecordDto; folders: string[] }> {
  const res = await authedFetch('/api/vault/move', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to move or rename file.');
  return data;
}

export async function copyFileApi(params: {
  fileName: string;
  copyName: string;
  targetFolder?: string;
}): Promise<VaultDiskRecordDto> {
  const res = await authedFetch('/api/vault/copy', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to duplicate file.');
  return data.record;
}

export async function downloadVaultFileApi(fileName: string): Promise<void> {
  const res = await authedFetch(`/api/vault/download?fileName=${encodeURIComponent(fileName)}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to download file.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export async function saveFileToVaultApi(params: {
  fileName: string;
  category: string;
  encryptOnSave: boolean;
  folder?: string;
  mimeType?: string;
  contentBase64?: string;
  contentText?: string;
  allowOverwrite?: boolean;
}): Promise<{ record: VaultDiskRecordDto; folders?: string[]; burstWarning: string | null }> {
  const res = await authedFetch('/api/vault/save', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save file securely.');
  return data;
}

export async function sealFileApi(fileName: string): Promise<VaultDiskRecordDto> {
  const res = await authedFetch('/api/vault/seal', {
    method: 'POST',
    body: JSON.stringify({ fileName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to seal file.');
  return data.record;
}

export async function verifyFileApi(fileName: string): Promise<{
  verified: boolean;
  expectedSha256: string;
  actualSha256: string;
}> {
  const res = await authedFetch('/api/vault/verify', {
    method: 'POST',
    body: JSON.stringify({ fileName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to verify SHA-256.');
  return data;
}

export async function previewFileSandboxedApi(fileName: string): Promise<SandboxedPreviewDto> {
  const res = await authedFetch('/api/vault/preview', {
    method: 'POST',
    body: JSON.stringify({ fileName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to render sandboxed preview.');
  return data;
}

export async function moveFileToTrashApi(fileName: string): Promise<VaultDiskRecordDto> {
  const res = await authedFetch('/api/vault/trash', {
    method: 'POST',
    body: JSON.stringify({ fileName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to move file to Trash.');
  return data.record;
}

export async function restoreFileFromTrashApi(fileName: string): Promise<VaultDiskRecordDto> {
  const res = await authedFetch('/api/vault/restore', {
    method: 'POST',
    body: JSON.stringify({ fileName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to restore file.');
  return data.record;
}

export async function permanentlyDeleteFileApi(fileName: string): Promise<void> {
  const res = await authedFetch('/api/vault/permanent', {
    method: 'DELETE',
    body: JSON.stringify({ fileName, confirmPermanent: true }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Permanent deletion failed.');
}

export async function fetchAuditLogApi(): Promise<{
  config: { retentionLimit: number; privacyMinimizePaths: boolean; totalEntries: number };
  records: AuditRecordDto[];
}> {
  const res = await authedFetch('/api/vault/audit');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load audit log.');
  return data;
}

export async function updateAuditPrivacyApi(params: {
  privacyMinimizePaths?: boolean;
  retentionLimit?: number;
  resetBulkAnomaly?: boolean;
}): Promise<void> {
  const res = await authedFetch('/api/vault/audit/privacy', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to update privacy policy.');
}

export async function clearAuditHistoryApi(): Promise<number> {
  const res = await authedFetch('/api/vault/audit/history', {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to clear audit history.');
  return data.cleared;
}

export async function evaluateDecisionApi(params: {
  fileName?: string;
  metadataText?: string;
  contentBase64?: string;
  mimeType?: string;
}): Promise<DecisionEvaluationDto> {
  const res = await authedFetch('/api/decisions/evaluate', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Decision evaluation failed.');
  return data;
}

export async function analyzeDocumentApi(params: {
  fileName?: string;
  contentBase64?: string;
  mimeType?: string;
  question?: string;
}): Promise<DocumentAnalysisDto> {
  const res = await authedFetch('/api/analyze-doc', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Document analysis failed.');
  return data;
}

export async function semanticEmbedSearchApi(params: {
  query?: string;
  queryMediaBase64?: string;
  queryMediaMime?: string;
  files: Array<{
    id: string;
    name: string;
    category: string;
    snippet?: string;
    tags?: string[];
    ciaSummary?: string;
  }>;
}): Promise<EmbedSearchResponseDto> {
  const res = await authedFetch('/api/semantic-embed-search', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Embedding similarity search failed.');
  return data;
}
