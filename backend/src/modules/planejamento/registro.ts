import { Prisma } from "@prisma/client";

/** Anota uma alteracao no historico do planejamento. */
export function registrar(tx: Prisma.TransactionClient, entidade: string, mensagem: string, aulaId?: number) {
  return tx.planRegistro.create({ data: { entidade, mensagem, aulaId } });
}
