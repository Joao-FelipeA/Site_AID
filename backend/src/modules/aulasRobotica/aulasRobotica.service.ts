import { DiaSemana, HorarioRobotica } from "@prisma/client";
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

export function listarAulasRobotica() {
  return prisma.aulaRobotica.findMany({ orderBy: { dataAula: "desc" } });
}

export function obterAulaRobotica(uuid: string) {
  return prisma.aulaRobotica.findUniqueOrThrow({
    where: { uuid },
    include: { presencas: { include: { usuario: true } } },
  });
}

function parseDataDeSexta(dataIso: string): Date {
  const data = new Date(dataIso);
  if (Number.isNaN(data.getTime())) {
    throw new AppError(400, "Data invalida.");
  }
  if (diaSemanaDaData(data) !== DiaSemana.SEXTA) {
    throw new AppError(400, "Aula de robotica so pode ser criada numa sexta-feira.");
  }
  return data;
}

export async function criarAulaRobotica(dataAulaIso: string, horario: HorarioRobotica) {
  const dataAula = parseDataDeSexta(dataAulaIso);
  const qtdAluno = await prisma.usuario.count({ where: { horarioRobotica: horario, arquivado: false } });

  return prisma.aulaRobotica.create({
    data: {
      dataAula,
      horario,
      qrCodePresenca: gerarTokenQrCode(),
      qtdAluno,
    },
  });
}

export async function atualizarAulaRobotica(uuid: string, dataAulaIso: string) {
  const aulaAtual = await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid } });
  if (aulaAtual.finalizada) {
    throw new AppError(409, "Aula ja finalizada nao pode ser alterada.");
  }

  const dataAula = parseDataDeSexta(dataAulaIso);
  const qtdAluno = await prisma.usuario.count({ where: { horarioRobotica: aulaAtual.horario, arquivado: false } });

  return prisma.aulaRobotica.update({ where: { uuid }, data: { dataAula, qtdAluno } });
}

export function deletarAulaRobotica(uuid: string) {
  return prisma.aulaRobotica.delete({ where: { uuid } });
}

export async function abrirChamada(uuid: string) {
  const aula = await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid } });
  exigirAulaNaoFinalizadaParaAbrir(aula);
  return prisma.aulaRobotica.update({ where: { uuid }, data: { chamadaAberta: true } });
}

export function fecharChamada(uuid: string) {
  return prisma.aulaRobotica.update({ where: { uuid }, data: { chamadaAberta: false } });
}

/** Codigo da janela atual + dados para a tela do professor. So com a chamada aberta. */
export async function codigoDaChamadaAtual(uuid: string, agoraMs: number = Date.now()) {
  const aula = await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid } });
  exigirChamadaAberta(aula);
  const presentes = await prisma.presencaRobotica.count({ where: { aulaRoboticaUuid: uuid } });
  return respostaDoCodigo("presenca-confirmar-robotica", uuid, presentes, agoraMs);
}

export async function marcarPresencaRobotica(
  aulaUuid: string,
  usuarioUuid: string,
  token: string,
  agoraMs: number = Date.now(),
) {
  const aula = await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid: aulaUuid } });

  validarTentativaDePresenca(aula, aulaUuid, token, agoraMs);

  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { uuid: usuarioUuid } });
  if (usuario.arquivado) throw new AppError(403, "Conta arquivada: nao participa das aulas.");
  if (usuario.horarioRobotica !== aula.horario) {
    throw new AppError(403, "Voce nao esta matriculado neste horario de robotica.");
  }

  const jaMarcou = await prisma.presencaRobotica.findUnique({
    where: { aulaRoboticaUuid_usuarioUuid: { aulaRoboticaUuid: aulaUuid, usuarioUuid } },
  });
  if (jaMarcou) {
    throw new AppError(409, "Presenca ja registrada para esta aula.");
  }

  return gravarPresencaRoboticaComChamadaAberta(aulaUuid, usuarioUuid);
}

/** Grava a presenca so se a aula continua aberta NO MOMENTO da gravacao (ver lib/chamada). */
export function gravarPresencaRoboticaComChamadaAberta(aulaUuid: string, usuarioUuid: string) {
  return gravarPresencaCondicional((fn) => prisma.$transaction(fn), {
    reservarVaga: (tx) =>
      tx.aulaRobotica.updateMany({
        where: { uuid: aulaUuid, finalizada: false, chamadaAberta: true },
        data: { qtdPresenca: { increment: 1 } },
      }),
    criarPresenca: (tx) => tx.presencaRobotica.create({ data: { aulaRoboticaUuid: aulaUuid, usuarioUuid } }),
  });
}

/**
 * Admin: marca ou desmarca presenca de um aluno numa aula de robotica,
 * sem QR code. Funciona antes ou depois da aula finalizada - se ja
 * finalizada, ajusta a frequenciaRobotica acumulada do aluno junto.
 */
export async function definirPresencaRoboticaAdmin(aulaUuid: string, usuarioUuid: string, presente: boolean) {
  const aula = await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid: aulaUuid } });
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { uuid: usuarioUuid } });

  if (usuario.arquivado) throw new AppError(403, "Conta arquivada: nao participa das aulas.");
  if (usuario.horarioRobotica !== aula.horario) {
    throw new AppError(403, "Aluno nao matriculado neste horario de robotica.");
  }

  const existente = await prisma.presencaRobotica.findUnique({
    where: { aulaRoboticaUuid_usuarioUuid: { aulaRoboticaUuid: aulaUuid, usuarioUuid } },
  });

  if (presente && existente) return existente;
  if (!presente && !existente) return null;

  return prisma.$transaction(async (tx) => {
    if (presente) {
      const presenca = await tx.presencaRobotica.create({ data: { aulaRoboticaUuid: aulaUuid, usuarioUuid } });
      await tx.aulaRobotica.update({ where: { uuid: aulaUuid }, data: { qtdPresenca: { increment: 1 } } });
      if (aula.finalizada) {
        await tx.usuario.update({ where: { uuid: usuarioUuid }, data: { frequenciaRobotica: { increment: 1 } } });
      }
      return presenca;
    }

    await tx.presencaRobotica.delete({
      where: { aulaRoboticaUuid_usuarioUuid: { aulaRoboticaUuid: aulaUuid, usuarioUuid } },
    });
    await tx.aulaRobotica.update({ where: { uuid: aulaUuid }, data: { qtdPresenca: { decrement: 1 } } });
    if (aula.finalizada) {
      await tx.usuario.update({ where: { uuid: usuarioUuid }, data: { frequenciaRobotica: { decrement: 1 } } });
    }
    return null;
  });
}

export async function finalizarAulaRobotica(uuid: string) {
  return prisma.$transaction(async (tx) => {
    // Vira a aula ANTES de ler as presencas (ver exigirFinalizacaoEfetuada em lib/chamada).
    const { count } = await tx.aulaRobotica.updateMany({
      where: { uuid, finalizada: false },
      data: { finalizada: true, chamadaAberta: false },
    });
    await exigirFinalizacaoEfetuada(count, () => tx.aulaRobotica.findUniqueOrThrow({ where: { uuid } }));
    const aula = await tx.aulaRobotica.findUniqueOrThrow({ where: { uuid }, include: { presencas: true } });

    const matriculados = await tx.usuario.findMany({ where: { horarioRobotica: aula.horario, arquivado: false } });
    const presentesUuids = new Set(aula.presencas.map((p) => p.usuarioUuid));

    const presentes = matriculados.filter((m) => presentesUuids.has(m.uuid));
    const ausentes = matriculados.filter((m) => !presentesUuids.has(m.uuid));

    for (const usuario of presentes) {
      await tx.usuario.update({ where: { uuid: usuario.uuid }, data: { frequenciaRobotica: { increment: 1 } } });
    }

    const aulaFinalizada = await tx.aulaRobotica.update({
      where: { uuid },
      data: { qtdPresenca: presentes.length },
    });

    return { aula: aulaFinalizada, presentes, ausentes };
  });
}
