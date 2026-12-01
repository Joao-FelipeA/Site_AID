import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { planejarCurso } from "./calendario";
import { cursoSchema, itemSchema, semestreSchema } from "./planejamento.schema";
import { registrar } from "./registro";

export type Tx = Prisma.TransactionClient;

/** O recalculo faz varias consultas: o limite padrao de 5s do Prisma e curto pra banco remoto. */
export const transacao = <T>(fn: (tx: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 30_000, maxWait: 10_000 });

export interface Sincronizacao {
  criadas: number;
  movidas: number;
  removidas: number;
  alemDoFim: number;
  ultimaData: string | null;
}

const vazia = (): Sincronizacao => ({ criadas: 0, movidas: 0, removidas: 0, alemDoFim: 0, ultimaData: null });

export async function sincronizarCurso(tx: Tx, cursoId: number): Promise<Sincronizacao> {
  const curso = await tx.planCurso.findUniqueOrThrow({ where: { id: cursoId }, include: { semestre: true } });
  const turmas = await tx.planHorario.findMany({ where: { id: { in: curso.horarioIds } } });

  const plano = planejarCurso({
    inicio: curso.inicio ?? curso.semestre.inicio,
    horarios: turmas,
    itens: await tx.planItem.findMany({ where: { cursoId, ativo: true }, orderBy: [{ ordem: "asc" }, { id: "asc" }] }),
    existentes: await tx.planAula.findMany({ where: { cursoId, itemId: { not: null } }, orderBy: { id: "asc" } }),
    bloqueadas: new Set((await tx.planDataBloqueada.findMany()).map((d) => d.data)),
  });

  if (plano.criar.length) {
    await tx.planAula.createMany({ data: plano.criar.map((a) => ({ ...a, cursoId })) });
  }
  for (const { id, dados } of plano.atualizar) await tx.planAula.update({ where: { id }, data: dados });
  if (plano.remover.length) await tx.planAula.deleteMany({ where: { id: { in: plano.remover } } });

  const resultado: Sincronizacao = {
    criadas: plano.criar.length,
    movidas: plano.movidas,
    removidas: plano.remover.length,
    alemDoFim: plano.datas.filter((d) => curso.semestre.fim && d > curso.semestre.fim).length,
    ultimaData: [...plano.datas].sort().at(-1) ?? null,
  };
  if (resultado.criadas || resultado.movidas || resultado.removidas) {
    await registrar(
      tx,
      "semestre",
      `Calendario de "${curso.nome}" (${curso.semestre.nome}): ${resultado.criadas} criada(s), ${resultado.movidas} remarcada(s), ${resultado.removidas} removida(s)`,
    );
  }
  return resultado;
}

async function sincronizarVarios(tx: Tx, where: Prisma.PlanCursoWhereInput): Promise<Sincronizacao> {
  const total = vazia();
  for (const { id } of await tx.planCurso.findMany({ where, select: { id: true } })) {
    const s = await sincronizarCurso(tx, id);
    total.criadas += s.criadas;
    total.movidas += s.movidas;
    total.removidas += s.removidas;
    total.alemDoFim += s.alemDoFim;
    if (s.ultimaData && (!total.ultimaData || s.ultimaData > total.ultimaData)) total.ultimaData = s.ultimaData;
  }
  return total;
}

export const sincronizarTodos = (tx: Tx) => sincronizarVarios(tx, {});

async function exigirSemestreUnico(ano: number, periodo: number, excetoId?: number) {
  const repetido = await prisma.planSemestre.findFirst({
    where: { ano, periodo, ...(excetoId ? { id: { not: excetoId } } : {}) },
  });
  if (repetido) throw new AppError(400, `O semestre ${repetido.nome} ja existe.`);
}

export async function criarSemestre(dados: z.infer<typeof semestreSchema>) {
  await exigirSemestreUnico(dados.ano, dados.periodo);
  return transacao(async (tx) => {
    const semestre = await tx.planSemestre.create({
      data: { ...dados, nome: dados.nome || `${dados.ano}.${dados.periodo}` },
    });
    await registrar(tx, "semestre", `Semestre ${semestre.nome} criado`);
    return { id: semestre.id };
  });
}

export async function atualizarSemestre(id: number, dados: Partial<z.infer<typeof semestreSchema>>) {
  const atual = await prisma.planSemestre.findUniqueOrThrow({ where: { id } });
  const ano = dados.ano ?? atual.ano;
  const periodo = dados.periodo ?? atual.periodo;
  await exigirSemestreUnico(ano, periodo, id);
  return transacao(async (tx) => {
    await tx.planSemestre.update({
      where: { id },
      data: { ...dados, nome: dados.nome === "" ? `${ano}.${periodo}` : dados.nome },
    });
    return { id, sincronizacao: await sincronizarVarios(tx, { semestreId: id }) };
  });
}

/** Aulas ainda planejadas saem junto; as demais ficam como historico. */
export async function removerSemestre(id: number) {
  const semestre = await prisma.planSemestre.findUniqueOrThrow({ where: { id } });
  return transacao(async (tx) => {
    const aulas = await tx.planAula.deleteMany({
      where: { curso: { semestreId: id }, itemId: { not: null }, status: "planejada" },
    });
    await tx.planSemestre.delete({ where: { id } });
    await registrar(tx, "semestre", `Semestre ${semestre.nome} excluido (${aulas.count} aulas planejadas removidas)`);
    return { aulasRemovidas: aulas.count };
  });
}

async function inserirItens(tx: Tx, cursoId: number, itens: z.infer<typeof itemSchema>[]) {
  const total = await tx.planItem.count({ where: { cursoId } });
  await tx.planItem.createMany({ data: itens.map((item, i) => ({ ...item, cursoId, ordem: total + i })) });
}

async function copiarItens(tx: Tx, deCursoId: number, paraCursoId: number) {
  const origem = await tx.planItem.findMany({ where: { cursoId: deCursoId }, orderBy: [{ ordem: "asc" }, { id: "asc" }] });
  if (!origem.length) throw new AppError(400, "O curso escolhido nao tem aulas no plano.");
  await inserirItens(
    tx,
    paraCursoId,
    origem.map(({ id: _id, cursoId: _cursoId, ordem: _ordem, ...item }) => item as z.infer<typeof itemSchema>),
  );
}

export function criarCurso({ copiarDe, ...dados }: z.infer<typeof cursoSchema>) {
  return transacao(async (tx) => {
    await tx.planSemestre.findUniqueOrThrow({ where: { id: dados.semestreId } });
    const ordem = await tx.planCurso.count({ where: { semestreId: dados.semestreId } });
    const curso = await tx.planCurso.create({ data: { ...dados, horarioIds: dados.horarioIds ?? [], ordem } });
    if (copiarDe) await copiarItens(tx, copiarDe, curso.id);
    return { id: curso.id, sincronizacao: await sincronizarCurso(tx, curso.id) };
  });
}

export function atualizarCurso(id: number, dados: Partial<z.infer<typeof cursoSchema>>) {
  const { semestreId: _semestreId, copiarDe: _copiarDe, ...resto } = dados;
  return transacao(async (tx) => {
    await tx.planCurso.update({ where: { id }, data: resto });
    return { id, sincronizacao: await sincronizarCurso(tx, id) };
  });
}

export function removerCurso(id: number) {
  return transacao(async (tx) => {
    const curso = await tx.planCurso.findUniqueOrThrow({ where: { id } });
    const aulas = await tx.planAula.deleteMany({ where: { cursoId: id, itemId: { not: null }, status: "planejada" } });
    await tx.planCurso.delete({ where: { id } });
    await registrar(tx, "semestre", `Curso "${curso.nome}" removido`);
    return { aulasRemovidas: aulas.count };
  });
}

export function adicionarItens(cursoId: number, itens: z.infer<typeof itemSchema>[]) {
  return transacao(async (tx) => {
    await tx.planCurso.findUniqueOrThrow({ where: { id: cursoId } });
    await inserirItens(tx, cursoId, itens);
    return { sincronizacao: await sincronizarCurso(tx, cursoId) };
  });
}

export function copiarPlano(cursoId: number, deCursoId: number) {
  return transacao(async (tx) => {
    await tx.planCurso.findUniqueOrThrow({ where: { id: cursoId } });
    await copiarItens(tx, deCursoId, cursoId);
    return { sincronizacao: await sincronizarCurso(tx, cursoId) };
  });
}

export function reordenarItens(cursoId: number, ids: number[]) {
  return transacao(async (tx) => {
    const itens = await tx.planItem.findMany({ where: { cursoId }, orderBy: [{ ordem: "asc" }, { id: "asc" }] });
    const proprios = new Set(itens.map((i) => i.id));
    const lista = [...new Set(ids)].filter((x) => proprios.has(x));
    lista.push(...itens.map((i) => i.id).filter((x) => !lista.includes(x)));
    for (const [ordem, id] of lista.entries()) await tx.planItem.update({ where: { id }, data: { ordem } });
    return { sincronizacao: await sincronizarCurso(tx, cursoId) };
  });
}

export function atualizarItem(id: number, dados: Partial<z.infer<typeof itemSchema>>) {
  return transacao(async (tx) => {
    const item = await tx.planItem.update({ where: { id }, data: dados });
    return { id, sincronizacao: await sincronizarCurso(tx, item.cursoId) };
  });
}

export function removerItem(id: number) {
  return transacao(async (tx) => {
    const item = await tx.planItem.findUniqueOrThrow({ where: { id } });
    await tx.planAula.deleteMany({ where: { itemId: id, status: "planejada" } });
    await tx.planItem.delete({ where: { id } });
    return { sincronizacao: await sincronizarCurso(tx, item.cursoId) };
  });
}
