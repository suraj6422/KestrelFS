import { inspectFileSignature } from './validation';

export const MAX_PREVIEW_BYTES = 256 * 1024; // 256 KB strict memory limit for preview
export const MAX_PREVIEW_CHARS = 6000;

export interface SandboxedPreviewResult {
  safeMode: 'sandboxed_text' | 'sandboxed_metadata' | 'blocked_executable';
  cspHeader: string;
  contentPreview: string;
  truncated: boolean;
  warnings: string[];
  detectedKind: string;
  byteLength: number;
}

/**
 * Strips any active script tags, event handlers, or dangerous URI schemes from text previews.
 * Treats all document contents as untrusted data.
 */
function neutralizeActiveContent(raw: string): { text: string; neutralizedCount: number } {
  let neutralizedCount = 0;
  let safe = raw;

  const patterns: RegExp[] = [
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    /on\w+\s*=\s*["'][^"']*["']/gi,
    /javascript\s*:/gi,
    /vbscript\s*:/gi,
    /<iframe\b[^>]*>/gi,
    /<object\b[^>]*>/gi,
    /<embed\b[^>]*>/gi,
  ];

  for (const pat of patterns) {
    safe = safe.replace(pat, () => {
      neutralizedCount++;
      return '[BLOCKED_ACTIVE_CONTENT]';
    });
  }

  return { text: safe, neutralizedCount };
}

/**
 * Sandboxed preview handler: enforces byte limits, execution isolation,
 * blocks executables/macros, and returns pure plain-text or metadata summaries.
 */
export function generateSandboxedPreview(
  fileName: string,
  content: Buffer
): SandboxedPreviewResult {
  const inspection = inspectFileSignature(fileName, content);
  const warnings = [...inspection.suspiciousFlags];

  if (inspection.isExecutable) {
    return {
      safeMode: 'blocked_executable',
      cspHeader: "default-src 'none'; sandbox",
      contentPreview:
        'Preview blocked: executable binaries and active scripts cannot be executed or rendered in KestrelFS.',
      truncated: false,
      warnings,
      detectedKind: inspection.detectedKind,
      byteLength: content.length,
    };
  }

  const slice = content.subarray(0, MAX_PREVIEW_BYTES);
  const truncatedBySize = content.length > MAX_PREVIEW_BYTES;

  if (
    inspection.detectedKind === 'png' ||
    inspection.detectedKind === 'jpeg' ||
    inspection.detectedKind === 'zip' ||
    inspection.detectedKind === 'binary'
  ) {
    const hexHead = slice.subarray(0, 64).toString('hex').match(/.{1,2}/g)?.join(' ') || '';
    return {
      safeMode: 'sandboxed_metadata',
      cspHeader: "default-src 'none'; sandbox",
      contentPreview: `Binary/Media Header (${inspection.detectedKind.toUpperCase()}, ${content.length} bytes)\nMagic Bytes: ${hexHead}`,
      truncated: truncatedBySize,
      warnings,
      detectedKind: inspection.detectedKind,
      byteLength: content.length,
    };
  }

  // Safe UTF-8 text or PDF ASCII header extraction with active content neutralization
  const rawText = slice.toString('utf8');
  const { text, neutralizedCount } = neutralizeActiveContent(rawText);
  if (neutralizedCount > 0) {
    warnings.push(`Neutralized ${neutralizedCount} active script/markup sequence(s) inside sandbox.`);
  }

  const clipped = text.slice(0, MAX_PREVIEW_CHARS);
  return {
    safeMode: 'sandboxed_text',
    cspHeader: "default-src 'none'; sandbox",
    contentPreview: clipped,
    truncated: truncatedBySize || text.length > MAX_PREVIEW_CHARS,
    warnings,
    detectedKind: inspection.detectedKind,
    byteLength: content.length,
  };
}
