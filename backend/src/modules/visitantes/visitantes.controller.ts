import { Request, Response } from "express";
import { AppError } from "../../lib/appError";
import { atualizarVisitanteSchema, loginGoogleSchema } from "./visitantes.schema";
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

export async function apagar(req: Request, res: Response) {
  await svc.apagarConta(uuidDoVisitante(req));
  res.status(204).end();
}
