import express, { Request, Router } from "express";
import { randomUUID } from "crypto";
import { z } from "zod";
import { AppError } from "../../lib/appError";
import { asyncHandler } from "../../lib/asyncHandler";
import { prisma } from "../../lib/prisma";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import { LIMITE_FOTO_DOACAO, processarFotoDeDoacao } from "../doacoes/foto";
import { lerArquivo, removerArquivo, salvarArquivo } from "../planejamento/armazenamento";

const MAXIMO_DE_PARES = 12;
const CHAVE = /^antesdepois-[0-9a-f-]{36}\.webp$/;

const chave = z.string().regex(CHAVE, "Envie a foto novamente.");
const novoSchema = z.object({ legenda: z.string().trim().max(120).default(""), antes: chave, depois: chave });

function idDe(req: Request): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) throw new AppError(404, "Fotos nao encontradas.");
  return id;
}

export const antesDepoisRouter = Router();

antesDepoisRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const itens = await prisma.antesDepois.findMany({ orderBy: { id: "desc" }, select: { id: true, legenda: true } });
    res.json({ itens });
  }),
);

antesDepoisRouter.get(
  "/:id/:lado(antes|depois)",
  asyncHandler(async (req, res) => {
    const par = await prisma.antesDepois.findUnique({ where: { id: idDe(req) } });
    if (!par) throw new AppError(404, "Fotos nao encontradas.");
    const conteudo = await lerArquivo(req.params.lado === "antes" ? par.antesChave : par.depoisChave);
    res.set({ "Content-Type": "image/webp", "Cache-Control": "public, max-age=300" });
    res.end(conteudo);
  }),
);

// A foto e regravada em WebP, sem metadados (como o local onde foi tirada).
antesDepoisRouter.post(
  "/imagens",
  autenticar,
  exigirAdmin,
  express.raw({ type: "application/octet-stream", limit: LIMITE_FOTO_DOACAO }),
  asyncHandler(async (req, res) => {
    const conteudo = await processarFotoDeDoacao(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    const nova = `antesdepois-${randomUUID()}.webp`;
    await salvarArquivo(nova, conteudo);
    res.status(201).json({ chave: nova });
  }),
);

antesDepoisRouter.post(
  "/",
  autenticar,
  exigirAdmin,
  asyncHandler(async (req, res) => {
    const { legenda, antes, depois } = novoSchema.parse(req.body);
    if (antes === depois) throw new AppError(400, "Envie duas fotos diferentes.");
    if ((await prisma.antesDepois.count()) >= MAXIMO_DE_PARES) {
      throw new AppError(409, `No maximo ${MAXIMO_DE_PARES} pares. Remova um antes de adicionar outro.`);
    }
    await Promise.all([lerArquivo(antes), lerArquivo(depois)]);
    const par = await prisma.antesDepois.create({ data: { legenda, antesChave: antes, depoisChave: depois } });
    res.status(201).json({ id: par.id, legenda: par.legenda });
  }),
);

antesDepoisRouter.delete(
  "/:id",
  autenticar,
  exigirAdmin,
  asyncHandler(async (req, res) => {
    const par = await prisma.antesDepois.findUnique({ where: { id: idDe(req) } });
    if (!par) throw new AppError(404, "Fotos nao encontradas.");
    await prisma.antesDepois.delete({ where: { id: par.id } });
    await Promise.all([removerArquivo(par.antesChave), removerArquivo(par.depoisChave)]);
    res.status(204).end();
  }),
);
