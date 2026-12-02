import { Prisma, StatusInscricao } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
import type { NovaInscricaoInput } from "./inscricoes.schema";

/** Teto de pendentes; objeto mutavel so para os testes poderem reduzi-lo. */
export const limitesInscricao = { maxPendentes: 500 };

const DIAS_RETENCAO_DECIDIDAS = 90;
const ENVIOS_POR_HORA = 10;

let limitadorEnvio = criarLimitador(ENVIOS_POR_HORA, 60 * 60 * 1000);

/** Zera os contadores por IP (uso em testes). */
export function reiniciarLimitadorInscricoes(): void {
  limitadorEnvio = criarLimitador(ENVIOS_POR_HORA, 60 * 60 * 1000);
}

/** Barra (429) o IP que ja usou os 10 envios da hora, sem contar. */
export function verificarEnvio(ip: string): void {
  limitadorEnvio.verificar(ip);
}

/** Conta um envio valido do IP; lanca 429 se passou de 10 na hora. */
export function consumirEnvio(ip: string): void {
  limitadorEnvio.consumir(ip);
}

export async function inscricoesAbertas(): Promise<boolean> {
  // A migracao cria a linha 1; rotas publicas nunca escrevem.
  const c = await prisma.configuracaoInscricao.findUnique({ where: { id: 1 } });
  return c?.aberta ?? false;
}

export async function definirAbertas(aberta: boolean): Promise<boolean> {
  const c = await prisma.configuracaoInscricao.upsert({
    where: { id: 1 },
    update: { aberta },
    create: { id: 1, aberta },
  });
  return c.aberta;
}

/** Qualquer valor presente e nao vazio na isca denuncia robo, seja qual for o tipo. */
function iscaPreenchida(site: unknown): boolean {
  if (site === undefined || site === null || site === false) return false;
  return typeof site === "string" ? site.trim() !== "" : true;
}

/**
 * Registra o pedido. Quando valido e aberto, o chamador responde sempre o mesmo
 * 201: duplicata pendente, conta existente (ativa ou arquivada) e isca nao
 * criam nada e nada revelam. As mesmas leituras rodam em todos os casos.
 */
export async function receberInscricao(dados: NovaInscricaoInput): Promise<void> {
  const [aberta, pendentes, conta, duplicata] = await Promise.all([
    inscricoesAbertas(),
    prisma.inscricao.count({ where: { status: StatusInscricao.PENDENTE } }),
    prisma.usuario.findUnique({ where: { rgm: dados.rgm }, select: { uuid: true } }),
    prisma.inscricao.findFirst({
      where: { rgm: dados.rgm, status: StatusInscricao.PENDENTE },
      select: { uuid: true },
    }),
  ]);
  if (!aberta) throw new AppError(409, "As inscricoes estao fechadas.");
  if (pendentes >= limitesInscricao.maxPendentes) {
    throw new AppError(503, "Inscricoes temporariamente indisponiveis.");
  }
  if (iscaPreenchida(dados.site) || conta || duplicata) return;

  try {
    await prisma.inscricao.create({
      data: {
        nome: dados.nome,
        rgm: dados.rgm,
        telefone: dados.telefone,
        email: dados.email ?? "",
        curso: dados.curso ?? "",
        periodo: dados.periodo ?? "",
        diaPedido1: dados.diaPedido1,
        diaPedido2: dados.diaPedido2,
        interesseRobotica: dados.interesseRobotica,
        horarioRoboticaPedido: dados.interesseRobotica ? dados.horarioRoboticaPedido : null,
      },
    });
  } catch (e) {
    // Corrida: outra requisicao do mesmo RGM gravou antes (indice unico parcial).
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return;
    throw e;
  }
}

/** Apaga decididas ha mais de 90 dias. Devolve quantas. */
export async function limparDecididasAntigas(agora: Date = new Date()): Promise<number> {
  const limite = new Date(agora.getTime() - DIAS_RETENCAO_DECIDIDAS * 24 * 60 * 60 * 1000);
  const r = await prisma.inscricao.deleteMany({
    where: {
      status: { in: [StatusInscricao.APROVADA, StatusInscricao.RECUSADA] },
      dtaDecisao: { lt: limite },
    },
  });
  return r.count;
}

export async function listar(status: StatusInscricao) {
  await limparDecididasAntigas();
  const linhas = await prisma.inscricao.findMany({ where: { status }, orderBy: { dtaCriacao: "asc" } });
  // Uma unica consulta para todas as contas citadas (sem N+1).
  const contas = await prisma.usuario.findMany({
    where: { rgm: { in: linhas.map((l) => l.rgm) } },
    select: { rgm: true, arquivado: true },
  });
  const porRgm = new Map(contas.map((c) => [c.rgm, c.arquivado ? ("arquivada" as const) : ("ativa" as const)]));
  return linhas.map((l) => ({
    uuid: l.uuid,
    nome: l.nome,
    rgm: l.rgm,
    telefone: l.telefone,
    email: l.email,
    curso: l.curso,
    periodo: l.periodo,
    diaPedido1: l.diaPedido1,
    diaPedido2: l.diaPedido2,
    interesseRobotica: l.interesseRobotica,
    horarioRoboticaPedido: l.horarioRoboticaPedido,
    status: l.status,
    dtaCriacao: l.dtaCriacao,
    dtaDecisao: l.dtaDecisao,
    contaExistente: porRgm.get(l.rgm) ?? null,
  }));
}

export async function recusar(uuids: string[]): Promise<number> {
  const r = await prisma.inscricao.updateMany({
    where: { uuid: { in: uuids }, status: StatusInscricao.PENDENTE },
    data: { status: StatusInscricao.RECUSADA, dtaDecisao: new Date() },
  });
  return r.count;
}

export async function excluir(uuid: string): Promise<void> {
  const r = await prisma.inscricao.deleteMany({ where: { uuid } });
  if (r.count === 0) throw new AppError(404, "Inscricao nao encontrada.");
}
