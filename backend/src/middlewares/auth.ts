import { NextFunction, Request, Response } from "express";
import { JwtPayload, verificarToken } from "../lib/jwt";
import { AppError } from "../lib/appError";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";

/** Unicas rotas liberadas pra quem ainda esta com a senha padrao/temporaria. */
const ROTAS_SEM_TROCA_DE_SENHA = new Set(["GET /usuarios/me", "PUT /usuarios/me/senha"]);

const MSG_TOKEN_INVALIDO = "Token de autenticacao invalido ou expirado.";

function lerToken(req: Request): JwtPayload {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError(401, "Token de autenticacao ausente.");
  }
  try {
    return verificarToken(header.slice("Bearer ".length));
  } catch {
    throw new AppError(401, MSG_TOKEN_INVALIDO);
  }
}

/**
 * Confere uma conta de aluno/admin: relida do banco a cada requisicao (remover ou
 * rebaixar vale na hora) e com a trava de troca de senha. Define req.usuario.
 */
async function autenticarAlunoOuAdmin(req: Request, sub: string): Promise<void> {
  const usuario = await prisma.usuario.findUnique({
    where: { uuid: sub },
    select: { eAdmin: true, senhaAlterada: true },
  });
  if (!usuario) {
    throw new AppError(401, MSG_TOKEN_INVALIDO);
  }
  if (!usuario.senhaAlterada && !ROTAS_SEM_TROCA_DE_SENHA.has(`${req.method} ${req.baseUrl}${req.path}`)) {
    throw new AppError(403, "Troque a senha padrao antes de continuar.");
  }
  req.usuario = { sub, eAdmin: usuario.eAdmin };
}

/**
 * Confere uma conta de visitante no banco. Apagada = token morto, inclusive a que so guarda o bloqueio
 * (e-mail vazio). Define req.visitante.
 */
async function autenticarVisitante(req: Request, sub: string): Promise<void> {
  const visitante = await prisma.visitante.findUnique({ where: { uuid: sub }, select: { uuid: true, email: true } });
  if (!visitante?.email) {
    throw new AppError(401, MSG_TOKEN_INVALIDO);
  }
  req.visitante = { uuid: visitante.uuid };
}

/**
 * Exige um JWT valido no header Authorization: Bearer <token>, de ALUNO ou ADMIN.
 * Token de visitante e recusado (401) aqui: visitante so passa em `autenticarForum`.
 * A conta e relida do banco a cada requisicao.
 */
export const autenticar = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const payload = lerToken(req);
  if (payload.tipo !== undefined) {
    // Qualquer tipo diferente de aluno/admin (hoje so "visitante") fica de fora das rotas de aluno e admin.
    throw new AppError(401, MSG_TOKEN_INVALIDO);
  }
  await autenticarAlunoOuAdmin(req, payload.sub);
  next();
});

/**
 * Para as rotas do forum e /visitante/*: aceita aluno/admin (mesmas regras de
 * `autenticar`, inclusive a trava de senha padrao) OU visitante. Define
 * req.usuario ou req.visitante.
 */
export const autenticarForum = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const payload = lerToken(req);
  if (payload.tipo === "visitante") {
    await autenticarVisitante(req, payload.sub);
  } else if (payload.tipo === undefined) {
    await autenticarAlunoOuAdmin(req, payload.sub);
  } else {
    throw new AppError(401, MSG_TOKEN_INVALIDO);
  }
  next();
});

/**
 * Leitura publica: sem token, ou com QUALQUER token invalido (expirado, conta
 * apagada, senha padrao pendente...), a requisicao segue como anonima, sem erro.
 * Token valido define req.usuario ou req.visitante como em `autenticarForum`.
 * Falhas que nao sao de autenticacao (ex.: banco fora do ar) continuam sendo erro.
 */
export const autenticarOpcional = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const payload = lerToken(req);
    if (payload.tipo === "visitante") {
      await autenticarVisitante(req, payload.sub);
    } else if (payload.tipo === undefined) {
      await autenticarAlunoOuAdmin(req, payload.sub);
    }
  } catch (erro) {
    if (!(erro instanceof AppError)) throw erro;
    req.usuario = undefined;
    req.visitante = undefined;
  }
  next();
});

/** Exige que o usuario autenticado seja administrador. Use depois de `autenticar`. */
export function exigirAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.usuario?.eAdmin) {
    throw new AppError(403, "Acao restrita a administradores.");
  }
  next();
}
