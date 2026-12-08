import { DiaSemana, HorarioRobotica, Prisma, TurmaCandidato } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { env } from "../../config/env";
import { ORDEM_DIAS_SEMANA } from "../../utils/diasSemana";
import { transacao, Tx } from "../planejamento/semestres.service";
import { lerPlanilha, LinhaPlanilha } from "./excel";
import type { AtualizarCandidatoInput } from "./turma.schema";

// Serializa quem mexe na selecao aberta (dois admins ao mesmo tempo).
const TRAVA_TURMA = 7_301_003;

function comTrava<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return transacao(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRAVA_TURMA})`;
    return fn(tx);
  });
}

type Conta = "ativa" | "arquivada" | "admin" | null;

async function contasPorRgm(client: Tx, rgms: string[]): Promise<Map<string, Conta>> {
  const usuarios = await client.usuario.findMany({
    where: { rgm: { in: rgms } },
    select: { rgm: true, arquivado: true, eAdmin: true },
  });
  return new Map(usuarios.map((u) => [u.rgm, u.eAdmin ? "admin" : u.arquivado ? "arquivada" : "ativa"]));
}

function paraResposta(c: TurmaCandidato, conta: Conta) {
  const { selecaoId: _selecaoId, ...campos } = c;
  return { ...campos, conta };
}

/**
 * Vagas de cada dia e da robotica das 15h: alunos ativos mais os presentes da
 * selecao. O aluno ativo que esta presente na selecao conta pelo que foi marcado
 * nela, nao pelo dia antigo. Conta de administrador nao recebe dias pela selecao.
 */
async function calcularVagas(client: Tx, candidatos: TurmaCandidato[], contas: Map<string, Conta>) {
  const presentes = candidatos.filter((c) => c.presente && contas.get(c.rgm) !== "admin");
  const ativos = await client.usuario.findMany({
    where: { arquivado: false, rgm: { notIn: presentes.map((c) => c.rgm) } },
    select: { diaAula: true, horarioRobotica: true },
  });
  const ocupantes = [...ativos, ...presentes];
  const noDia = (dia: DiaSemana) => ({
    usadas: ocupantes.filter((o) => o.diaAula === dia).length,
    limite: env.capacidadeMaximaPorDia,
  });
  return {
    dias: Object.fromEntries(ORDEM_DIAS_SEMANA.map((d) => [d, noDia(d)])),
    robotica: {
      usadas: ocupantes.filter((o) => o.horarioRobotica === HorarioRobotica.H15).length,
      limite: env.capacidadeMaximaRobotica,
    },
  };
}

export async function obterSelecao() {
  const selecao = await prisma.turmaSelecao.findFirst({
    include: { candidatos: { orderBy: { ordem: "asc" } } },
  });
  const candidatos = selecao?.candidatos ?? [];
  const contas = await contasPorRgm(prisma, candidatos.map((c) => c.rgm));
  return {
    selecao: selecao && { id: selecao.id, criadaEm: selecao.criadaEm, reuniaoEnviada: selecao.reuniaoEnviada },
    candidatos: candidatos.map((c) => paraResposta(c, contas.get(c.rgm) ?? null)),
    vagas: await calcularVagas(prisma, candidatos, contas),
  };
}

function dadosDaLinha(l: LinhaPlanilha, ordem: number) {
  const { linha: _linha, ...campos } = l;
  return { ...campos, ordem };
}

const JA_ABERTA = "Ja existe uma selecao aberta. Conclua ou descarte antes de comecar outra.";

export async function criarSelecao(bytes: Buffer) {
  const { linhas, problemas } = await lerPlanilha(bytes);
  await comTrava(async (tx) => {
    if (await tx.turmaSelecao.findFirst({ select: { id: true } })) throw new AppError(409, JA_ABERTA);
    // Sem ninguem valido, nao abre selecao: a equipe corrige o arquivo e envia de novo.
    if (linhas.length === 0) return;
    await tx.turmaSelecao.create({
      data: { candidatos: { createMany: { data: linhas.map((l, i) => dadosDaLinha(l, i + 1)) } } },
    });
  });
  return { lidos: linhas.length, problemas };
}

const SEM_SELECAO = "Nenhuma selecao aberta.";

/**
 * Presenca pela lista da reuniao (cruzada pelo RGM): vale a ultima lista enviada.
 * Nao toca nos dias ja preenchidos nem nos dados de quem ja era candidato.
 */
export async function registrarReuniao(bytes: Buffer) {
  const { linhas, problemas } = await lerPlanilha(bytes);
  return comTrava(async (tx) => {
    const selecao = await tx.turmaSelecao.findFirst({
      include: { candidatos: { select: { rgm: true, ordem: true } } },
    });
    if (!selecao) throw new AppError(404, SEM_SELECAO);
    if (linhas.length === 0) throw new AppError(400, "Nenhuma linha valida na planilha da reuniao.");

    const rgms = linhas.map((l) => l.rgm);
    const conhecidos = new Set(selecao.candidatos.map((c) => c.rgm));
    const ultimaOrdem = selecao.candidatos.reduce((maior, c) => Math.max(maior, c.ordem), 0);
    const novos = linhas.filter((l) => !conhecidos.has(l.rgm));

    const daSelecao: Prisma.TurmaCandidatoWhereInput = { selecaoId: selecao.id };
    await tx.turmaCandidato.updateMany({ where: { ...daSelecao, rgm: { in: rgms } }, data: { presente: true } });
    await tx.turmaCandidato.updateMany({ where: { ...daSelecao, rgm: { notIn: rgms } }, data: { presente: false } });
    await tx.turmaCandidato.createMany({
      data: novos.map((l, i) => ({
        ...dadosDaLinha(l, ultimaOrdem + i + 1),
        selecaoId: selecao.id,
        presente: true,
        soNaReuniao: true,
      })),
    });
    await tx.turmaSelecao.update({ where: { id: selecao.id }, data: { reuniaoEnviada: true } });

    return {
      presentes: await tx.turmaCandidato.count({ where: { ...daSelecao, presente: true } }),
      faltaram: await tx.turmaCandidato.count({ where: { ...daSelecao, presente: false } }),
      novos: novos.length,
      problemas,
    };
  });
}

export async function atualizarCandidato(uuid: string, input: AtualizarCandidatoInput) {
  return comTrava(async (tx) => {
    const atual = await tx.turmaCandidato.findUnique({ where: { uuid } });
    if (!atual) throw new AppError(404, "Candidato nao encontrado.");

    const final = { ...atual, ...input };
    if (final.diaPedido1 && final.diaPedido1 === final.diaPedido2) {
      throw new AppError(400, "A 1a e a 2a opcao de dia devem ser diferentes.");
    }
    if (input.horarioRobotica && !final.robotica) {
      throw new AppError(400, "Marque a robotica antes de escolher o horario.");
    }

    const data: Prisma.TurmaCandidatoUpdateInput = { ...input };
    if (!final.robotica) data.horarioRobotica = null;
    // Trocar uma opcao desfaz o dia ja distribuido (a menos que venha um novo junto).
    const mudouOpcao = final.diaPedido1 !== atual.diaPedido1 || final.diaPedido2 !== atual.diaPedido2;
    if (mudouOpcao && input.diaAula === undefined) data.diaAula = null;

    const salvo = await tx.turmaCandidato.update({ where: { uuid }, data });
    const contas = await contasPorRgm(tx, [salvo.rgm]);
    return paraResposta(salvo, contas.get(salvo.rgm) ?? null);
  });
}

/** Apaga a selecao e, em cascata, os dados de todos os candidatos. */
export async function descartarSelecao(): Promise<void> {
  await comTrava((tx) => tx.turmaSelecao.deleteMany());
}
