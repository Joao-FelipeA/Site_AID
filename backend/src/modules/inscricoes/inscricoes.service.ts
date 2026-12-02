import { DiaSemana, HorarioRobotica, Prisma, StatusInscricao } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
import { env } from "../../config/env";
import { gerarSenhaTemporaria, hashSenha } from "../../lib/senha";
import { alocarDias } from "../../services/alocacaoDias";
import { alocarHorariosRobotica } from "../../services/alocacaoRobotica";
import { transacao } from "../planejamento/semestres.service";
import {
  dadosDoResultadoAlocacao,
  dadosDoResultadoRobotica,
  obterOcupacaoAtual,
  obterOcupacaoRoboticaAtual,
} from "../usuarios/usuarios.service";
import type { NovaInscricaoInput } from "./inscricoes.schema";

/** Teto de pendentes; objeto mutavel so para os testes poderem reduzi-lo. */
export const limitesInscricao = { maxPendentes: 500 };

const DIAS_RETENCAO_DECIDIDAS = 90;
const ENVIOS_POR_HORA = 30;

let limitadorEnvio = criarLimitador(ENVIOS_POR_HORA, 60 * 60 * 1000);

/** Zera os contadores por IP (uso em testes). */
export function reiniciarLimitadorInscricoes(): void {
  limitadorEnvio = criarLimitador(ENVIOS_POR_HORA, 60 * 60 * 1000);
}

/** Barra (429) o IP que ja usou os 30 envios da hora, sem contar. */
export function verificarEnvio(ip: string): void {
  limitadorEnvio.verificar(ip);
}

/** Conta um envio valido do IP; lanca 429 se passou de 30 na hora. */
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
    select: { rgm: true, arquivado: true, eAdmin: true },
  });
  // Conta de administrador nunca e reativada: conta como ativa.
  const porRgm = new Map(
    contas.map((c) => [c.rgm, c.arquivado && !c.eAdmin ? ("arquivada" as const) : ("ativa" as const)]),
  );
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

export interface InscricaoAprovada {
  uuid: string;
  nome: string;
  rgm: string;
  telefone: string;
  tipo: "criada" | "reativada";
  diaAula: DiaSemana | null;
  horarioRobotica: HorarioRobotica | null;
  avisoRobotica?: string;
  /** Existe so nesta resposta: nunca e gravada em claro nem registrada em log. */
  senhaTemporaria?: string;
}

export interface InscricaoIgnorada {
  uuid: string;
  motivo: "conta ativa" | "sem vaga" | "nao encontrada" | "ja decidida";
}

export interface ResultadoAprovacao {
  aprovadas: InscricaoAprovada[];
  ignoradas: InscricaoIgnorada[];
}

/** Pontos de troca para os testes simularem falha/corrida no meio da aprovacao. */
export const ganchosAprovacao: { antesDeCriarConta?: (rgm: string) => Promise<void> | void } = {};

// Serializa as aprovacoes: leituras de ocupacao e criacao de contas nao se cruzam entre lotes.
const TRAVA_APROVACAO = 7_301_002;
const TENTATIVAS_APROVACAO = 3;

const SEM_ROBOTICA = {
  interesseRobotica: false,
  horarioRoboticaPedido: null,
  horarioRobotica: null,
  origemHorarioRobotica: null,
};
const AVISO_ROBOTICA = "Sem vaga de robotica: aprovado sem robotica.";

const vazioParaNulo = (v: string): string | null => (v.trim() === "" ? null : v);

type SenhasPreparadas = Map<string, { senhaTemporaria: string; hash: string }>;

/**
 * Aprova inscricoes pela ordem de chegada, tudo numa transacao. Cria a conta
 * (senha temporaria), reativa a arquivada ou ignora (conta ativa, sem vaga,
 * inexistente, ja decidida). Os hashes saem antes da transacao (bcrypt e lento).
 */
export async function aprovar(uuids: string[]): Promise<ResultadoAprovacao> {
  await limparDecididasAntigas();
  const unicos = [...new Set(uuids)];

  const pendentes = await prisma.inscricao.findMany({
    where: { uuid: { in: unicos }, status: StatusInscricao.PENDENTE },
    select: { uuid: true, rgm: true },
  });
  const comConta = new Set(
    (await prisma.usuario.findMany({ where: { rgm: { in: pendentes.map((p) => p.rgm) } }, select: { rgm: true } })).map(
      (u) => u.rgm,
    ),
  );
  const senhas: SenhasPreparadas = new Map(
    await Promise.all(
      pendentes
        .filter((p) => !comConta.has(p.rgm))
        .map(async (p) => {
          const senhaTemporaria = gerarSenhaTemporaria();
          return [p.uuid, { senhaTemporaria, hash: await hashSenha(senhaTemporaria) }] as const;
        }),
    ),
  );

  for (let tentativa = 1; ; tentativa++) {
    try {
      return await transacao((tx) => aprovarNaTransacao(tx, unicos, senhas));
    } catch (e) {
      // Outra via criou o mesmo RGM no meio: refaz, e a segunda passada a ve como conta ativa.
      const corrida = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
      if (!corrida || tentativa >= TENTATIVAS_APROVACAO) throw e;
    }
  }
}

async function aprovarNaTransacao(
  tx: Prisma.TransactionClient,
  unicos: string[],
  senhas: SenhasPreparadas,
): Promise<ResultadoAprovacao> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRAVA_APROVACAO})`;

  const linhas = await tx.inscricao.findMany({
    where: { uuid: { in: unicos } },
    orderBy: [{ dtaCriacao: "asc" }, { uuid: "asc" }],
  });
  const achadas = new Set(linhas.map((l) => l.uuid));
  const aprovadas: InscricaoAprovada[] = [];
  const ignoradas: InscricaoIgnorada[] = unicos
    .filter((u) => !achadas.has(u))
    .map((uuid) => ({ uuid, motivo: "nao encontrada" as const }));

  const contas = new Map(
    (await tx.usuario.findMany({ where: { rgm: { in: linhas.map((l) => l.rgm) } } })).map((u) => [u.rgm, u]),
  );
  const ocupacaoDias = await obterOcupacaoAtual(tx);
  const ocupacaoRobotica = await obterOcupacaoRoboticaAtual(tx);

  for (const l of linhas) {
    if (l.status !== StatusInscricao.PENDENTE) {
      ignoradas.push({ uuid: l.uuid, motivo: "ja decidida" });
      continue;
    }
    const existente = contas.get(l.rgm);
    if (existente && (!existente.arquivado || existente.eAdmin)) {
      ignoradas.push({ uuid: l.uuid, motivo: "conta ativa" });
      continue;
    }

    const dia = alocarDias(
      [{ chave: l.uuid, diaPedido1: l.diaPedido1, diaPedido2: l.diaPedido2 }],
      ocupacaoDias,
      env.capacidadeMaximaPorDia,
    ).resultados[0];
    if (!dia.diaAula) {
      ignoradas.push({ uuid: l.uuid, motivo: "sem vaga" });
      continue;
    }

    let dadosRobotica: ReturnType<typeof dadosDoResultadoRobotica> | typeof SEM_ROBOTICA = SEM_ROBOTICA;
    let avisoRobotica: string | undefined;
    if (l.interesseRobotica && l.horarioRoboticaPedido) {
      const r = alocarHorariosRobotica(
        [{ chave: l.uuid, horarioPedido: l.horarioRoboticaPedido }],
        ocupacaoRobotica,
        env.capacidadeMaximaRobotica,
      ).resultados[0];
      if (r.horario) dadosRobotica = dadosDoResultadoRobotica(r);
      else avisoRobotica = AVISO_ROBOTICA;
    }

    // Reivindica a inscricao: quem perder a corrida ve count 0 e nao cria nada.
    const decidida = await tx.inscricao.updateMany({
      where: { uuid: l.uuid, status: StatusInscricao.PENDENTE },
      data: { status: StatusInscricao.APROVADA, dtaDecisao: new Date() },
    });
    if (decidida.count === 0) {
      ignoradas.push({ uuid: l.uuid, motivo: "ja decidida" });
      continue;
    }

    const dadosAlocacao = { ...dadosDoResultadoAlocacao(dia), ...dadosRobotica };
    let usuarioUuid: string;
    let senhaTemporaria: string | undefined;
    if (existente) {
      await tx.usuario.update({
        where: { uuid: existente.uuid },
        data: {
          ...dadosAlocacao,
          arquivado: false,
          arquivadoEm: null,
          faltasDesde: new Date(),
          // So preenche o que esta vazio: o que a conta ja tem prevalece.
          ...(!existente.telefone && l.telefone ? { telefone: l.telefone } : {}),
          ...(!existente.email && l.email ? { email: l.email } : {}),
          ...(!existente.curso && l.curso ? { curso: l.curso } : {}),
          ...(!existente.periodo && l.periodo ? { periodo: l.periodo } : {}),
        },
      });
      usuarioUuid = existente.uuid;
    } else {
      let senha = senhas.get(l.uuid);
      if (!senha) {
        const temporaria = gerarSenhaTemporaria();
        senha = { senhaTemporaria: temporaria, hash: await hashSenha(temporaria) };
      }
      await ganchosAprovacao.antesDeCriarConta?.(l.rgm);
      const criado = await tx.usuario.create({
        data: {
          nome: l.nome,
          rgm: l.rgm,
          senha: senha.hash,
          senhaAlterada: false,
          telefone: vazioParaNulo(l.telefone),
          email: vazioParaNulo(l.email),
          curso: vazioParaNulo(l.curso),
          periodo: vazioParaNulo(l.periodo),
          ...dadosAlocacao,
        },
      });
      usuarioUuid = criado.uuid;
      senhaTemporaria = senha.senhaTemporaria;
    }
    await tx.inscricao.update({ where: { uuid: l.uuid }, data: { usuarioUuid } });

    ocupacaoDias[dia.diaAula] += 1;
    const horario = dadosRobotica.horarioRobotica;
    if (horario) ocupacaoRobotica[horario] += 1;

    aprovadas.push({
      uuid: l.uuid,
      nome: l.nome,
      rgm: l.rgm,
      telefone: l.telefone,
      tipo: existente ? "reativada" : "criada",
      diaAula: dia.diaAula,
      horarioRobotica: horario,
      ...(avisoRobotica ? { avisoRobotica } : {}),
      ...(senhaTemporaria ? { senhaTemporaria } : {}),
    });
  }

  return { aprovadas, ignoradas };
}
