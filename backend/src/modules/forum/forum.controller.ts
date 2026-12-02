import { Request, Response } from "express";
import { AppError } from "../../lib/appError";
import * as svc from "./forum.service";
import { novaMensagemSchema, novoTopicoSchema, paginaDe } from "./forum.schema";

function topicoUuidDe(req: Request): string {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60) throw new AppError(404, "Topico nao encontrado.");
  return uuid;
}

export async function listar(req: Request, res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.json(await svc.listarTopicos(paginaDe(req.query.pagina)));
}

export async function obter(req: Request, res: Response) {
  res.set("Cache-Control", "private, no-store");
  const { sub, eAdmin } = req.usuario!;
  res.json(await svc.obterTopico(topicoUuidDe(req), paginaDe(req.query.pagina), { id: sub, eAdmin }));
}

export async function criarTopico(req: Request, res: Response) {
  // Conta arquivada ou bloqueada leva 403 antes de gastar o limite.
  const autor = await svc.exigirPodeEscrever(req.usuario!.sub);
  svc.verificarCriacao(autor.id);
  const dados = novoTopicoSchema.parse(req.body);
  // Sem await entre verificar e consumir: requisicoes em paralelo nao furam o limite.
  svc.consumirCriacao(autor.id);
  res.status(201).json({ uuid: await svc.criarTopico(autor, dados.titulo, dados.texto) });
}

export async function responder(req: Request, res: Response) {
  const autor = await svc.exigirPodeEscrever(req.usuario!.sub);
  const topicoUuid = topicoUuidDe(req);
  svc.verificarCriacao(autor.id);
  const dados = novaMensagemSchema.parse(req.body);
  svc.consumirCriacao(autor.id);
  res.status(201).json({ uuid: await svc.responder(autor, topicoUuid, dados.texto) });
}
