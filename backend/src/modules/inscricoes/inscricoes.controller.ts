import { Request, Response } from "express";
import * as svc from "./inscricoes.service";
import {
  aprovarInscricoesSchema,
  configInscricaoSchema,
  listarInscricoesSchema,
  novaInscricaoSchema,
  recusarInscricoesSchema,
} from "./inscricoes.schema";

export async function status(_req: Request, res: Response) {
  res.json({ aberta: await svc.inscricoesAbertas() });
}

export async function criar(req: Request, res: Response) {
  const ip = req.ip ?? "desconhecido";
  svc.verificarEnvio(ip);
  const dados = novaInscricaoSchema.parse(req.body);
  // Sem await entre verificar e consumir: requisicoes em paralelo nao furam o limite.
  svc.consumirEnvio(ip);
  await svc.receberInscricao(dados);
  res.status(201).json({ recebida: true });
}

export async function listar(req: Request, res: Response) {
  const { status } = listarInscricoesSchema.parse(req.query);
  res.set("Cache-Control", "no-store");
  res.json(await svc.listar(status));
}

export async function obterConfig(_req: Request, res: Response) {
  res.json({ aberta: await svc.inscricoesAbertas() });
}

export async function atualizarConfig(req: Request, res: Response) {
  const { aberta } = configInscricaoSchema.parse(req.body);
  res.json({ aberta: await svc.definirAbertas(aberta) });
}

export async function recusar(req: Request, res: Response) {
  const { uuids } = recusarInscricoesSchema.parse(req.body);
  res.json({ recusadas: await svc.recusar(uuids) });
}

export async function aprovar(req: Request, res: Response) {
  const { uuids } = aprovarInscricoesSchema.parse(req.body);
  // A resposta carrega senhas temporarias: nada de cache.
  res.set("Cache-Control", "no-store");
  res.json(await svc.aprovar(uuids));
}

export async function excluir(req: Request, res: Response) {
  await svc.excluir(String(req.params.uuid));
  res.status(204).end();
}
