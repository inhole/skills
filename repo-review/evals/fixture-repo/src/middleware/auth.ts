import type { Request, Response, NextFunction } from 'express';
import { verifySession } from '../services/session';

export async function requireLogin(req: Request, res: Response, next: NextFunction) {
  const user = await verifySession(req.cookies?.sid);
  if (!user) return res.status(401).json({ error: 'login required' });
  (req as any).user = user;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = (req as any).user;
  if (!user || user.role !== 'ADMIN') return res.status(403).json({ error: 'forbidden' });
  next();
}
