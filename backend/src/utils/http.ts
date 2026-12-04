import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const asyncRoute = (handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler => (req, res, next) => {
  void handler(req, res).catch(next);
};

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  void _next;
  if (error instanceof SyntaxError && 'status' in error && error.status === 400) return res.status(400).json({ error: 'Request body contains invalid JSON.' });
  if (error instanceof ZodError) return res.status(400).json({ error: 'Request validation failed.', details: error.issues.map(i => ({ path: i.path.join('.'), message: i.message })) });
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') return res.status(409).json({ error: 'A record with that unique value already exists.' });
  if (typeof error === 'object' && error && 'code' in error && error.code === 'P2025') return res.status(404).json({ error: 'The requested record was not found.' });
  console.error(error);
  return res.status(500).json({ error: 'An unexpected server error occurred.' });
}
