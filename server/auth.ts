import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { auditLog } from './audit';

export type RbacRole = 'viewer' | 'operator' | 'admin';

export type Permission =
  | 'vault:read'
  | 'vault:preview'
  | 'vault:write'
  | 'vault:seal'
  | 'vault:trash'
  | 'vault:restore'
  | 'vault:permanent_delete'
  | 'audit:read'
  | 'audit:manage';

const ROLE_PERMISSIONS: Record<RbacRole, Set<Permission>> = {
  viewer: new Set(['vault:read', 'vault:preview', 'audit:read']),
  operator: new Set([
    'vault:read',
    'vault:preview',
    'vault:write',
    'vault:seal',
    'vault:trash',
    'vault:restore',
    'audit:read',
  ]),
  admin: new Set([
    'vault:read',
    'vault:preview',
    'vault:write',
    'vault:seal',
    'vault:trash',
    'vault:restore',
    'vault:permanent_delete',
    'audit:read',
    'audit:manage',
  ]),
};

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? Buffer.from(process.env.SESSION_SECRET, 'utf8')
    : crypto.randomBytes(32);

export interface SessionClaims {
  sid: string;
  role: RbacRole;
  iat: number;
  exp: number;
}

export function issueSessionToken(role: RbacRole): string {
  const now = Math.floor(Date.now() / 1000);
  const claims: SessionClaims = {
    sid: crypto.randomBytes(12).toString('hex'),
    role,
    iat: now,
    exp: now + 60 * 60 * 8,
  };
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionClaims;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp < now) return null;
    if (!['viewer', 'operator', 'admin'].includes(parsed.role)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  sessionClaims?: SessionClaims;
}

export function requirePermission(permission: Permission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      auditLog.append({
        event: 'ACCESS_DENIED',
        actorRole: 'anonymous',
        resourceName: req.path,
        outcome: 'BLOCKED',
        detail: `Missing Bearer token for permission ${permission}`,
      });
      res.status(401).json({ error: 'Authentication token required.', code: 'UNAUTHORIZED' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const claims = verifySessionToken(token);
    if (!claims) {
      auditLog.append({
        event: 'ACCESS_DENIED',
        actorRole: 'invalid_token',
        resourceName: req.path,
        outcome: 'BLOCKED',
        detail: `Invalid or expired session token for ${permission}`,
      });
      res.status(401).json({ error: 'Invalid or expired session token.', code: 'INVALID_SESSION' });
      return;
    }

    const allowed = ROLE_PERMISSIONS[claims.role]?.has(permission) ?? false;
    if (!allowed) {
      auditLog.append({
        event: 'ACCESS_DENIED',
        actorRole: claims.role,
        resourceName: req.path,
        outcome: 'BLOCKED',
        detail: `Role '${claims.role}' lacks permission '${permission}'`,
      });
      res.status(403).json({
        error: `Role '${claims.role}' is not authorized to perform '${permission}'.`,
        code: 'FORBIDDEN',
      });
      return;
    }

    req.sessionClaims = claims;
    next();
  };
}
