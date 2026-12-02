import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
import { splitMateriais } from "../../utils/materiais";
import { CriarDoacaoInput, AtualizarDoacaoInput } from "./doacoes.schema";

const ENVIOS_POR_HORA = 20;
let limitadorEnvio = criarLimitador(ENVIOS_POR_HORA, 60 * 60 * 1000);

/** Zera os contadores por IP (uso em testes). */
export function reiniciarLimitadorDoacoes(): void {
  limitadorEnvio = criarLimitador(ENVIOS_POR_HORA, 60 * 60 * 1000);
}

/** Barra (429) o IP que ja usou os envios da hora, sem contar. */
export function verificarEnvio(ip: string): void {
  limitadorEnvio.verificar(ip);
}

/** Conta um envio valido do IP. */
export function consumirEnvio(ip: string): void {
  limitadorEnvio.consumir(ip);
}

export function listarDoacoes() {
  return prisma.doacao.findMany({ include: { materiais: true }, orderBy: { dtaCriacao: "desc" } });
}

export function obterDoacao(uuid: string) {
  return prisma.doacao.findUniqueOrThrow({ where: { uuid }, include: { materiais: true } });
}

export function criarDoacao(input: CriarDoacaoInput) {
  const materiais = input.materiais.flatMap(splitMateriais);

  return prisma.doacao.create({
    data: {
      nome: input.nome,
      // `contato` segue preenchido para o resto do sistema: o telefone, nas novas.
      contato: (input.telefone ?? input.contato) as string,
      telefone: input.telefone ?? null,
      email: input.email ?? null,
      materiais: { create: materiais.map((materialDoado) => ({ materialDoado })) },
    },
    include: { materiais: true },
  });
}

export function atualizarDoacao(uuid: string, input: AtualizarDoacaoInput) {
  return prisma.doacao.update({ where: { uuid }, data: input, include: { materiais: true } });
}

export function deletarDoacao(uuid: string) {
  return prisma.doacao.delete({ where: { uuid } });
}

export function adicionarMaterial(doacaoUuid: string, materialDoadoTexto: string) {
  const materiais = splitMateriais(materialDoadoTexto);
  if (materiais.length === 0) {
    throw new AppError(400, "Informe ao menos um material valido.");
  }

  return prisma.$transaction(
    materiais.map((materialDoado) => prisma.materialDoado.create({ data: { doacaoUuid, materialDoado } })),
  );
}

export function removerMaterial(materialUuid: string) {
  return prisma.materialDoado.delete({ where: { uuid: materialUuid } });
}
