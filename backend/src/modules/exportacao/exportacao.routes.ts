import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import { dataValida } from "../planejamento/calendario";
import { gerarPlanilhaSemestre } from "./exportacao.service";

export const exportacaoRouter = Router();
exportacaoRouter.use(autenticar, exigirAdmin);

const data = z.string().refine(dataValida, "Data invalida (use AAAA-MM-DD).");
const consultaSchema = z
  .object({ de: data.optional(), ate: data.optional() })
  .refine((q) => !q.de || !q.ate || q.de <= q.ate, { message: "A data inicial nao pode ser depois da final." });

const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

exportacaoRouter.get(
  "/semestre.xlsx",
  asyncHandler(async (req, res) => {
    const periodo = consultaSchema.parse({
      de: typeof req.query.de === "string" ? req.query.de : undefined,
      ate: typeof req.query.ate === "string" ? req.query.ate : undefined,
    });
    const livro = await gerarPlanilhaSemestre(periodo);
    const arquivo = Buffer.from(await livro.xlsx.writeBuffer());
    const hoje = new Date().toISOString().slice(0, 10);
    res.set({
      "Content-Type": TIPO_XLSX,
      "Content-Disposition": `attachment; filename="aid-semestre-${hoje}.xlsx"`,
      "Cache-Control": "no-store",
    });
    res.end(arquivo);
  }),
);
