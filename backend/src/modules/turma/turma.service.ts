import {
  DiaSemana,
  HorarioRobotica,
  OrigemDiaAula,
  OrigemHorarioRobotica,
  Prisma,
  TurmaCandidato,
  Usuario,
} from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { env } from "../../config/env";
import { ORDEM_DIAS_SEMANA } from "../../utils/diasSemana";
import { HORARIO_ROBOTICA } from "../../utils/horarioRobotica";
import { transacao, Tx } from "../planejamento/semestres.service";
import {
  contatosSoNoVazio,
  dadosDeReativacao,
  dadosDoResultadoAlocacao,
  dadosDoResultadoRobotica,
  prepararSenhaTemporaria,
  SEM_ROBOTICA,
} from "../usuarios/usuarios.service";
import { lerPlanilha, LinhaPlanilha } from "./excel";
import type { AtualizarCandidatoInput } from "./turma.schema";

// Serializa quem mexe na selecao aberta (dois admins ao mesmo tempo).
const TRAVA_TURMA = 7_301_003;

function comTrava<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return transacao(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRAVA_TURMA})`;
    return fn(tx);
  });
}

/** Zeros a esquerda se perdem no Excel: "007" e "7" podem ser a mesma pessoa. */
const semZeros = (rgm: string) => rgm.replace(/^0+/, "");

function porChave<T>(itens: T[], rgmDe: (item: T) => string): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const item of itens) {
    const chave = semZeros(rgmDe(item));
    mapa.set(chave, [...(mapa.get(chave) ?? []), item]);
  }
  return mapa;
}

type Conta = "ativa" | "arquivada" | "admin" | "ambigua" | null;

interface Vinculo {
  conta: Conta;
  /** Conta que a confirmacao vai atualizar; null para conta nova ou pessoa ignorada. */
  usuario: Usuario | null;
  /** Preenchido quando a selecao nao mexe nessa pessoa. */
  ignorar?: string;
}

const MOTIVO_ADMIN = "conta de administrador";
const MOTIVO_VARIAS_CONTAS = "mais de uma conta com esse RGM, mudando so os zeros a esquerda";
const MOTIVO_MESMA_CONTA = "outro candidato corresponde a mesma conta";

const ambigua = (ignorar: string): Vinculo => ({ conta: "ambigua", usuario: null, ignorar });

function vinculoCom(usuario: Usuario): Vinculo {
  if (usuario.eAdmin) return { conta: "admin", usuario: null, ignorar: MOTIVO_ADMIN };
  return { conta: usuario.arquivado ? "arquivada" : "ativa", usuario };
}

/**
 * Conta de cada candidato (por uuid): RGM igual ou, na falta, a unica conta que
 * so difere por zeros a esquerda. Duas contas parecidas, ou uma conta disputada
 * por mais de um candidato, deixam a pessoa de fora. Com `travar`, as linhas das
 * contas ficam presas ate o fim da transacao.
 */
async function vincularContas(client: Tx, candidatos: TurmaCandidato[], travar = false) {
  const chaves = candidatos.map((c) => semZeros(c.rgm));
  const sql = Prisma.sql`SELECT uuid FROM usuario WHERE ltrim(rgm, '0') = ANY(${chaves}::text[]) ORDER BY uuid`;
  const achados = await client.$queryRaw<{ uuid: string }[]>(travar ? Prisma.sql`${sql} FOR UPDATE` : sql);
  const usuarios = await client.usuario.findMany({ where: { uuid: { in: achados.map((a) => a.uuid) } } });

  const exatos = new Map(usuarios.map((u) => [u.rgm, u]));
  const parecidos = porChave(usuarios, (u) => u.rgm);
  const comDono = new Set(candidatos.map((c) => exatos.get(c.rgm)?.uuid));
  const vinculos = new Map<string, Vinculo>();
  const porSemelhanca: { candidato: TurmaCandidato; usuario: Usuario }[] = [];

  for (const candidato of candidatos) {
    const exato = exatos.get(candidato.rgm);
    const lista = parecidos.get(semZeros(candidato.rgm)) ?? [];
    if (exato) vinculos.set(candidato.uuid, vinculoCom(exato));
    else if (lista.length === 0) vinculos.set(candidato.uuid, { conta: null, usuario: null });
    else if (lista.length > 1) vinculos.set(candidato.uuid, ambigua(MOTIVO_VARIAS_CONTAS));
    else if (comDono.has(lista[0].uuid)) vinculos.set(candidato.uuid, ambigua(MOTIVO_MESMA_CONTA));
    else porSemelhanca.push({ candidato, usuario: lista[0] });
  }

  // Ausente nao disputa a conta com quem esta presente.
  for (const { candidato, usuario } of porSemelhanca) {
    const disputada = porSemelhanca.some(
      (o) => o.candidato !== candidato && o.candidato.presente && o.usuario.uuid === usuario.uuid,
    );
    vinculos.set(candidato.uuid, disputada ? ambigua(MOTIVO_MESMA_CONTA) : vinculoCom(usuario));
  }
  return vinculos;
}

type Vinculos = Awaited<ReturnType<typeof vincularContas>>;

/** Presentes que a distribuicao e a confirmacao tratam, na ordem recebida. */
const elegiveis = (candidatos: TurmaCandidato[], vinculos: Vinculos) =>
  candidatos.filter((c) => c.presente && !vinculos.get(c.uuid)!.ignorar);

/** A conta ativa que a selecao vai atualizar, se houver. */
const contaAtivaDe = ({ usuario }: Vinculo) => (usuario && !usuario.arquivado ? usuario : null);

/**
 * Horario de robotica com que a pessoa sai da selecao. Conta ativa sem robotica
 * marcada fica como esta; com robotica marcada, quem ja esta nas 15h continua
 * com a vaga mesmo antes de o horario ser preenchido.
 */
function roboticaDe(c: TurmaCandidato, vinculo: Vinculo): HorarioRobotica | null {
  const atual = contaAtivaDe(vinculo)?.horarioRobotica ?? null;
  if (!c.robotica) return atual;
  return c.horarioRobotica ?? (atual === HORARIO_ROBOTICA ? atual : null);
}

function paraResposta(c: TurmaCandidato, vinculo: Vinculo) {
  const { selecaoId: _selecaoId, ...campos } = c;
  return { ...campos, conta: vinculo.conta, contaRobotica: contaAtivaDe(vinculo)?.horarioRobotica ?? null };
}

/**
 * Vagas de cada dia e da robotica das 15h: alunos ativos mais os presentes da
 * selecao. O aluno ativo que esta presente na selecao conta uma vez so: pelo dia
 * marcado nela e pela robotica de `roboticaDe`. Quem a selecao ignora nao entra.
 */
async function calcularVagas(client: Tx, candidatos: TurmaCandidato[], vinculos: Vinculos) {
  const presentes = elegiveis(candidatos, vinculos);
  const naSelecao = presentes.flatMap((c) => vinculos.get(c.uuid)!.usuario?.uuid ?? []);
  const ativos = await client.usuario.findMany({
    where: { arquivado: false, uuid: { notIn: naSelecao } },
    select: { diaAula: true, horarioRobotica: true },
  });
  const daSelecao = presentes.map((c) => ({
    diaAula: c.diaAula,
    horarioRobotica: roboticaDe(c, vinculos.get(c.uuid)!),
  }));
  const ocupantes = [...ativos, ...daSelecao];
  const noDia = (dia: DiaSemana) => ({
    usadas: ocupantes.filter((o) => o.diaAula === dia).length,
    limite: env.capacidadeMaximaPorDia,
  });
  return {
    dias: Object.fromEntries(ORDEM_DIAS_SEMANA.map((d) => [d, noDia(d)])),
    robotica: {
      usadas: ocupantes.filter((o) => o.horarioRobotica === HORARIO_ROBOTICA).length,
      limite: env.capacidadeMaximaRobotica,
    },
  };
}

export async function obterSelecao() {
  const selecao = await prisma.turmaSelecao.findFirst({
    include: { candidatos: { orderBy: { ordem: "asc" } } },
  });
  const candidatos = selecao?.candidatos ?? [];
  const vinculos = await vincularContas(prisma, candidatos);
  return {
    selecao: selecao && {
      id: selecao.id,
      criadaEm: selecao.criadaEm,
      reuniaoEnviada: selecao.reuniaoEnviada,
      checkinAberto: selecao.checkinAberto,
      linkGrupo: selecao.linkGrupo,
    },
    candidatos: candidatos.map((c) => paraResposta(c, vinculos.get(c.uuid)!)),
    vagas: await calcularVagas(prisma, candidatos, vinculos),
  };
}

function dadosDaLinha(l: LinhaPlanilha, ordem: number) {
  const { linha: _linha, ...campos } = l;
  return { ...campos, ordem };
}

const JA_ABERTA = "Ja existe uma selecao aberta. Conclua ou descarte antes de comecar outra.";

export async function criarSelecao(bytes: Buffer) {
  const { linhas, problemas } = await lerPlanilha(bytes);
  await comTrava(async (tx) => {
    if (await tx.turmaSelecao.findFirst({ select: { id: true } })) throw new AppError(409, JA_ABERTA);
    // Sem ninguem valido, nao abre selecao: a equipe corrige o arquivo e envia de novo.
    if (linhas.length === 0) return;
    await tx.turmaSelecao.create({
      data: { candidatos: { createMany: { data: linhas.map((l, i) => dadosDaLinha(l, i + 1)) } } },
    });
  });
  return { lidos: linhas.length, problemas };
}

const SEM_SELECAO = "Nenhuma selecao aberta.";

/**
 * Para cada linha da reuniao, o candidato que e a mesma pessoa: RGM igual ou, se
 * houver um unico candidato e uma unica linha, RGM que so difere por zeros a esquerda.
 */
function casarPorRgm<C extends { rgm: string }>(linhas: LinhaPlanilha[], candidatos: C[]) {
  const exatos = new Map(candidatos.map((c) => [c.rgm, c]));
  const linhasPorChave = porChave(linhas, (l) => l.rgm);
  const candidatosPorChave = porChave(candidatos, (c) => c.rgm);
  return linhas.map((linha) => {
    const chave = semZeros(linha.rgm);
    const parecidos = candidatosPorChave.get(chave) ?? [];
    const unico = parecidos.length === 1 && linhasPorChave.get(chave)!.length === 1;
    return { linha, candidato: exatos.get(linha.rgm) ?? (unico ? parecidos[0] : undefined) };
  });
}

/**
 * Presenca pela lista da reuniao (cruzada pelo RGM): vale a ultima lista enviada.
 * Nao toca nos dias ja preenchidos nem nos dados de quem ja era candidato, exceto
 * o RGM que ganha os zeros a esquerda vindos desta lista.
 */
export async function registrarReuniao(bytes: Buffer) {
  const { linhas, problemas } = await lerPlanilha(bytes);
  return comTrava(async (tx) => {
    const selecao = await tx.turmaSelecao.findFirst({
      include: { candidatos: { select: { uuid: true, rgm: true, ordem: true } } },
    });
    if (!selecao) throw new AppError(404, SEM_SELECAO);
    if (linhas.length === 0) throw new AppError(400, "Nenhuma linha valida na planilha da reuniao.");

    const casadas = casarPorRgm(linhas, selecao.candidatos);
    const rgms: string[] = [];
    for (const { linha, candidato } of casadas) {
      if (!candidato) continue;
      const maior = linha.rgm.length > candidato.rgm.length ? linha.rgm : candidato.rgm;
      if (maior !== candidato.rgm) {
        await tx.turmaCandidato.update({ where: { uuid: candidato.uuid }, data: { rgm: maior } });
      }
      rgms.push(maior);
    }
    const novos = casadas.filter((c) => !c.candidato).map((c) => c.linha);
    const ultimaOrdem = selecao.candidatos.reduce((maior, c) => Math.max(maior, c.ordem), 0);

    const daSelecao: Prisma.TurmaCandidatoWhereInput = { selecaoId: selecao.id };
    await tx.turmaCandidato.updateMany({ where: { ...daSelecao, rgm: { in: rgms } }, data: { presente: true } });
    await tx.turmaCandidato.updateMany({ where: { ...daSelecao, rgm: { notIn: rgms } }, data: { presente: false } });
    await tx.turmaCandidato.createMany({
      data: novos.map((l, i) => ({
        ...dadosDaLinha(l, ultimaOrdem + i + 1),
        selecaoId: selecao.id,
        presente: true,
        soNaReuniao: true,
      })),
    });
    await tx.turmaSelecao.update({ where: { id: selecao.id }, data: { reuniaoEnviada: true } });

    return {
      presentes: await tx.turmaCandidato.count({ where: { ...daSelecao, presente: true } }),
      faltaram: await tx.turmaCandidato.count({ where: { ...daSelecao, presente: false } }),
      novos: novos.length,
      problemas,
    };
  });
}

export async function atualizarCandidato(uuid: string, input: AtualizarCandidatoInput) {
  return comTrava(async (tx) => {
    const atual = await tx.turmaCandidato.findUnique({ where: { uuid } });
    if (!atual) throw new AppError(404, "Candidato nao encontrado.");

    const final = { ...atual, ...input };
    if (final.diaPedido1 && final.diaPedido1 === final.diaPedido2) {
      throw new AppError(400, "A 1a e a 2a opcao de dia devem ser diferentes.");
    }
    if (input.horarioRobotica && !final.robotica) {
      throw new AppError(400, "Marque a robotica antes de escolher o horario.");
    }

    const data: Prisma.TurmaCandidatoUpdateInput = { ...input };
    if (!final.robotica) data.horarioRobotica = null;
    // Trocar uma opcao desfaz o dia ja distribuido (a menos que venha um novo junto).
    const mudouOpcao = final.diaPedido1 !== atual.diaPedido1 || final.diaPedido2 !== atual.diaPedido2;
    if (mudouOpcao && input.diaAula === undefined) data.diaAula = null;

    const salvo = await tx.turmaCandidato.update({ where: { uuid }, data });
    // A conta depende dos outros candidatos (disputa por zeros a esquerda).
    const todos = await tx.turmaCandidato.findMany({ where: { selecaoId: salvo.selecaoId } });
    const vinculos = await vincularContas(tx, todos);
    return paraResposta(salvo, vinculos.get(salvo.uuid)!);
  });
}

async function selecaoAberta(client: Tx) {
  const selecao = await client.turmaSelecao.findFirst({
    include: { candidatos: { orderBy: { ordem: "asc" } } },
  });
  if (!selecao) throw new AppError(404, SEM_SELECAO);
  return selecao;
}

/** As duas opcoes de dia, preenchidas e diferentes; senao null. */
function opcoesDe(c: TurmaCandidato): [DiaSemana, DiaSemana] | null {
  const { diaPedido1: um, diaPedido2: dois } = c;
  return um && dois && um !== dois ? [um, dois] : null;
}

/**
 * Preenche o que esta vazio nos presentes, na ordem da planilha: 1a opcao, senao
 * 2a, senao fica "a decidir" (nunca um dia nao pedido). Dia ou horario ja
 * preenchido (a mao ou por uma distribuicao anterior) nao muda, mesmo acima do
 * limite, e ja conta como vaga ocupada.
 */
export async function distribuirSelecao() {
  return comTrava(async (tx) => {
    const { candidatos } = await selecaoAberta(tx);
    const vinculos = await vincularContas(tx, candidatos);
    const vagas = await calcularVagas(tx, candidatos, vinculos);
    const temVaga = (v: { usadas: number; limite: number }) => v.usadas < v.limite;

    let alocados = 0;
    const aDecidir: { uuid: string; nome: string; motivo: string }[] = [];
    const semOpcoes: { uuid: string; nome: string }[] = [];

    for (const c of elegiveis(candidatos, vinculos)) {
      const data: Prisma.TurmaCandidatoUpdateInput = {};
      const motivos: string[] = [];
      const opcoes = opcoesDe(c);

      if (!opcoes) {
        semOpcoes.push({ uuid: c.uuid, nome: c.nome });
      } else {
        let dia = c.diaAula;
        if (!dia) {
          dia = opcoes.find((d) => temVaga(vagas.dias[d])) ?? null;
          if (dia) {
            vagas.dias[dia].usadas += 1;
            data.diaAula = dia;
          }
        }
        if (dia) alocados += 1;
        else motivos.push("dia: as duas opcoes estao cheias");
      }

      if (c.robotica && !c.horarioRobotica) {
        if (roboticaDe(c, vinculos.get(c.uuid)!)) {
          // A conta ja esta nas 15h: a vaga e dela e ja foi contada.
          data.horarioRobotica = HORARIO_ROBOTICA;
        } else if (temVaga(vagas.robotica)) {
          vagas.robotica.usadas += 1;
          data.horarioRobotica = HORARIO_ROBOTICA;
        } else {
          motivos.push("robotica: sem vaga as 15h");
        }
      }

      if (Object.keys(data).length > 0) await tx.turmaCandidato.update({ where: { uuid: c.uuid }, data });
      if (motivos.length > 0) aDecidir.push({ uuid: c.uuid, nome: c.nome, motivo: motivos.join("; ") });
    }

    return { alocados, aDecidir, semOpcoes };
  });
}

/** O que ainda impede confirmar cada presente. */
function pendenciasDe(presentes: TurmaCandidato[], vinculos: Vinculos) {
  return presentes.flatMap((c) => {
    const falta: string[] = [];
    if (!opcoesDe(c)) falta.push("opcoes de dia");
    if (!c.diaAula) falta.push("dia");
    if (c.robotica && !roboticaDe(c, vinculos.get(c.uuid)!)) falta.push("robotica");
    return falta.length > 0 ? [{ uuid: c.uuid, nome: c.nome, falta }] : [];
  });
}

/** Quem sera criado ou atualizado; lanca 404/409 quando nao da para confirmar. */
async function prepararConfirmacao(client: Tx, travar: boolean) {
  const { candidatos, checkinAberto } = await selecaoAberta(client);
  // Confirmar apaga a selecao: um check-in em andamento se perderia.
  if (checkinAberto) throw new AppError(409, "Encerre o check-in antes de confirmar a turma.");
  const vinculos = await vincularContas(client, candidatos, travar);
  const presentes = elegiveis(candidatos, vinculos);
  if (presentes.length === 0) {
    throw new AppError(409, "Nenhum presente para criar ou atualizar conta. A selecao continua aberta.");
  }
  const pendencias = pendenciasDe(presentes, vinculos);
  if (pendencias.length > 0) {
    const lista = pendencias.map((p) => `${p.nome} (${p.falta.join(", ")})`).join("; ");
    throw new AppError(409, `Complete antes de confirmar: ${lista}.`, { pendencias });
  }
  const ignoradas = candidatos.flatMap((c) => {
    const motivo = c.presente ? vinculos.get(c.uuid)!.ignorar : undefined;
    return motivo ? [{ rgm: c.rgm, motivo }] : [];
  });
  return { presentes, vinculos, ignoradas };
}

/** Dia marcado na selecao, no formato da conta. */
function diaDaConta(c: TurmaCandidato) {
  const [diaPedido1, diaPedido2] = opcoesDe(c)!;
  const origem =
    c.diaAula === diaPedido1
      ? OrigemDiaAula.PRIMEIRA_OPCAO
      : c.diaAula === diaPedido2
        ? OrigemDiaAula.SEGUNDA_OPCAO
        : OrigemDiaAula.REALOCADO;
  return dadosDoResultadoAlocacao({ chave: c.uuid, diaPedido1, diaPedido2, diaAula: c.diaAula, origem });
}

/** Campos de robotica a gravar; nenhum quando a conta ativa fica como esta. */
function roboticaDaConta(c: TurmaCandidato, vinculo: Vinculo) {
  if (!c.robotica) return contaAtivaDe(vinculo) ? {} : SEM_ROBOTICA;
  return dadosDoResultadoRobotica({
    chave: c.uuid,
    horarioPedido: HORARIO_ROBOTICA,
    horario: roboticaDe(c, vinculo),
    origem: OrigemHorarioRobotica.PEDIDO,
  });
}

export interface PessoaConfirmada {
  nome: string;
  rgm: string;
  telefone: string | null;
  email: string | null;
  tipo: "criada" | "reativada" | "atualizada";
  diaAula: DiaSemana | null;
  horarioRobotica: HorarioRobotica | null;
  /** Existe so nesta resposta: nunca e gravada em claro nem registrada em log. */
  senhaTemporaria?: string;
}

/** Ponto de troca para os testes simularem falha ou corrida no meio da confirmacao. */
export const ganchosConfirmacao: { antesDeCriarConta?: (rgm: string) => Promise<void> | void } = {};

const TENTATIVAS_CONFIRMACAO = 3;

type Senhas = Map<string, Awaited<ReturnType<typeof prepararSenhaTemporaria>>>;

async function confirmarNaTransacao(tx: Tx, senhas: Senhas) {
  const { presentes, vinculos, ignoradas } = await prepararConfirmacao(tx, true);
  const pessoas: PessoaConfirmada[] = [];

  for (const c of presentes) {
    const vinculo = vinculos.get(c.uuid)!;
    const existente = vinculo.usuario;
    const dia = diaDaConta(c);
    const alocacao = { ...dia, ...roboticaDaConta(c, vinculo) };
    const contatos = { telefone: c.telefone, email: c.email, curso: c.curso, periodo: c.periodo };
    let conta: Usuario;
    let senhaTemporaria: string | undefined;

    if (existente) {
      const mudouVaga =
        existente.diaAula !== dia.diaAula || existente.horarioRobotica !== roboticaDe(c, vinculo);
      conta = await tx.usuario.update({
        where: { uuid: existente.uuid },
        data: {
          ...alocacao,
          ...contatosSoNoVazio(existente, contatos),
          ...(existente.arquivado ? dadosDeReativacao() : mudouVaga ? { faltasDesde: new Date() } : {}),
        },
      });
    } else {
      // Candidato que entrou depois do preparo ainda nao tem hash.
      const senha = senhas.get(c.uuid) ?? (await prepararSenhaTemporaria(c.nome, c.rgm));
      await ganchosConfirmacao.antesDeCriarConta?.(c.rgm);
      conta = await tx.usuario.create({
        data: { nome: c.nome, rgm: c.rgm, senha: senha.hash, senhaAlterada: false, ...contatos, ...alocacao },
      });
      senhaTemporaria = senha.senhaTemporaria;
    }

    pessoas.push({
      nome: conta.nome,
      rgm: conta.rgm,
      telefone: conta.telefone,
      email: conta.email,
      tipo: !existente ? "criada" : existente.arquivado ? "reativada" : "atualizada",
      diaAula: conta.diaAula,
      horarioRobotica: conta.horarioRobotica,
      ...(senhaTemporaria ? { senhaTemporaria } : {}),
    });
  }

  // Concluida: apaga a selecao e, em cascata, os dados de todos os candidatos.
  await tx.turmaSelecao.deleteMany();
  return { pessoas, ignoradas };
}

/**
 * Cria, reativa ou atualiza a conta de cada presente, tudo numa transacao, sob a
 * mesma trava da selecao: um segundo clique espera e nao acha mais nada (404).
 * Os hashes saem antes da transacao (bcrypt e lento).
 */
export async function confirmarSelecao() {
  const { presentes, vinculos } = await prepararConfirmacao(prisma, false);
  const senhas: Senhas = new Map(
    await Promise.all(
      presentes
        .filter((c) => !vinculos.get(c.uuid)!.usuario)
        .map(async (c) => [c.uuid, await prepararSenhaTemporaria(c.nome, c.rgm)] as const),
    ),
  );

  for (let tentativa = 1; ; tentativa++) {
    try {
      return await comTrava((tx) => confirmarNaTransacao(tx, senhas));
    } catch (e) {
      // Outra via criou o mesmo RGM no meio: nada ficou gravado; na nova passada ela ja e uma conta existente.
      const corrida = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
      if (!corrida || tentativa >= TENTATIVAS_CONFIRMACAO) throw e;
    }
  }
}

/** Apaga a selecao e, em cascata, os dados de todos os candidatos. */
export async function descartarSelecao(): Promise<void> {
  await comTrava((tx) => tx.turmaSelecao.deleteMany());
}
