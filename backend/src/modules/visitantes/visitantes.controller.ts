import { Request, Response } from "express";
import { AppError } from "../../lib/appError";
import { atualizarVisitanteSchema, fotoVisitanteSchema, loginGoogleSchema } from "./visitantes.schema";
import * as svc from "./visitantes.service";

export async function loginGoogle(req: Request, res: Response) {
  svc.exigirLoginGoogleConfigurado();
  const ip = req.ip ?? "desconhecido";
  svc.verificarLogin(ip);
  const { credential, aceitoRegras } = loginGoogleSchema.parse(req.body);
  // Sem await entre verificar e consumir: requisicoes em paralelo nao furam o limite.
  svc.consumirLogin(ip);
  res.set("Cache-Control", "no-store");
  res.json(await svc.entrarComGoogle(credential, aceitoRegras, ip));
}

/** So visitante: o token de aluno/admin passa em autenticarForum mas nao tem conta aqui. */
function uuidDoVisitante(req: Request): string {
  if (!req.visitante) throw new AppError(401, "Token de autenticacao invalido ou expirado.");
  return req.visitante.uuid;
}

export async function obter(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  res.json(await svc.obterConta(uuidDoVisitante(req)));
}

export async function atualizar(req: Request, res: Response) {
  const { nome } = atualizarVisitanteSchema.parse(req.body);
  res.set("Cache-Control", "no-store");
  res.json(await svc.renomear(uuidDoVisitante(req), nome));
}

export async function definirFoto(req: Request, res: Response) {
  const { mostrar } = fotoVisitanteSchema.parse(req.body);
  res.set("Cache-Control", "no-store");
  res.json(await svc.definirFotoPublica(uuidDoVisitante(req), mostrar));
}

export async function apagar(req: Request, res: Response) {
  // Conta ja apagada no meio (outra aba, admin): nada a fazer, o resultado e o mesmo.
  await svc.apagarConta(uuidDoVisitante(req));
  res.status(204).end();
}

// ---------------------------------------------------------------------------
// Admin (rotas montadas em /forum/admin, depois de autenticar + exigirAdmin)
// ---------------------------------------------------------------------------
function uuidDe(req: Request): string {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60) throw new AppError(404, "Visitante nao encontrado.");
  return uuid;
}

export async function listarAdmin(_req: Request, res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.json(await svc.listarParaAdmin());
}

export async function bloquearAdmin(req: Request, res: Response) {
  await svc.definirBloqueio(uuidDe(req), true);
  res.status(204).end();
}

export async function desbloquearAdmin(req: Request, res: Response) {
  await svc.definirBloqueio(uuidDe(req), false);
  res.status(204).end();
}

export async function apagarAdmin(req: Request, res: Response) {
  await svc.apagarContaComoAdmin(uuidDe(req));
  res.status(204).end();
}
