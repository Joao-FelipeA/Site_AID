import { Request, Router } from "express";
import { AppError } from "../../lib/appError";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import { edicaoNoticiaSchema, novaNoticiaSchema } from "./noticias.schema";
import * as noticias from "./noticias.service";

const MAIOR_INTEIRO = 2_147_483_647;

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

// ---------- administracao ----------
export const adminNoticiasRouter = Router();
adminNoticiasRouter.use(autenticar, exigirAdmin);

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
