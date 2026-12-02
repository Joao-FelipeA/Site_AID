import type { DiaSemana, HorarioRobotica } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";

export type NivelFaltas = "ok" | "atencao" | "limite" | "excedido";

export interface ResumoFaltas {
  /** Faltas em aulas normais. */
  aulas: number;
  /** Faltas em aulas de robotica (contagem separada, mesmo limite). */
  robotica: number;
  limite: number;
  nivel: NivelFaltas;
  nivelRobotica: NivelFaltas;
}

/** ok: longe do limite; atencao: falta uma para o limite; limite: chegou nele; excedido: passou. */
export function nivelDeFaltas(faltas: number, limite = env.limiteFaltas): NivelFaltas {
  if (faltas > limite) return "excedido";
  if (faltas === limite) return "limite";
  if (faltas === limite - 1) return "atencao";
  return "ok";
}

export interface AlunoParaFaltas {
  uuid: string;
  diaAula: DiaSemana | null;
  horarioRobotica: HorarioRobotica | null;
  dtaCriacao: Date;
  /** Marco que reinicia a contagem (reativacao, troca de dia, zerar frequencia, encerrar turma). */
  faltasDesde?: Date | null;
}

const inicioDoDia = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** A aula e do dia (ou horario) do aluno e aconteceu a partir de `faltasDesde` (ou do dia em que a conta dele existe). */
export function aulaContaParaAluno(
  aula: { dataAula: Date } & ({ diaAula: DiaSemana } | { horario: HorarioRobotica }),
  aluno: Pick<AlunoParaFaltas, "diaAula" | "horarioRobotica" | "dtaCriacao" | "faltasDesde">,
): boolean {
  if (aula.dataAula.getTime() < inicioDoDia(aluno.faltasDesde ?? aluno.dtaCriacao)) return false;
  return "diaAula" in aula ? aula.diaAula === aluno.diaAula : aula.horario === aluno.horarioRobotica;
}

/**
 * Falta = aula FINALIZADA do dia (ou horario de robotica) do aluno, a partir do
 * dia em que a conta dele existe, sem registro de presenca. Aulas abertas, de
 * outros dias e anteriores a entrada do aluno nao contam. Uma consulta por
 * tabela para todos os alunos, nao uma por aluno.
 */
export async function calcularFaltas(alunos: AlunoParaFaltas[]): Promise<Map<string, ResumoFaltas>> {
  const [aulas, aulasRobotica] = await Promise.all([
    prisma.aula.findMany({ where: { finalizada: true }, select: { uuid: true, dataAula: true, diaAula: true } }),
    prisma.aulaRobotica.findMany({ where: { finalizada: true }, select: { uuid: true, dataAula: true, horario: true } }),
  ]);
  const [presencas, presencasRobotica] = await Promise.all([
    prisma.presenca.findMany({ where: { aulaUuid: { in: aulas.map((a) => a.uuid) } }, select: { aulaUuid: true, usuarioUuid: true } }),
    prisma.presencaRobotica.findMany({
      where: { aulaRoboticaUuid: { in: aulasRobotica.map((a) => a.uuid) } },
      select: { aulaRoboticaUuid: true, usuarioUuid: true },
    }),
  ]);
  const presente = new Set(presencas.map((p) => `${p.aulaUuid}:${p.usuarioUuid}`));
  const presenteRobotica = new Set(presencasRobotica.map((p) => `${p.aulaRoboticaUuid}:${p.usuarioUuid}`));

  const resumo = new Map<string, ResumoFaltas>();
  for (const aluno of alunos) {
    const faltasAulas = aluno.diaAula
      ? aulas.filter((a) => aulaContaParaAluno(a, aluno) && !presente.has(`${a.uuid}:${aluno.uuid}`)).length
      : 0;
    const faltasRobotica = aluno.horarioRobotica
      ? aulasRobotica.filter((a) => aulaContaParaAluno(a, aluno) && !presenteRobotica.has(`${a.uuid}:${aluno.uuid}`)).length
      : 0;
    resumo.set(aluno.uuid, {
      aulas: faltasAulas,
      robotica: faltasRobotica,
      limite: env.limiteFaltas,
      nivel: nivelDeFaltas(faltasAulas),
      nivelRobotica: nivelDeFaltas(faltasRobotica),
    });
  }
  return resumo;
}
