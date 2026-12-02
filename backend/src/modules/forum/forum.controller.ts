import { Request, Response } from "express";
import { StatusTopico } from "@prisma/client";
import { AppError } from "../../lib/appError";
import * as svc from "./forum.service";
import { bloqueioSchema, editarMensagemSchema, novaMensagemSchema, novoTopicoSchema, paginaDe } from "./forum.schema";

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

function mensagemUuidDe(req: Request): string {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60) throw new AppError(404, "Mensagem nao encontrada.");
  return uuid;
}

// Editar, apagar e denunciar nao passam pelo limite de criacao.
export async function editarMensagem(req: Request, res: Response) {
  const autor = await svc.exigirPodeEscrever(req.usuario!.sub);
  const dados = editarMensagemSchema.parse(req.body);
  await svc.editarMensagem(autor, mensagemUuidDe(req), dados.texto);
  res.status(204).send();
}

export async function apagarMensagem(req: Request, res: Response) {
  // Sem exigirPodeEscrever: conta arquivada ou bloqueada ainda pode apagar o que escreveu.
  await svc.apagarMensagem(req.usuario!.sub, mensagemUuidDe(req));
  res.status(204).send();
}

export async function denunciarMensagem(req: Request, res: Response) {
  const autor = await svc.exigirPodeEscrever(req.usuario!.sub);
  await svc.denunciarMensagem(autor, mensagemUuidDe(req));
  res.status(204).send();
}

export async function fotoDoAutor(req: Request, res: Response) {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60) throw new AppError(404, "Foto nao encontrada.");
  // Sempre a miniatura, seja qual for o `tamanho` pedido.
  const conteudo = await svc.lerFotoDoAutor(uuid);
  res.set({ "Content-Type": "image/webp", "Cache-Control": "private, max-age=300" });
  res.vary("Authorization");
  res.end(conteudo);
}

// ---------------------------------------------------------------------------
// Admin (rotas protegidas por autenticar + exigirAdmin no roteador)
// ---------------------------------------------------------------------------
export async function listarDenuncias(_req: Request, res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.json(await svc.listarDenuncias());
}

export async function ocultarMensagem(req: Request, res: Response) {
  await svc.ocultarMensagem(mensagemUuidDe(req));
  res.status(204).send();
}

export async function restaurarMensagem(req: Request, res: Response) {
  await svc.restaurarMensagem(mensagemUuidDe(req));
  res.status(204).send();
}

export async function fecharTopico(req: Request, res: Response) {
  await svc.definirStatusTopico(topicoUuidDe(req), StatusTopico.FECHADO);
  res.status(204).send();
}

export async function abrirTopico(req: Request, res: Response) {
  await svc.definirStatusTopico(topicoUuidDe(req), StatusTopico.ABERTO);
  res.status(204).send();
}

export async function excluirTopico(req: Request, res: Response) {
  await svc.excluirTopico(topicoUuidDe(req));
  res.status(204).send();
}

export async function listarBloqueios(_req: Request, res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.json(await svc.listarBloqueios());
}

export async function bloquear(req: Request, res: Response) {
  const { rgm } = bloqueioSchema.parse(req.body);
  res.json(await svc.bloquearRgm(rgm, req.usuario!.sub));
}

export async function bloquearAutor(req: Request, res: Response) {
  await svc.bloquearAutorDaMensagem(mensagemUuidDe(req), req.usuario!.sub);
  res.status(204).send();
}

export async function removerMensagem(req: Request, res: Response) {
  await svc.removerMensagemComoAdmin(mensagemUuidDe(req));
  res.status(204).send();
}

export async function desbloquear(req: Request, res: Response) {
  await svc.desbloquearRgm(String(req.params.rgm).trim());
  res.status(204).send();
}
