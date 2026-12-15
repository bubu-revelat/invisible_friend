import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import type { Role } from "./db.js";

const COOKIE = "sid";
const WEEK_MS = 30 * 24 * 60 * 60 * 1000;

export type SessionUser = { id: string; role: Role };

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export function signSession(user: SessionUser) {
  return jwt.sign(user, config.jwtSecret, { expiresIn: "30d" });
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    maxAge: WEEK_MS,
    path: "/",
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE, { path: "/" });
}

export function readSession(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, config.jwtSecret) as SessionUser;
    if (payload?.id && (payload.role === "admin" || payload.role === "guest")) {
      req.user = { id: payload.id, role: payload.role };
    }
  } catch {
    clearSessionCookie(res);
  }
  next();
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: "Tenés que entrar de nuevo" });
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ error: "Solo el administrador puede hacer eso" });
  }
  next();
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function loginBlocked(username: string) {
  const row = loginAttempts.get(username);
  if (!row) return false;
  if (row.resetAt < Date.now()) {
    loginAttempts.delete(username);
    return false;
  }
  return row.count >= 8;
}

export function markLoginFailure(username: string) {
  const now = Date.now();
  const row = loginAttempts.get(username);
  if (!row || row.resetAt < now) {
    loginAttempts.set(username, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return;
  }
  row.count += 1;
}

export function clearLoginFailures(username: string) {
  loginAttempts.delete(username);
}
