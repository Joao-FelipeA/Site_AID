import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
import { splitMateriais } from "../../utils/materiais";
import { CriarDoacaoInput, AtualizarDoacaoInput } from "./doacoes.schema";
import { lerArquivo, removerArquivo, salvarArquivo } from "../planejamento/armazenamento";
import { MAXIMO_FOTOS, novaChaveDeDoacao, processarFotoDeDoacao } from "./foto";

/** A chave do arquivo nunca sai do servidor. */
const COM_ANEXOS = {
  materiais: true,
  fotos: { select: { uuid: true }, orderBy: { dtaCriacao: "asc" as const } },
};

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
  return prisma.doacao.findMany({ include: COM_ANEXOS, orderBy: { dtaCriacao: "desc" } });
}

export function obterDoacao(uuid: string) {
  return prisma.doacao.findUniqueOrThrow({ where: { uuid }, include: COM_ANEXOS });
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
  return prisma.doacao.update({ where: { uuid }, data: input, include: COM_ANEXOS });
}

export async function deletarDoacao(uuid: string) {
  const fotos = await prisma.doacaoFoto.findMany({ where: { doacaoUuid: uuid }, select: { chave: true } });
  await prisma.doacao.delete({ where: { uuid } });
  await Promise.all(fotos.map((f) => removerArquivo(f.chave)));
}

const limiteDeFotos = () => new AppError(409, `Cada doacao aceita no maximo ${MAXIMO_FOTOS} fotos.`);

export async function adicionarFoto(doacaoUuid: string, bytes: Buffer) {
  await prisma.doacao.findUniqueOrThrow({ where: { uuid: doacaoUuid }, select: { uuid: true } });
  if ((await prisma.doacaoFoto.count({ where: { doacaoUuid } })) >= MAXIMO_FOTOS) throw limiteDeFotos();

  const conteudo = await processarFotoDeDoacao(bytes);
  const chave = novaChaveDeDoacao();
  await salvarArquivo(chave, conteudo);
  try {
    return await prisma.$transaction(async (tx) => {
      // Trava a doacao: envios em paralelo nao passam do limite.
      await tx.$queryRaw`SELECT uuid FROM doacao WHERE uuid = ${doacaoUuid} FOR UPDATE`;
      if ((await tx.doacaoFoto.count({ where: { doacaoUuid } })) >= MAXIMO_FOTOS) throw limiteDeFotos();
      return tx.doacaoFoto.create({ data: { doacaoUuid, chave }, select: { uuid: true } });
    });
  } catch (erro) {
    await removerArquivo(chave);
    throw erro;
  }
}

async function acharFoto(doacaoUuid: string, uuid: string) {
  const foto = await prisma.doacaoFoto.findFirst({ where: { uuid, doacaoUuid } });
  if (!foto) throw new AppError(404, "Foto nao encontrada.");
  return foto;
}

export async function lerFoto(doacaoUuid: string, uuid: string): Promise<Buffer> {
  return lerArquivo((await acharFoto(doacaoUuid, uuid)).chave);
}

export async function removerFoto(doacaoUuid: string, uuid: string): Promise<void> {
  const foto = await acharFoto(doacaoUuid, uuid);
  await prisma.doacaoFoto.delete({ where: { uuid: foto.uuid } });
  await removerArquivo(foto.chave);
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
