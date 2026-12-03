import jwt from "jsonwebtoken";
import { env } from "../config/env";

export interface JwtPayload {
  sub: string;
  eAdmin: boolean;
  /** "visitante" = conta de visitante do forum (sub e o uuid em `visitante`). Ausente = aluno/admin. */
  tipo?: "visitante";
}

/** `expiresIn` sobrescreve a validade padrao (JWT_EXPIRES_IN); o visitante usa 8h fixas. */
export function assinarToken(payload: JwtPayload, expiresIn?: string | number): string {
  const options: jwt.SignOptions = { expiresIn: (expiresIn ?? env.jwtExpiresIn) as jwt.SignOptions["expiresIn"] };
  return jwt.sign(payload, env.jwtSecret, options);
}

export function verificarToken(token: string): JwtPayload {
  return jwt.verify(token, env.jwtSecret) as JwtPayload;
}
