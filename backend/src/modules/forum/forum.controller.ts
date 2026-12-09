import { Request, Response } from "express";
import { StatusTopico, TipoAutor } from "@prisma/client";
import { AppError } from "../../lib/appError";
import * as svc from "./forum.service";
import type { Quem } from "./autor";
import { bloqueioSchema, buscaDe, categoriaDe, categoriaSchema, editarMensagemSchema, novaMensagemSchema, novoTopicoSchema, paginaDe } from "./forum.schema";

function topicoUuidDe(req: Request): string {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60) throw new AppError(404, "Topico nao encontrado.");
  return uuid;
}

/** Quem escreve: o visitante, se o token for de visitante; senao a conta de aluno/admin (autenticarForum garante um dos dois). */
function quemEscreve(req: Request): Quem {
  return req.visitante ? { visitanteUuid: req.visitante.uuid } : { usuarioUuid: req.usuario!.sub };
}

function identidadeDe(req: Request): svc.Identidade {
  return req.visitante
    ? { tipo: TipoAutor.VISITANTE, id: req.visitante.uuid }
    : { tipo: req.usuario!.eAdmin ? TipoAutor.ADMIN : TipoAutor.ALUNO, id: req.usuario!.sub };
}

function leitorDe(req: Request): svc.Leitor {
  if (req.visitante) return { visitanteId: req.visitante.uuid };
  if (req.usuario) return { usuarioId: req.usuario.sub, eAdmin: req.usuario.eAdmin };
  return null;
}

/**
 * Sem token: qualquer cache pode guardar 60 s. Com token (valido ou nao): so o navegador de quem pediu,
 * sem guardar (a resposta traz `minha`/`textoOriginal`). `Vary` evita misturar as duas em caches.
 */
function cabecalhosDeLeitura(req: Request, res: Response): void {
  res.vary("Authorization");
  res.set("Cache-Control", req.headers.authorization ? "private, no-store" : "public, max-age=60");
}

// Cabecalhos de cache so depois de o servico responder: 404 ou 500 nunca saem como publicos.
export async function listar(req: Request, res: Response) {
  const filtro = { categoria: categoriaDe(req.query.categoria), busca: buscaDe(req.query.busca) };
  const corpo = await svc.listarTopicos(paginaDe(req.query.pagina), leitorDe(req), filtro);
  cabecalhosDeLeitura(req, res);
  res.json(corpo);
}

export async function obter(req: Request, res: Response) {
  const corpo = await svc.obterTopico(topicoUuidDe(req), paginaDe(req.query.pagina), leitorDe(req));
  cabecalhosDeLeitura(req, res);
  res.json(corpo);
}

export async function sitemap(_req: Request, res: Response) {
  const xml = await svc.montarSitemap();
  res.set("Cache-Control", "public, max-age=300");
  res.type("application/xml").send(xml);
}

export async function criarTopico(req: Request, res: Response) {
  // Conta arquivada ou bloqueada leva 403 antes de gastar o limite.
  const autor = await svc.exigirPodeEscrever(quemEscreve(req));
  svc.verificarCriacao(autor);
  const dados = novoTopicoSchema.parse(req.body);
  // Sem await entre verificar e consumir: requisicoes em paralelo nao furam o limite.
  svc.consumirCriacao(autor);
  res.status(201).json({ uuid: await svc.criarTopico(autor, dados.titulo, dados.texto, dados.categoria) });
}

export async function responder(req: Request, res: Response) {
  const autor = await svc.exigirPodeEscrever(quemEscreve(req));
  const topicoUuid = topicoUuidDe(req);
  svc.verificarCriacao(autor);
  const dados = novaMensagemSchema.parse(req.body);
  svc.consumirCriacao(autor);
  res.status(201).json({ uuid: await svc.responder(autor, topicoUuid, dados.texto) });
}

function mensagemUuidDe(req: Request): string {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60) throw new AppError(404, "Mensagem nao encontrada.");
  return uuid;
}

// Editar, apagar e denunciar nao passam pelo limite de criacao.
export async function editarMensagem(req: Request, res: Response) {
  const autor = await svc.exigirPodeEscrever(quemEscreve(req));
  const dados = editarMensagemSchema.parse(req.body);
  await svc.editarMensagem(autor, mensagemUuidDe(req), dados.texto);
  res.status(204).send();
}

export async function apagarMensagem(req: Request, res: Response) {
  // Sem exigirPodeEscrever: conta arquivada ou bloqueada ainda pode apagar o que escreveu.
  await svc.apagarMensagem(identidadeDe(req), mensagemUuidDe(req));
  res.status(204).send();
}

export async function denunciarMensagem(req: Request, res: Response) {
  const autor = await svc.exigirPodeEscrever(quemEscreve(req));
  await svc.denunciarMensagem(autor, mensagemUuidDe(req));
  res.status(204).send();
}

export async function fotoDoAutor(req: Request, res: Response) {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60 || uuid.includes("\u0000")) throw new AppError(404, "Foto nao encontrada.");
  // Sempre a miniatura, seja qual for o `tamanho` pedido.
  const conteudo = await svc.lerFotoDoAutor(uuid, leitorDe(req));
  // Anonimo e visitante so chegam aqui com foto publica; aluno/admin pode estar vendo uma que nao e.
  res.set({ "Content-Type": "image/webp", "Cache-Control": `${req.usuario ? "private" : "public"}, max-age=300` });
  if (req.usuario) res.vary("Authorization");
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

export async function fixarTopico(req: Request, res: Response) {
  await svc.organizarTopico(topicoUuidDe(req), { fixado: true });
  res.status(204).send();
}

export async function desafixarTopico(req: Request, res: Response) {
  await svc.organizarTopico(topicoUuidDe(req), { fixado: false });
  res.status(204).send();
}

export async function moverTopico(req: Request, res: Response) {
  const { categoria } = categoriaSchema.parse(req.body);
  await svc.organizarTopico(topicoUuidDe(req), { categoria });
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
