import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/asyncHandler";
import { prisma } from "../../lib/prisma";
import { autenticar, exigirAdmin } from "../../middlewares/auth";

const numero = z.number().int().min(0).max(1_000_000).nullable();
const numerosSchema = z.object({ computadores: numero, pessoas: numero, alunos: numero });

const CAMPOS = { computadores: true, pessoas: true, alunos: true } as const;
const NADA = { computadores: null, pessoas: null, alunos: null };

export const numerosRouter = Router();

numerosRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json((await prisma.numerosDoProjeto.findUnique({ where: { id: 1 }, select: CAMPOS })) ?? NADA);
  }),
);

numerosRouter.put(
  "/",
  autenticar,
  exigirAdmin,
  asyncHandler(async (req, res) => {
    const dados = numerosSchema.parse(req.body);
    res.json(
      await prisma.numerosDoProjeto.upsert({ where: { id: 1 }, create: { id: 1, ...dados }, update: dados, select: CAMPOS }),
    );
  }),
);
