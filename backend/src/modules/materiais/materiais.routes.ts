import { NextFunction, Request, Response, Router } from "express";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar } from "../../middlewares/auth";
import { enviarMaterial, tipoVisualizavel } from "../planejamento/armazenamento";

/** Biblioteca do aluno. As rotas de /planejamento continuam so de administrador. */
export const materiaisRouter = Router();

const exigirAtivo = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!req.usuario!.eAdmin) {
    const conta = await prisma.usuario.findUnique({ where: { uuid: req.usuario!.sub }, select: { arquivado: true } });
    if (!conta || conta.arquivado) throw new AppError(403, "Materiais disponiveis apenas para alunos ativos.");
  }
  next();
});

materiaisRouter.use(autenticar, exigirAtivo);

/** O que o aluno pode ver: liberado e com arquivo. */
const LIBERADO = { visivelAluno: true, arquivoChave: { not: null } };

const moduloDe = { select: { id: true, nome: true, ordem: true } };

materiaisRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const materiais = await prisma.planMaterial.findMany({
      where: LIBERADO,
      orderBy: [{ nome: "asc" }, { id: "asc" }],
      select: {
        id: true, nome: true, descricao: true, tipo: true, arquivoNome: true, arquivoChave: true, tamanho: true,
        modulo: moduloDe,
        aula: { select: { modulo: moduloDe } },
      },
    });

    type Item = Omit<(typeof materiais)[number], "modulo" | "aula" | "arquivoChave"> & { visualizavel: boolean };
    const grupos = new Map<number | null, { id: number | null; nome: string; ordem: number; materiais: Item[] }>();
    for (const { modulo: proprio, aula, arquivoChave, ...material } of materiais) {
      const modulo = proprio ?? aula?.modulo;
      const id = modulo?.id ?? null;
      const grupo = grupos.get(id) ?? { id, nome: modulo?.nome ?? "Gerais", ordem: modulo?.ordem ?? Infinity, materiais: [] };
      grupo.materiais.push({ ...material, visualizavel: Boolean(tipoVisualizavel(arquivoChave!)) });
      grupos.set(id, grupo);
    }

    const ordenados = [...grupos.values()].sort((a, b) =>
      a.id === null ? 1 : b.id === null ? -1 : a.ordem - b.ordem || a.id - b.id,
    );
    res.json({ grupos: ordenados.map(({ ordem: _ordem, ...grupo }) => grupo) });
  }),
);

materiaisRouter.get(
  "/:id/arquivo",
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const material =
      Number.isInteger(id) && id > 0 && id <= 2_147_483_647
        ? await prisma.planMaterial.findFirst({ where: { id, ...LIBERADO } })
        : null;
    // Escondido e inexistente respondem igual.
    if (!material) throw new AppError(404, "Material nao encontrado.");
    await enviarMaterial(res, material, req.query.baixar !== undefined);
  }),
);
