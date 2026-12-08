import { prisma } from "../../lib/prisma";
import { TipoAutor } from "@prisma/client";
import { AppError } from "../../lib/appError";

const MSG_BLOQUEADO = "Voce nao pode escrever no forum.";

/**
 * "Maria Souza" -> "Maria S."; so o primeiro nome e a inicial do ultimo
 * sobrenome aparecem. Nome de uma palavra so fica como esta.
 */
export function nomeParaExibicao(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "";
  if (partes.length === 1) return partes[0];
  const ultimo = partes[partes.length - 1];
  return `${partes[0]} ${Array.from(ultimo)[0]}.`;
}

/** Quem escreve: aluno/admin (conta por RGM) ou visitante (conta do Google). */
export type Quem = { usuarioUuid: string } | { visitanteUuid: string };

/** Autor ja validado: `nome` e o nome que vai para a mensagem (instantaneo); visitante nao tem RGM. */
export type Autor = {
  tipo: TipoAutor;
  id: string;
  nome: string;
  rgm: string | null;
  eAdmin: boolean;
};

/**
 * Quem pode escrever. Aluno: conta existente, ativa e com RGM fora de forum_bloqueio (admin ignora
 * bloqueio). Visitante: conta existente e nao bloqueada. Ler continua liberado a todos (nao passa por aqui).
 */
export async function exigirPodeEscrever(quem: Quem): Promise<Autor> {
  if ("visitanteUuid" in quem) {
    const visitante = await prisma.visitante.findUnique({
      where: { uuid: quem.visitanteUuid },
      select: { uuid: true, nome: true, bloqueado: true },
    });
    if (!visitante) throw new AppError(401, "Token de autenticacao invalido ou expirado.");
    if (visitante.bloqueado) throw new AppError(403, MSG_BLOQUEADO);
    return { tipo: TipoAutor.VISITANTE, id: visitante.uuid, nome: visitante.nome, rgm: null, eAdmin: false };
  }
  const usuario = await prisma.usuario.findUnique({
    where: { uuid: quem.usuarioUuid },
    select: { uuid: true, nome: true, nomeExibicao: true, rgm: true, eAdmin: true, arquivado: true },
  });
  if (!usuario) throw new AppError(401, "Token de autenticacao invalido ou expirado.");
  if (usuario.arquivado) throw new AppError(403, "Conta arquivada: nao pode escrever no forum.");
  const bloqueio = await prisma.forumBloqueio.findUnique({ where: { rgm: usuario.rgm }, select: { rgm: true } });
  // Admin ignora bloqueio: quem modera nunca fica de fora (bloquear admin ja e recusado na criacao).
  if (bloqueio && !usuario.eAdmin) throw new AppError(403, MSG_BLOQUEADO);
  return {
    tipo: usuario.eAdmin ? TipoAutor.ADMIN : TipoAutor.ALUNO,
    id: usuario.uuid,
    // So vale para mensagens novas: as antigas guardam o nome da epoca.
    nome: usuario.nomeExibicao?.trim() || nomeParaExibicao(usuario.nome),
    rgm: usuario.rgm,
    eAdmin: usuario.eAdmin,
  };
}
