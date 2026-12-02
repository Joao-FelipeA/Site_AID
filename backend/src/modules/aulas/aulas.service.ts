import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { gerarTokenQrCode } from "../../lib/qrcode";
import {
  exigirAulaNaoFinalizadaParaAbrir,
  exigirChamadaAberta,
  exigirFinalizacaoEfetuada,
  gravarPresencaComChamadaAberta as gravarPresencaCondicional,
  respostaDoCodigo,
  validarTentativaDePresenca,
} from "../../lib/chamada";
import { diaSemanaDaData } from "../../utils/diasSemana";

export function listarAulas() {
  return prisma.aula.findMany({ orderBy: { dataAula: "desc" } });
}

export function obterAula(uuid: string) {
  return prisma.aula.findUniqueOrThrow({
    where: { uuid },
    include: { presencas: { include: { usuario: true } } },
  });
}

function parseData(dataIso: string): Date {
  const data = new Date(dataIso);
  if (Number.isNaN(data.getTime())) {
    throw new AppError(400, "Data invalida.");
  }
  return data;
}

export async function criarAula(dataAulaIso: string) {
  const dataAula = parseData(dataAulaIso);
  const diaAula = diaSemanaDaData(dataAula);
  const qtdAluno = await prisma.usuario.count({ where: { diaAula, arquivado: false } });

  return prisma.aula.create({
    data: {
      dataAula,
      diaAula,
      qrCodePresenca: gerarTokenQrCode(),
      qtdAluno,
    },
  });
}

export async function atualizarAula(uuid: string, dataAulaIso: string) {
  const aulaAtual = await prisma.aula.findUniqueOrThrow({ where: { uuid } });
  if (aulaAtual.finalizada) {
    throw new AppError(409, "Aula ja finalizada nao pode ser alterada.");
  }

  const dataAula = parseData(dataAulaIso);
  const diaAula = diaSemanaDaData(dataAula);
  const qtdAluno = await prisma.usuario.count({ where: { diaAula, arquivado: false } });

  return prisma.aula.update({ where: { uuid }, data: { dataAula, diaAula, qtdAluno } });
}

export function deletarAula(uuid: string) {
  return prisma.aula.delete({ where: { uuid } });
}

export async function abrirChamada(uuid: string) {
  const aula = await prisma.aula.findUniqueOrThrow({ where: { uuid } });
  exigirAulaNaoFinalizadaParaAbrir(aula);
  return prisma.aula.update({ where: { uuid }, data: { chamadaAberta: true } });
}

export function fecharChamada(uuid: string) {
  return prisma.aula.update({ where: { uuid }, data: { chamadaAberta: false } });
}

/** Codigo da janela atual + dados para a tela do professor. So com a chamada aberta. */
export async function codigoDaChamadaAtual(uuid: string, agoraMs: number = Date.now()) {
  const aula = await prisma.aula.findUniqueOrThrow({ where: { uuid } });
  exigirChamadaAberta(aula);
  const presentes = await prisma.presenca.count({ where: { aulaUuid: uuid } });
  return respostaDoCodigo("presenca-confirmar", uuid, presentes, agoraMs);
}

export async function marcarPresenca(
  aulaUuid: string,
  usuarioUuid: string,
  token: string,
  agoraMs: number = Date.now(),
) {
  const aula = await prisma.aula.findUniqueOrThrow({ where: { uuid: aulaUuid } });

  validarTentativaDePresenca(aula, aulaUuid, token, agoraMs);

  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { uuid: usuarioUuid } });
  if (usuario.arquivado) throw new AppError(403, "Conta arquivada: nao participa das aulas.");
  if (usuario.diaAula !== aula.diaAula) {
    throw new AppError(403, "Voce nao esta matriculado neste dia de aula.");
  }

  const jaMarcou = await prisma.presenca.findUnique({
    where: { aulaUuid_usuarioUuid: { aulaUuid, usuarioUuid } },
  });
  if (jaMarcou) {
    throw new AppError(409, "Presenca ja registrada para esta aula.");
  }

  return gravarPresencaComChamadaAberta(aulaUuid, usuarioUuid);
}

/** Grava a presenca so se a aula continua aberta NO MOMENTO da gravacao (ver lib/chamada). */
export function gravarPresencaComChamadaAberta(aulaUuid: string, usuarioUuid: string) {
  return gravarPresencaCondicional((fn) => prisma.$transaction(fn), {
    reservarVaga: (tx) =>
      tx.aula.updateMany({
        where: { uuid: aulaUuid, finalizada: false, chamadaAberta: true },
        data: { qtdPresenca: { increment: 1 } },
      }),
    criarPresenca: (tx) => tx.presenca.create({ data: { aulaUuid, usuarioUuid } }),
  });
}

/**
 * Admin: marca ou desmarca presenca de um aluno numa aula, sem QR code.
 * Funciona tanto antes quanto depois da aula finalizada - se ja
 * finalizada, ajusta a frequencia acumulada do aluno junto (fora daqui,
 * finalizarAula ja fez isso uma vez; aqui e uma correcao pontual).
 */
export async function definirPresencaAdmin(aulaUuid: string, usuarioUuid: string, presente: boolean) {
  const aula = await prisma.aula.findUniqueOrThrow({ where: { uuid: aulaUuid } });
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { uuid: usuarioUuid } });

  if (usuario.arquivado) throw new AppError(403, "Conta arquivada: nao participa das aulas.");
  if (usuario.diaAula !== aula.diaAula) {
    throw new AppError(403, "Aluno nao matriculado neste dia de aula.");
  }

  const existente = await prisma.presenca.findUnique({
    where: { aulaUuid_usuarioUuid: { aulaUuid, usuarioUuid } },
  });

  if (presente && existente) return existente;
  if (!presente && !existente) return null;

  return prisma.$transaction(async (tx) => {
    if (presente) {
      const presenca = await tx.presenca.create({ data: { aulaUuid, usuarioUuid } });
      await tx.aula.update({ where: { uuid: aulaUuid }, data: { qtdPresenca: { increment: 1 } } });
      if (aula.finalizada) {
        await tx.usuario.update({ where: { uuid: usuarioUuid }, data: { frequencia: { increment: 1 } } });
      }
      return presenca;
    }

    await tx.presenca.delete({ where: { aulaUuid_usuarioUuid: { aulaUuid, usuarioUuid } } });
    await tx.aula.update({ where: { uuid: aulaUuid }, data: { qtdPresenca: { decrement: 1 } } });
    if (aula.finalizada) {
      await tx.usuario.update({ where: { uuid: usuarioUuid }, data: { frequencia: { decrement: 1 } } });
    }
    return null;
  });
}

export async function finalizarAula(uuid: string) {
  return prisma.$transaction(async (tx) => {
    // Vira a aula ANTES de ler as presencas (ver exigirFinalizacaoEfetuada em lib/chamada).
    const { count } = await tx.aula.updateMany({
      where: { uuid, finalizada: false },
      data: { finalizada: true, chamadaAberta: false },
    });
    await exigirFinalizacaoEfetuada(count, () => tx.aula.findUniqueOrThrow({ where: { uuid } }));
    const aula = await tx.aula.findUniqueOrThrow({ where: { uuid }, include: { presencas: true } });

    const matriculados = await tx.usuario.findMany({ where: { diaAula: aula.diaAula, arquivado: false } });
    const presentesUuids = new Set(aula.presencas.map((p) => p.usuarioUuid));

    const presentes = matriculados.filter((m) => presentesUuids.has(m.uuid));
    const ausentes = matriculados.filter((m) => !presentesUuids.has(m.uuid));

    for (const usuario of presentes) {
      await tx.usuario.update({ where: { uuid: usuario.uuid }, data: { frequencia: { increment: 1 } } });
    }

    const aulaFinalizada = await tx.aula.update({
      where: { uuid },
      data: { qtdPresenca: presentes.length },
    });

    return { aula: aulaFinalizada, presentes, ausentes };
  });
}
