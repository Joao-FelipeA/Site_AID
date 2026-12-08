import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { TurmaCandidato } from "@prisma/client";
import { env } from "../../config/env";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
import { JANELA_SEGUNDOS, codigoDaChamada, janelaDe, segundosAteTrocar, validarCodigo } from "../../lib/presencaCodigo";
import { prisma } from "../../lib/prisma";
import { nomeParaExibicao } from "../forum/autor";
import type { ConfirmarCheckinInput } from "./turma.schema";

const VALIDADE_PASSE_MS = 5 * 60_000;
const SEM_SELECAO = "Nenhuma selecao aberta.";
const ENCERRADO = "O check-in nao esta aberto.";
const PASSE_INVALIDO = "Leitura expirada. Escaneie o QR do telao de novo.";
const PROCURE = "Procure a equipe.";
const JA_CONFIRMADO = `Presenca ja confirmada. ${PROCURE}`;

/** Tentativas de RGM por leitura do QR. */
const porPasse = criarLimitador(8, VALIDADE_PASSE_MS);

// ---------- equipe ----------

const chaveDoTelao = (selecaoId: string) => `imersao:${selecaoId}`;

export async function abrirCheckin(linkGrupo: string): Promise<void> {
  // Marcar reuniaoEnviada libera "Presenca e dias" e faz um envio de planilha pedir confirmacao.
  const { count } = await prisma.turmaSelecao.updateMany({
    data: { checkinAberto: true, linkGrupo, reuniaoEnviada: true },
  });
  if (count === 0) throw new AppError(404, SEM_SELECAO);
}

export async function encerrarCheckin(): Promise<void> {
  await prisma.turmaSelecao.updateMany({ data: { checkinAberto: false } });
}

async function selecaoComCheckin() {
  const selecao = await prisma.turmaSelecao.findFirst({ where: { checkinAberto: true } });
  if (!selecao) throw new AppError(409, ENCERRADO);
  return selecao;
}

export async function codigoDoTelao(agoraMs = Date.now()) {
  const selecao = await selecaoComCheckin();
  const codigo = codigoDaChamada(chaveDoTelao(selecao.id), janelaDe(agoraMs));
  return {
    url: `${env.frontendUrl}/imersao?c=${codigo}`,
    expiraEm: new Date(agoraMs + segundosAteTrocar(agoraMs) * 1000).toISOString(),
    janelaSegundos: JANELA_SEGUNDOS,
    agora: new Date(agoraMs).toISOString(),
    presentes: await prisma.turmaCandidato.count({ where: { selecaoId: selecao.id, checkinEm: { not: null } } }),
    aberta: true as const,
  };
}

// ---------- candidato ----------
// Passe e recibo sao HMACs proprios (nunca um JWT de login).

const assinar = (texto: string) => createHmac("sha256", env.presencaSegredo).update(texto).digest("base64url");

function confere(assinatura: string, texto: string): boolean {
  const a = Buffer.from(assinatura);
  const b = Buffer.from(assinar(texto));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function entrar(codigo: string) {
  const selecao = await selecaoComCheckin();
  const situacao = validarCodigo(chaveDoTelao(selecao.id), codigo);
  if (situacao !== "ok") throw new AppError(400, PASSE_INVALIDO);
  const corpo = `${selecao.id}.${Date.now() + VALIDADE_PASSE_MS}.${randomBytes(9).toString("base64url")}`;
  return { passe: `${corpo}.${assinar(`passe:${corpo}`)}` };
}

/** Valida o passe contra a selecao com check-in aberto e conta a tentativa. */
async function usarPasse(passe: string) {
  const partes = passe.split(".");
  const [selecaoId, expira, nonce, assinatura] = partes;
  if (partes.length !== 4 || !confere(assinatura, `passe:${selecaoId}.${expira}.${nonce}`) || Number(expira) < Date.now()) {
    throw new AppError(403, PASSE_INVALIDO);
  }
  const selecao = await selecaoComCheckin();
  if (selecao.id !== selecaoId) throw new AppError(403, PASSE_INVALIDO);
  porPasse.consumir(passe);
  return selecao;
}

const semZeros = (rgm: string) => rgm.replace(/^0+/, "");

/** RGM igual ou, na falta, o unico que so difere pelos zeros a esquerda (o Excel os perde). */
async function candidatoDe(selecaoId: string, rgm: string): Promise<TurmaCandidato> {
  const exato = await prisma.turmaCandidato.findUnique({ where: { selecaoId_rgm: { selecaoId, rgm } } });
  if (exato) return exato;
  const todos = await prisma.turmaCandidato.findMany({ where: { selecaoId }, select: { uuid: true, rgm: true } });
  const parecidos = todos.filter((c) => semZeros(c.rgm) === semZeros(rgm));
  if (parecidos.length !== 1) throw new AppError(404, PROCURE);
  return prisma.turmaCandidato.findUniqueOrThrow({ where: { uuid: parecidos[0].uuid } });
}

export async function buscar(passe: string, rgm: string) {
  const selecao = await usarPasse(passe);
  const candidato = await candidatoDe(selecao.id, rgm);
  if (candidato.checkinEm) throw new AppError(409, JA_CONFIRMADO);
  return { nome: nomeParaExibicao(candidato.nome), pedirTelefone: !candidato.telefone };
}

export async function confirmar({ passe, rgm, telefone, ...escolhas }: ConfirmarCheckinInput) {
  const selecao = await usarPasse(passe);
  const candidato = await candidatoDe(selecao.id, rgm);
  const mudouOpcao =
    candidato.diaPedido1 !== escolhas.diaPedido1 || candidato.diaPedido2 !== escolhas.diaPedido2;

  // Condicional: de dois envios simultaneos so um grava, e nada grava depois de encerrar.
  const { count } = await prisma.turmaCandidato.updateMany({
    where: { uuid: candidato.uuid, checkinEm: null, selecao: { checkinAberto: true } },
    data: {
      ...escolhas,
      presente: true,
      checkinEm: new Date(),
      ...(mudouOpcao ? { diaAula: null } : {}),
      ...(escolhas.robotica ? {} : { horarioRobotica: null }),
      ...(telefone && !candidato.telefone ? { telefone } : {}),
    },
  });
  if (count === 0) throw new AppError(409, JA_CONFIRMADO);

  return {
    nome: nomeParaExibicao(candidato.nome),
    linkGrupo: selecao.linkGrupo,
    recibo: `${candidato.uuid}.${assinar(`recibo:${candidato.uuid}`)}`,
  };
}

/** Mostra o link de novo no aparelho que confirmou, enquanto a selecao existir. */
export async function consultarRecibo(recibo: string) {
  const [uuid, assinatura, sobra] = recibo.split(".");
  const candidato =
    assinatura && sobra === undefined && confere(assinatura, `recibo:${uuid}`)
      ? await prisma.turmaCandidato.findUnique({ where: { uuid }, include: { selecao: true } })
      : null;
  if (!candidato?.checkinEm) throw new AppError(404, PROCURE);
  return { nome: nomeParaExibicao(candidato.nome), linkGrupo: candidato.selecao.linkGrupo };
}
