import { z } from "zod";
import { HorarioRobotica } from "@prisma/client";
import { diaUtilRegularEnum } from "../usuarios/usuarios.schema";

/** Correcao manual de um candidato; null limpa o campo. */
export const atualizarCandidatoSchema = z
  .object({
    presente: z.boolean(),
    diaPedido1: diaUtilRegularEnum.nullable(),
    diaPedido2: diaUtilRegularEnum.nullable(),
    robotica: z.boolean(),
    diaAula: diaUtilRegularEnum.nullable(),
    /** Robotica so as 15h. */
    horarioRobotica: z.literal(HorarioRobotica.H15).nullable(),
  })
  .partial()
  .strict()
  .refine((d) => Object.keys(d).length > 0, "Informe o que mudar.");
export type AtualizarCandidatoInput = z.infer<typeof atualizarCandidatoSchema>;
