import { Request, Response } from "express";
import { AppError } from "../../lib/appError";
import { ARQUIVO_INVALIDO } from "./excel";
import { atualizarCandidatoSchema } from "./turma.schema";
import * as svc from "./turma.service";

/** Corpo cru do upload; outro Content-Type chega sem Buffer. */
function arquivoDe(req: Request): Buffer {
  if (!Buffer.isBuffer(req.body)) throw new AppError(400, ARQUIVO_INVALIDO);
  return req.body;
}

export async function obter(_req: Request, res: Response) {
  res.json(await svc.obterSelecao());
}

export async function enviarCandidatos(req: Request, res: Response) {
  res.json(await svc.criarSelecao(arquivoDe(req)));
}

export async function enviarReuniao(req: Request, res: Response) {
  res.json(await svc.registrarReuniao(arquivoDe(req)));
}

export async function atualizarCandidato(req: Request, res: Response) {
  const dados = atualizarCandidatoSchema.parse(req.body);
  res.json(await svc.atualizarCandidato(String(req.params.uuid), dados));
}

export async function distribuir(_req: Request, res: Response) {
  res.json(await svc.distribuirSelecao());
}

export async function confirmar(_req: Request, res: Response) {
  res.json(await svc.confirmarSelecao());
}

export async function descartar(_req: Request, res: Response) {
  await svc.descartarSelecao();
  res.status(204).end();
}
