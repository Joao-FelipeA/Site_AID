import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { env } from "../../config/env";
import { assinarToken } from "../../lib/jwt";
import { criarLimitador } from "../../lib/limitador";
import { verificarIdTokenGoogle } from "../../lib/google";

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

/** Primeiro nome do Google, sem NUL, ate 40 caracteres; menos de 2 caracteres vira "Visitante". */
export function apelidoInicial(nomeGoogle: string): string {
  const primeiro = nomeGoogle.replace(/\u0000/g, "").trim().split(/\s+/)[0] ?? "";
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
  const atualizado = await prisma.visitante.update({
    where: { uuid: existente.uuid },
    data: { dtaUltimoAcesso: new Date(), email: identidade.email },
  });
  return respostaDeLogin(atualizado);
}

/** Formato publico da propria conta: nunca inclui google_sub. */
function minhaConta(v: { uuid: string; nome: string; email: string }) {
  return { uuid: v.uuid, nome: v.nome, email: v.email };
}

export async function obterConta(uuid: string) {
  const v = await prisma.visitante.findUnique({ where: { uuid } });
  if (!v) throw new AppError(401, "Token de autenticacao invalido ou expirado.");
  return minhaConta(v);
}

export async function renomear(uuid: string, nome: string) {
  try {
    return minhaConta(await prisma.visitante.update({ where: { uuid }, data: { nome } }));
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2025") {
      throw new AppError(401, "Token de autenticacao invalido ou expirado.");
    }
    throw erro;
  }
}

/**
 * Apaga a conta do visitante. Mesmo bloqueado, ele pode apagar.
 *
 * TODO(Task 2): antes de apagar a linha, apagar o texto das mensagens do visitante
 * (estado REMOVIDA, autor_nome "Visitante removido") e excluir os topicos que ficarem
 * sem outras mensagens, tudo na mesma transacao e com o mesmo bloqueio de linha do
 * topico que o forum usa. Por enquanto so a linha sai; a FK ON DELETE SET NULL deixa
 * autor_visitante_uuid nulo nas mensagens (banco consistente, texto ainda nao apagado).
 */
export async function apagarConta(uuid: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.visitante.deleteMany({ where: { uuid } });
  });
}
