import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";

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

/**
 * Quem pode escrever: conta existente, ativa e com RGM fora de forum_bloqueio.
 * Ler continua liberado a arquivados e bloqueados (nao passa por aqui).
 */
export async function exigirPodeEscrever(
  usuarioUuid: string,
): Promise<{ id: string; nome: string; rgm: string; eAdmin: boolean }> {
  const usuario = await prisma.usuario.findUnique({
    where: { uuid: usuarioUuid },
    select: { uuid: true, nome: true, rgm: true, eAdmin: true, arquivado: true },
  });
  if (!usuario) throw new AppError(401, "Token de autenticacao invalido ou expirado.");
  if (usuario.arquivado) throw new AppError(403, "Conta arquivada: nao pode escrever no forum.");
  const bloqueio = await prisma.forumBloqueio.findUnique({ where: { rgm: usuario.rgm }, select: { rgm: true } });
  // Admin ignora bloqueio: quem modera nunca fica de fora (bloquear admin ja e recusado na criacao).
  if (bloqueio && !usuario.eAdmin) throw new AppError(403, "Voce nao pode escrever no forum.");
  return { id: usuario.uuid, nome: usuario.nome, rgm: usuario.rgm, eAdmin: usuario.eAdmin };
}
