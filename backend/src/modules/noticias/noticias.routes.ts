import express, { Request, Response, Router } from "express";
import { randomUUID } from "crypto";
import { AppError } from "../../lib/appError";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import { salvarArquivo } from "../planejamento/armazenamento";
import { tipoDaImagem } from "./imagem";
import { edicaoNoticiaSchema, novaNoticiaSchema } from "./noticias.schema";
import * as noticias from "./noticias.service";

const MAIOR_INTEIRO = 2_147_483_647;
const LIMITE_IMAGEM = 5 * 1024 * 1024;

/** Quanto o navegador pode reaproveitar a imagem publica: ao despublicar ou trocar, vale depois disso. */
const CACHE_IMAGEM_PUBLICA = "public, max-age=300";

function enviarImagem(
  res: Response,
  { conteudo, tipo }: { conteudo: Buffer; tipo: string },
  cache = "no-store",
): void {
  res.set({ "Content-Type": tipo, "Cache-Control": cache });
  res.end(conteudo);
}

function inteiroValido(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= MAIOR_INTEIRO;
}

function idDe(req: Request): number {
  const id = Number(req.params.id);
  if (!inteiroValido(id)) throw new AppError(404, "Noticia nao encontrada.");
  return id;
}

/** Pagina ausente ou invalida vira 1. */
function paginaDe(req: Request): number {
  const { pagina } = req.query;
  const n = typeof pagina === "string" ? Number(pagina) : 1;
  return inteiroValido(n) ? n : 1;
}

// ---------- leitura publica ----------
export const noticiasRouter = Router();

noticiasRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await noticias.listarPublicadas(paginaDe(req)));
  }),
);

noticiasRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await noticias.obterPublicada(idDe(req)));
  }),
);

noticiasRouter.get(
  "/:id/imagem",
  asyncHandler(async (req, res) => {
    enviarImagem(res, await noticias.imagemPublicada(idDe(req)), CACHE_IMAGEM_PUBLICA);
  }),
);

// ---------- administracao ----------
export const adminNoticiasRouter = Router();
adminNoticiasRouter.use(autenticar, exigirAdmin);

adminNoticiasRouter.post(
  "/imagens",
  express.raw({ type: "application/octet-stream", limit: LIMITE_IMAGEM }),
  asyncHandler(async (req, res) => {
    const extensao = Buffer.isBuffer(req.body) ? tipoDaImagem(req.body) : null;
    if (!extensao) throw new AppError(400, "Envie uma imagem PNG, JPG ou WebP.");
    const chave = `noticia-${randomUUID()}.${extensao}`;
    await salvarArquivo(chave, req.body);
    res.status(201).json({ chave });
  }),
);

adminNoticiasRouter.get(
  "/:id/imagem",
  asyncHandler(async (req, res) => {
    enviarImagem(res, await noticias.imagemDaNoticia(idDe(req)));
  }),
);

adminNoticiasRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await noticias.listarTodas());
  }),
);

adminNoticiasRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    res.status(201).json(await noticias.criarNoticia(novaNoticiaSchema.parse(req.body)));
  }),
);

adminNoticiasRouter.put(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await noticias.atualizarNoticia(idDe(req), edicaoNoticiaSchema.parse(req.body)));
  }),
);

adminNoticiasRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await noticias.removerNoticia(idDe(req)));
  }),
);
