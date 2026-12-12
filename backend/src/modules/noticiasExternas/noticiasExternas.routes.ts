import { Router, Request } from "express";
import { z } from "zod";
import { AppError } from "../../lib/appError";
import { asyncHandler } from "../../lib/asyncHandler";
import { prisma } from "../../lib/prisma";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import { coletar } from "./coleta";
import { assuntoAceito, conteudoAceito } from "./filtro";

const INTERVALO_MS = 30 * 60 * 1000;
const NA_PAGINA_INICIAL = 12;
let ultimaTentativa = 0;
let emAndamento: Promise<unknown> | null = null;

function iniciarColeta(): Promise<unknown> {
  ultimaTentativa = Date.now();
  if (!emAndamento) {
    emAndamento = coletar()
      .catch((erro) => console.error("Falha ao coletar noticias de fora:", erro))
      .finally(() => {
        emAndamento = null;
      });
  }
  return emAndamento;
}

/**
 * Nao ha tarefa agendada: a coleta e disparada por quem abre a pagina, no maximo
 * a cada 30 minutos. So a primeira vez (tabela vazia) faz o visitante esperar.
 */
async function coletarSeNecessario(): Promise<void> {
  const total = await prisma.noticiaExterna.count();
  if (total === 0) {
    await iniciarColeta();
    return;
  }
  if (Date.now() - ultimaTentativa > INTERVALO_MS) void iniciarColeta();
}

export const noticiasExternasRouter = Router();

noticiasExternasRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    await coletarSeNecessario();
    const guardadas = await prisma.noticiaExterna.findMany({
      where: { oculta: false },
      orderBy: [{ publicadaEm: "desc" }, { id: "desc" }],
      // Sobra para o filtro: o que foi guardado antes de uma regra nova nao aparece.
      take: NA_PAGINA_INICIAL * 5,
      select: { id: true, fonte: true, titulo: true, link: true, publicadaEm: true, imagem: true },
    });
    const itens = guardadas.filter((n) => conteudoAceito(n.titulo) && assuntoAceito(n.link)).slice(0, NA_PAGINA_INICIAL);
    res.set("Cache-Control", "public, max-age=300");
    res.json({ itens });
  }),
);

export const adminNoticiasExternasRouter = Router();
adminNoticiasExternasRouter.use(autenticar, exigirAdmin);

function idDe(req: Request): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) throw new AppError(404, "Noticia nao encontrada.");
  return id;
}

adminNoticiasExternasRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await prisma.noticiaExterna.findMany({ orderBy: [{ publicadaEm: "desc" }, { id: "desc" }], take: 60 }));
  }),
);

const ocultarSchema = z.object({ oculta: z.boolean() });

adminNoticiasExternasRouter.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const { oculta } = ocultarSchema.parse(req.body);
    res.json(await prisma.noticiaExterna.update({ where: { id: idDe(req) }, data: { oculta } }));
  }),
);

adminNoticiasExternasRouter.post(
  "/coletar",
  asyncHandler(async (_req, res) => {
    ultimaTentativa = Date.now();
    res.json(await coletar());
  }),
);
