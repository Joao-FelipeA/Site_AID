import { Prisma } from "@prisma/client";
import { AppError } from "./appError";
import { criarLimitador } from "./limitador";
import { JANELA_SEGUNDOS, codigoDaChamada, janelaDe, segundosAteTrocar, validarCodigo } from "./presencaCodigo";
import { env } from "../config/env";

/**
 * Regras de chamada (QR rotativo) compartilhadas por aulas e aulas de robotica. Cada modulo so
 * informa o que e especifico dele (modelo Prisma, regra de matricula, rota do front).
 */

type EstadoDaChamada = { finalizada: boolean; chamadaAberta: boolean };

/** 20 tentativas de presenca por minuto por aluno (cada modulo cria o seu contador). */
export function criarLimitadorPresenca() {
  return criarLimitador(20, 60_000);
}

export function exigirChamadaAberta(aula: EstadoDaChamada): void {
  if (aula.finalizada || !aula.chamadaAberta) throw new AppError(409, "A chamada nao esta aberta.");
}

export function exigirAulaNaoFinalizadaParaAbrir(aula: { finalizada: boolean }): void {
  if (aula.finalizada) throw new AppError(409, "Aula ja finalizada nao pode abrir chamada.");
}

/** Ordem da checagem de presenca: finalizada, chamada aberta, codigo (vencido / invalido). */
export function validarTentativaDePresenca(
  aula: EstadoDaChamada,
  aulaUuid: string,
  token: string,
  agoraMs: number,
): void {
  if (aula.finalizada) throw new AppError(409, "Esta aula ja foi finalizada.");
  if (!aula.chamadaAberta) throw new AppError(409, "A chamada nao esta aberta.");
  const situacao = validarCodigo(aulaUuid, token, agoraMs);
  if (situacao === "vencido") throw new AppError(400, "QR vencido. Escaneie o QR da tela de novo.");
  if (situacao === "invalido") throw new AppError(400, "QR code invalido para esta aula.");
}

/** Resposta do endpoint de codigo: URL do QR da janela atual + dados para a tela do professor. */
export function respostaDoCodigo(rotaFront: string, aulaUuid: string, presentes: number, agoraMs: number) {
  const codigo = codigoDaChamada(aulaUuid, janelaDe(agoraMs));
  return {
    url: `${env.frontendUrl}/${rotaFront}?aula=${aulaUuid}&token=${codigo}`,
    expiraEm: new Date(agoraMs + segundosAteTrocar(agoraMs) * 1000).toISOString(),
    janelaSegundos: JANELA_SEGUNDOS,
    agora: new Date(agoraMs).toISOString(),
    presentes,
    aberta: true as const,
  };
}

/**
 * Grava a presenca so se a aula continua aberta (nao finalizada e com chamada aberta) NO MOMENTO
 * da gravacao. `reservarVaga` e um updateMany condicional (finalizada:false, chamadaAberta:true)
 * que incrementa qtdPresenca: ele trava a linha da aula, serializando com finalizar/fechar; se
 * nao casar, tudo e desfeito. Violacao de unicidade vira 409 de presenca ja registrada.
 */
export async function gravarPresencaComChamadaAberta<T>(
  executar: <R>(fn: (tx: Prisma.TransactionClient) => Promise<R>) => Promise<R>,
  passos: {
    reservarVaga: (tx: Prisma.TransactionClient) => Promise<{ count: number }>;
    criarPresenca: (tx: Prisma.TransactionClient) => Promise<T>;
  },
): Promise<T> {
  try {
    return await executar(async (tx) => {
      const { count } = await passos.reservarVaga(tx);
      if (count === 0) throw new AppError(409, "A chamada nao esta aberta.");
      return passos.criarPresenca(tx);
    });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      throw new AppError(409, "Presenca ja registrada para esta aula.");
    }
    throw erro;
  }
}

/**
 * Finalizacao: o updateMany condicional (finalizada:false -> finalizada:true, chamadaAberta:false)
 * roda ANTES de ler as presencas e trava a linha, serializando com as confirmacoes em andamento.
 * Se nao virou nenhuma linha: 404 (nao existe) ou 409 (ja finalizada).
 */
export async function exigirFinalizacaoEfetuada(
  count: number,
  verificarExistencia: () => Promise<unknown>,
): Promise<void> {
  if (count > 0) return;
  await verificarExistencia(); // lanca 404 se nao existe
  throw new AppError(409, "Aula ja finalizada.");
}
