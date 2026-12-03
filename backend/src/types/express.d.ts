import { JwtPayload } from "../lib/jwt";

declare global {
  namespace Express {
    interface Request {
      usuario?: JwtPayload;
      /** Preenchido por autenticarForum/autenticarOpcional quando o token e de visitante. */
      visitante?: { uuid: string };
    }
  }
}

export {};
