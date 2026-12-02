import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { gerarTokenQrCode } from "../../lib/qrcode";
import { JANELA_SEGUNDOS, codigoDaChamada, janelaDe, segundosAteTrocar, validarCodigo } from "../../lib/presencaCodigo";
import { diaSemanaDaData } from "../../utils/diasSemana";
import { env } from "../../config/env";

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
  if (aula.finalizada) throw new AppError(409, "Aula ja finalizada nao pode abrir chamada.");
  return prisma.aula.update({ where: { uuid }, data: { chamadaAberta: true } });
}

export function fecharChamada(uuid: string) {
  return prisma.aula.update({ where: { uuid }, data: { chamadaAberta: false } });
}

/** Codigo da janela atual + dados para a tela do professor. So com a chamada aberta. */
export async function codigoDaChamadaAtual(uuid: string, agoraMs: number = Date.now()) {
  const aula = await prisma.aula.findUniqueOrThrow({ where: { uuid } });
  if (aula.finalizada || !aula.chamadaAberta) throw new AppError(409, "A chamada nao esta aberta.");
  const presentes = await prisma.presenca.count({ where: { aulaUuid: uuid } });
  const codigo = codigoDaChamada(uuid, janelaDe(agoraMs));
  return {
    url: `${env.frontendUrl}/presenca-confirmar?aula=${uuid}&token=${codigo}`,
    expiraEm: new Date(agoraMs + segundosAteTrocar(agoraMs) * 1000).toISOString(),
    janelaSegundos: JANELA_SEGUNDOS,
    agora: new Date(agoraMs).toISOString(),
    presentes,
    aberta: true as const,
  };
}

export async function marcarPresenca(
  aulaUuid: string,
  usuarioUuid: string,
  token: string,
  agoraMs: number = Date.now(),
) {
  const aula = await prisma.aula.findUniqueOrThrow({ where: { uuid: aulaUuid } });

  if (aula.finalizada) {
    throw new AppError(409, "Esta aula ja foi finalizada.");
  }
  if (!aula.chamadaAberta) {
    throw new AppError(409, "A chamada nao esta aberta.");
  }
  const situacao = validarCodigo(aulaUuid, token, agoraMs);
  if (situacao === "vencido") throw new AppError(400, "QR vencido. Escaneie o QR da tela de novo.");
  if (situacao === "invalido") throw new AppError(400, "QR code invalido para esta aula.");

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

/**
 * Grava a presenca so se a aula continua aberta (nao finalizada e com chamada aberta) NO MOMENTO
 * da gravacao. O update condicional trava a linha da aula, serializando com finalizar/fechar; se
 * nao casar, tudo e desfeito. Violacao de unicidade vira 409 de presenca ja registrada.
 */
export async function gravarPresencaComChamadaAberta(aulaUuid: string, usuarioUuid: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const { count } = await tx.aula.updateMany({
        where: { uuid: aulaUuid, finalizada: false, chamadaAberta: true },
        data: { qtdPresenca: { increment: 1 } },
      });
      if (count === 0) throw new AppError(409, "A chamada nao esta aberta.");
      return tx.presenca.create({ data: { aulaUuid, usuarioUuid } });
    });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      throw new AppError(409, "Presenca ja registrada para esta aula.");
    }
    throw erro;
  }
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
    // Vira a aula ANTES de ler as presencas: o update trava a linha e serializa com as
    // confirmacoes em andamento (as que ainda nao commitaram falham no updateMany condicional).
    const { count } = await tx.aula.updateMany({
      where: { uuid, finalizada: false },
      data: { finalizada: true, chamadaAberta: false },
    });
    if (count === 0) {
      await tx.aula.findUniqueOrThrow({ where: { uuid } }); // 404 se nao existe
      throw new AppError(409, "Aula ja finalizada.");
    }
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
