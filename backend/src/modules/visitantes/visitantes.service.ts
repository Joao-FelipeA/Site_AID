import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { env } from "../../config/env";
import { assinarToken } from "../../lib/jwt";
import { criarLimitador } from "../../lib/limitador";
import { verificarIdTokenGoogle } from "../../lib/google";
import { INVISIVEIS } from "../../lib/texto";
import { apagarRastrosDoVisitante } from "../forum/forum.service";

const LOGINS_POR_HORA = 20;
/** Sessao do visitante: 8 horas fixas (independente de JWT_EXPIRES_IN). */
const VALIDADE_TOKEN_VISITANTE = "8h";
const APELIDO_PADRAO = "Visitante";
const MSG_TOKEN_GOOGLE = "Token do Google invalido.";

let limitadorLogin = criarLimitador(LOGINS_POR_HORA, 60 * 60 * 1000);

/** Zera os contadores por IP (uso em testes). */
export function reiniciarLimitadorGoogle(): void {
  limitadorLogin = criarLimitador(LOGINS_POR_HORA, 60 * 60 * 1000);
}

/** Barra (429) o IP que ja usou os 20 logins da hora, sem contar. Chame ANTES de validar o corpo. */
export function verificarLogin(ip: string): void {
  limitadorLogin.verificar(ip);
}

/** Conta um login de corpo valido. Chame logo depois de validar, sem await no meio. */
export function consumirLogin(ip: string): void {
  limitadorLogin.consumir(ip);
}

export function exigirLoginGoogleConfigurado(): void {
  if (!env.googleClientId) throw new AppError(503, "Login com Google indisponivel.");
}

/** Primeiro nome do Google, sem caracteres de controle ou invisiveis, ate 40 caracteres; menos de 2 caracteres vira "Visitante". */
export function apelidoInicial(nomeGoogle: string): string {
  const invisiveis = new RegExp(INVISIVEIS, "gu");
  const primeiro =
    nomeGoogle
      .trim()
      .split(/\s+/)
      .map((parte) => parte.replace(invisiveis, ""))
      .find(Boolean) ?? "";
  const letras = Array.from(primeiro).slice(0, 40);
  return letras.length >= 2 ? letras.join("") : APELIDO_PADRAO;
}

function respostaDeLogin(v: { uuid: string; nome: string }) {
  return {
    token: assinarToken({ sub: v.uuid, eAdmin: false, tipo: "visitante" }, VALIDADE_TOKEN_VISITANTE),
    visitante: { uuid: v.uuid, nome: v.nome },
  };
}

export async function entrarComGoogle(credential: string, aceitoRegras: boolean | undefined, ip?: string) {
  let identidade;
  try {
    identidade = await verificarIdTokenGoogle(credential);
  } catch (erro) {
    if (erro instanceof AppError && erro.status === 503) {
      // Google fora do ar nao e tentativa do usuario: devolve a ficha do limite.
      // (Quem insiste continua limitado so pelo tempo da propria falha; sem outro custo alem da chamada.)
      if (ip) limitadorLogin.devolver(ip);
      throw erro;
    }
    throw new AppError(401, MSG_TOKEN_GOOGLE);
  }
  if (!identidade?.sub || !identidade.email) {
    throw new AppError(401, MSG_TOKEN_GOOGLE);
  }

  let existente = await prisma.visitante.findUnique({ where: { googleSub: identidade.sub } });
  if (!existente) {
    if (aceitoRegras !== true) {
      throw new AppError(400, "E preciso aceitar as regras do forum no primeiro acesso.");
    }
    const agora = new Date();
    try {
      return respostaDeLogin(
        await prisma.visitante.create({
          data: {
            googleSub: identidade.sub,
            email: identidade.email,
            nome: apelidoInicial(identidade.nome),
            aceitouRegrasEm: agora,
            fotoGoogle: identidade.foto ?? null,
            dtaUltimoAcesso: agora,
          },
        }),
      );
    } catch (erro) {
      // Dois primeiros logins simultaneos do mesmo Google: o outro criou antes; segue como login normal.
      if (!(erro instanceof Prisma.PrismaClientKnownRequestError) || erro.code !== "P2002") throw erro;
      existente = await prisma.visitante.findUnique({ where: { googleSub: identidade.sub } });
      if (!existente) throw erro;
    }
  }

  if (existente.bloqueado) throw new AppError(403, "Conta de visitante bloqueada.");
  // Condicional: um bloqueio seguido de exclusao no meio nao pode receber o e-mail de volta.
  const { count } = await prisma.visitante.updateMany({
    where: { uuid: existente.uuid, bloqueado: false },
    data: { dtaUltimoAcesso: new Date(), email: identidade.email, fotoGoogle: identidade.foto ?? null },
  });
  if (count === 0) throw new AppError(403, "Conta de visitante bloqueada.");
  return respostaDeLogin(existente);
}

/** Formato publico da propria conta: nunca inclui google_sub. */
function minhaConta(v: { uuid: string; nome: string; email: string; fotoGoogle: string | null; fotoPublica: boolean }) {
  // O endereco da foto no Google nao sai do servidor.
  return { uuid: v.uuid, nome: v.nome, email: v.email, temFotoGoogle: Boolean(v.fotoGoogle), fotoPublica: v.fotoPublica };
}

export async function obterConta(uuid: string) {
  const v = await prisma.visitante.findUnique({ where: { uuid } });
  if (!v) throw new AppError(401, "Token de autenticacao invalido ou expirado.");
  return minhaConta(v);
}

export function renomear(uuid: string, nome: string) {
  return atualizarConta(uuid, { nome });
}

export function definirFotoPublica(uuid: string, fotoPublica: boolean) {
  return atualizarConta(uuid, { fotoPublica });
}

async function atualizarConta(uuid: string, data: { nome?: string; fotoPublica?: boolean }) {
  try {
    return minhaConta(await prisma.visitante.update({ where: { uuid, email: { not: "" } }, data }));
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2025") {
      throw new AppError(401, "Token de autenticacao invalido ou expirado.");
    }
    throw erro;
  }
}

/**
 * Apaga a conta do visitante e o que ele escreveu (texto apagado, mensagens anonimizadas, topicos que
 * ficam sem outras mensagens excluidos), tudo numa transacao com o bloqueio de linha do topico do forum.
 * Mesmo bloqueado, ele pode apagar, mas o bloqueio fica (ver `apagarRastrosDoVisitante`).
 * Devolve false se a conta ja nao existia.
 */
export async function apagarConta(uuid: string): Promise<boolean> {
  return prisma.$transaction((tx) => apagarRastrosDoVisitante(tx, uuid, { manterBloqueio: true }));
}

// ---------------------------------------------------------------------------
// Moderacao (so admin; o e-mail nunca sai em rota publica)
// ---------------------------------------------------------------------------
export async function listarParaAdmin() {
  const visitantes = await prisma.visitante.findMany({
    orderBy: [{ dtaCriacao: "desc" }, { uuid: "asc" }],
    select: {
      uuid: true,
      nome: true,
      email: true,
      dtaCriacao: true,
      bloqueado: true,
      _count: { select: { forumMensagens: true } },
    },
  });
  return visitantes.map((v) => ({
    uuid: v.uuid,
    nome: v.nome,
    email: v.email,
    dtaCriacao: v.dtaCriacao,
    bloqueado: v.bloqueado,
    mensagens: v._count.forumMensagens,
  }));
}

/**
 * Idempotente: repetir o mesmo valor e no-op. 404 so se a conta nao existe.
 * Desbloquear um registro que so guardava o bloqueio (e-mail vazio) o remove: nao sobra nada a manter.
 */
export async function definirBloqueio(uuid: string, bloqueado: boolean): Promise<void> {
  if (!bloqueado && (await prisma.visitante.deleteMany({ where: { uuid, email: "" } })).count > 0) return;
  const { count } = await prisma.visitante.updateMany({ where: { uuid }, data: { bloqueado } });
  if (count === 0) throw new AppError(404, "Visitante nao encontrado.");
}

/** Pelo admin a exclusao e completa, mesmo de conta bloqueada. */
export async function apagarContaComoAdmin(uuid: string): Promise<void> {
  const existia = await prisma.$transaction((tx) => apagarRastrosDoVisitante(tx, uuid, { manterBloqueio: false }));
  if (!existia) throw new AppError(404, "Visitante nao encontrado.");
}
