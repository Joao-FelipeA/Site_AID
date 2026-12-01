import { NextFunction, Request, Response } from "express";
import { verificarToken } from "../lib/jwt";
import { AppError } from "../lib/appError";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";

/** Unicas rotas liberadas pra quem ainda esta com a senha padrao/temporaria. */
const ROTAS_SEM_TROCA_DE_SENHA = new Set(["GET /usuarios/me", "PUT /usuarios/me/senha"]);

/**
 * Exige um JWT valido no header Authorization: Bearer <token>. A conta e
 * relida do banco a cada requisicao: remover ou rebaixar alguem vale na
 * hora, sem esperar o token expirar.
 */
export const autenticar = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError(401, "Token de autenticacao ausente.");
  }

  let sub: string;
  try {
    sub = verificarToken(header.slice("Bearer ".length)).sub;
  } catch {
    throw new AppError(401, "Token de autenticacao invalido ou expirado.");
  }

  const usuario = await prisma.usuario.findUnique({
    where: { uuid: sub },
    select: { eAdmin: true, senhaAlterada: true },
  });
  if (!usuario) {
    throw new AppError(401, "Token de autenticacao invalido ou expirado.");
  }
  if (!usuario.senhaAlterada && !ROTAS_SEM_TROCA_DE_SENHA.has(`${req.method} ${req.baseUrl}${req.path}`)) {
    throw new AppError(403, "Troque a senha padrao antes de continuar.");
  }

  req.usuario = { sub, eAdmin: usuario.eAdmin };
  next();
});

/** Exige que o usuario autenticado seja administrador. Use depois de `autenticar`. */
export function exigirAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.usuario?.eAdmin) {
    throw new AppError(403, "Acao restrita a administradores.");
  }
  next();
}
