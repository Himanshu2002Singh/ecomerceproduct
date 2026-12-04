import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/http.js';

export type AuthUser = { id: string; email: string; fullName: string; roles: Role[] };
// eslint-disable-next-line @typescript-eslint/no-namespace
declare global { namespace Express { interface Request { user?: AuthUser } } }

export const COOKIE_NAME = 'fge_session';
export function setSessionCookie(res: Response, user: AuthUser, rememberMe = true, sessionVersion = 0) {
  const maxAge = rememberMe ? 30 * 24 * 60 * 60 * 1000 : undefined;
  const token = jwt.sign({ sub: user.id, sv: sessionVersion }, env.JWT_SECRET, { expiresIn: rememberMe ? '30d' : '12h', issuer: 'fge-api', audience: 'fge-store' });
  res.cookie(COOKIE_NAME, token, { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'lax', path: '/', ...(maxAge ? { maxAge } : {}) });
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) throw new HttpError(401, 'Sign in to continue.');
    const decoded = jwt.verify(token, env.JWT_SECRET, { issuer: 'fge-api', audience: 'fge-store' });
    if (typeof decoded === 'string' || !decoded.sub) throw new HttpError(401, 'Session is invalid.');
    const user = await prisma.user.findUnique({ where: { id: decoded.sub }, include: { roles: true } });
    if (!user||!user.isActive) throw new HttpError(401, 'Session is no longer valid.');
    if (((decoded as jwt.JwtPayload).sv ?? 0) !== user.sessionVersion) throw new HttpError(401, 'Session is no longer valid. Sign in again.');
    req.user = { id: user.id, email: user.email, fullName: user.fullName, roles: user.roles.map(r => r.role) };
    next();
  } catch (error) { next(error instanceof HttpError ? error : new HttpError(401, 'Session is invalid or expired.')); }
}

export function authenticateIfPresent(req: Request, res: Response, next: NextFunction) {
  if (!req.cookies?.[COOKIE_NAME]) return next();
  return authenticate(req, res, error => {
    if (!error) return next();
    res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
    next();
  });
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.roles.includes(Role.ADMIN)) return next(new HttpError(403, 'Administrator access is required.'));
  next();
}
