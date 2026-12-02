import { DiaSemana, HorarioRobotica, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { assinarToken } from "../../lib/jwt";
import { compararSenha, gerarSenhaPadrao, gerarSenhaTemporaria, hashSenha } from "../../lib/senha";
import { parseDiaSemana } from "../../utils/diasSemana";
import { parseHorarioRobotica, parseInteresseRobotica } from "../../utils/horarioRobotica";
import { baixarPlanilhaPublicaComoCsv } from "../../lib/planilhaPublica";
import { env } from "../../config/env";
import { alocarDias, ocupacaoVazia, OcupacaoPorDia, ResultadoAlocacaoAluno } from "../../services/alocacaoDias";
import {
  alocarHorariosRobotica,
  ocupacaoRoboticaVazia,
  OcupacaoPorHorario,
  ResultadoAlocacaoRobotica,
} from "../../services/alocacaoRobotica";
import { removerArquivo } from "../planejamento/armazenamento";
import { transacao, Tx } from "../planejamento/semestres.service";
import { CriarUsuarioInput, AtualizarUsuarioInput } from "./usuarios.schema";

type ClientOuTx = PrismaClient | Prisma.TransactionClient;

async function obterOcupacaoAtual(client: ClientOuTx, excluirUsuarioUuid?: string): Promise<OcupacaoPorDia> {
  const grupos = await client.usuario.groupBy({
    by: ["diaAula"],
    _count: { _all: true },
    where: {
      diaAula: { not: null },
      arquivado: false,
      ...(excluirUsuarioUuid ? { uuid: { not: excluirUsuarioUuid } } : {}),
    },
  });

  const ocupacao = ocupacaoVazia();
  for (const grupo of grupos) {
    if (grupo.diaAula) ocupacao[grupo.diaAula] = grupo._count._all;
  }
  return ocupacao;
}

async function obterOcupacaoRoboticaAtual(
  client: ClientOuTx,
  excluirUsuarioUuid?: string,
): Promise<OcupacaoPorHorario> {
  const grupos = await client.usuario.groupBy({
    by: ["horarioRobotica"],
    _count: { _all: true },
    where: {
      horarioRobotica: { not: null },
      arquivado: false,
      ...(excluirUsuarioUuid ? { uuid: { not: excluirUsuarioUuid } } : {}),
    },
  });

  const ocupacao = ocupacaoRoboticaVazia();
  for (const grupo of grupos) {
    if (grupo.horarioRobotica) ocupacao[grupo.horarioRobotica] = grupo._count._all;
  }
  return ocupacao;
}

function dadosDoResultadoAlocacao(resultado: ResultadoAlocacaoAluno) {
  return {
    diaPedido1: resultado.diaPedido1,
    diaPedido2: resultado.diaPedido2,
    diaAula: resultado.diaAula,
    origemDiaAula: resultado.origem,
  };
}

function dadosDoResultadoRobotica(resultado: ResultadoAlocacaoRobotica) {
  return {
    interesseRobotica: true,
    horarioRoboticaPedido: resultado.horarioPedido,
    horarioRobotica: resultado.horario,
    origemHorarioRobotica: resultado.origem,
  };
}

export function listarUsuarios() {
  return prisma.usuario.findMany({ orderBy: { nome: "asc" } });
}

export function obterUsuarioPorId(uuid: string) {
  return prisma.usuario.findUniqueOrThrow({ where: { uuid } });
}

export async function criarUsuario(input: CriarUsuarioInput) {
  const senhaTemporaria = input.senha ? null : gerarSenhaTemporaria();
  const senhaHash = await hashSenha(input.senha ?? (senhaTemporaria as string));

  return prisma.$transaction(async (tx) => {
    let dadosDia: ReturnType<typeof dadosDoResultadoAlocacao> | {} = {};
    if (input.diaPedido1 && input.diaPedido2) {
      const ocupacao = await obterOcupacaoAtual(tx);
      const { resultados } = alocarDias(
        [{ chave: "novo", diaPedido1: input.diaPedido1, diaPedido2: input.diaPedido2 }],
        ocupacao,
        env.capacidadeMaximaPorDia,
      );
      dadosDia = dadosDoResultadoAlocacao(resultados[0]);
    }

    let dadosRobotica: ReturnType<typeof dadosDoResultadoRobotica> | {} = {};
    if (input.interesseRobotica && input.horarioRoboticaPedido) {
      const ocupacaoRobotica = await obterOcupacaoRoboticaAtual(tx);
      const { resultados } = alocarHorariosRobotica(
        [{ chave: "novo", horarioPedido: input.horarioRoboticaPedido }],
        ocupacaoRobotica,
        env.capacidadeMaximaRobotica,
      );
      dadosRobotica = dadosDoResultadoRobotica(resultados[0]);
    }

    const usuario = await tx.usuario.create({
      data: {
        nome: input.nome,
        rgm: input.rgm,
        eAdmin: input.eAdmin,
        senha: senhaHash,
        telefone: input.telefone,
        email: input.email,
        curso: input.curso,
        periodo: input.periodo,
        ...dadosDia,
        ...dadosRobotica,
      },
    });

    return { usuario, senhaTemporaria };
  });
}

export async function atualizarUsuario(uuid: string, input: AtualizarUsuarioInput) {
  const data: Prisma.UsuarioUpdateInput = {};
  if (input.nome !== undefined) data.nome = input.nome;
  if (input.rgm !== undefined) data.rgm = input.rgm;
  if (input.eAdmin !== undefined) data.eAdmin = input.eAdmin;
  if (input.telefone !== undefined) data.telefone = input.telefone;
  if (input.email !== undefined) data.email = input.email;
  if (input.curso !== undefined) data.curso = input.curso;
  if (input.periodo !== undefined) data.periodo = input.periodo;
  if (input.senha !== undefined) {
    data.senha = await hashSenha(input.senha);
    // Senha definida por um admin conta como senha temporaria: o usuario
    // precisa trocar de novo no proximo login.
    data.senhaAlterada = false;
  }

  return prisma.usuario.update({ where: { uuid }, data });
}

export async function alterarSenhaPropria(uuid: string, senhaAtual: string, novaSenha: string) {
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { uuid } });

  const senhaValida = await compararSenha(senhaAtual, usuario.senha);
  if (!senhaValida) {
    throw new AppError(401, "Senha atual incorreta.");
  }

  if (novaSenha === senhaAtual) {
    throw new AppError(400, "A nova senha precisa ser diferente da atual.");
  }
  if (novaSenha.toLowerCase() === gerarSenhaPadrao(usuario.nome, usuario.rgm).toLowerCase()) {
    throw new AppError(400, "A nova senha nao pode ser a senha padrao.");
  }

  const senhaHash = await hashSenha(novaSenha);
  return prisma.usuario.update({
    where: { uuid },
    data: { senha: senhaHash, senhaAlterada: true },
  });
}

export function deletarUsuario(uuid: string) {
  return prisma.usuario.delete({ where: { uuid } });
}

/**
 * Registra o pedido de redefinicao de senha (sem enviar email: o sistema
 * nao tem infraestrutura de email). Fica visivel para o admin no painel,
 * que redefine manualmente. Sempre "silencioso": nao revela se o RGM
 * existe ou nao, pra nao vazar quais contas estao cadastradas.
 */
export async function solicitarResetSenha(rgm: string): Promise<void> {
  await prisma.usuario.updateMany({
    where: { rgm: rgm.trim() },
    data: { resetSenhaSolicitado: true, resetSenhaSolicitadoEm: new Date() },
  });
}

/** Admin: redefine a senha do usuario para uma temporaria aleatoria (devolvida uma unica vez). */
export async function resetarSenhaParaPadrao(uuid: string) {
  await prisma.usuario.findUniqueOrThrow({ where: { uuid } });
  const senhaTemporaria = gerarSenhaTemporaria();
  const senhaHash = await hashSenha(senhaTemporaria);

  const usuario = await prisma.usuario.update({
    where: { uuid },
    data: {
      senha: senhaHash,
      senhaAlterada: false,
      resetSenhaSolicitado: false,
      resetSenhaSolicitadoEm: null,
    },
  });

  return { usuario, senhaTemporaria };
}

/** Conta arquivada nao recebe vaga: precisa ser reativada antes. */
async function exigirContaAtiva(tx: ClientOuTx, uuid: string, mensagem: string): Promise<void> {
  const conta = await tx.usuario.findUniqueOrThrow({ where: { uuid }, select: { arquivado: true } });
  if (conta.arquivado) throw new AppError(409, mensagem);
}

/**
 * Troca o dia de aula do usuario: libera o dia atual dele (se tiver) antes
 * de recalcular a ocupacao, tenta a 1a opcao pedida, depois a 2a, e realoca
 * pra outro dia se nenhuma das duas tiver vaga.
 */
export async function substituirDiaAula(uuid: string, diaPedido1: DiaSemana, diaPedido2: DiaSemana) {
  return prisma.$transaction(async (tx) => {
    await exigirContaAtiva(tx, uuid, "Conta arquivada: reative antes de alterar o dia de aula.");
    const ocupacao = await obterOcupacaoAtual(tx, uuid);
    const { resultados } = alocarDias(
      [{ chave: uuid, diaPedido1, diaPedido2 }],
      ocupacao,
      env.capacidadeMaximaPorDia,
    );

    const usuario = await tx.usuario.update({
      where: { uuid },
      data: dadosDoResultadoAlocacao(resultados[0]),
    });

    return { usuario, resultado: resultados[0] };
  });
}

/**
 * Define/troca o interesse e horario de robotica do usuario. Se
 * `interesse` for false, limpa tudo (aluno sai da robotica). Se true,
 * libera o horario atual dele (se tiver) antes de recalcular a ocupacao e
 * tenta o horario pedido, realocando se estiver cheio.
 */
export async function substituirRobotica(uuid: string, interesse: boolean, horarioPedido: HorarioRobotica | null) {
  return prisma.$transaction(async (tx) => {
    await exigirContaAtiva(tx, uuid, "Conta arquivada: reative antes de alterar a robotica.");
    if (!interesse || !horarioPedido) {
      const usuario = await tx.usuario.update({
        where: { uuid },
        data: {
          interesseRobotica: false,
          horarioRoboticaPedido: null,
          horarioRobotica: null,
          origemHorarioRobotica: null,
        },
      });
      return { usuario, resultado: null };
    }

    const ocupacao = await obterOcupacaoRoboticaAtual(tx, uuid);
    const { resultados } = alocarHorariosRobotica([{ chave: uuid, horarioPedido }], ocupacao, env.capacidadeMaximaRobotica);

    const usuario = await tx.usuario.update({
      where: { uuid },
      data: dadosDoResultadoRobotica(resultados[0]),
    });

    return { usuario, resultado: resultados[0] };
  });
}

/**
 * Arquiva contas de alunos ainda ativas: libera o dia de aula e o horario de
 * robotica (e seus pedidos) e solta a foto. Administradores nunca sao
 * arquivados. `chavesDeFoto` recebe as fotos a apagar: quem chama as apaga
 * (removerArquivo) so depois que a transacao confirmar.
 */
export async function arquivarUsuarios(tx: Tx, uuids: string[], chavesDeFoto: string[]): Promise<number> {
  const alvos = await tx.usuario.findMany({
    where: { uuid: { in: uuids }, eAdmin: false, arquivado: false },
    select: { uuid: true, fotoChave: true },
  });
  if (alvos.length === 0) return 0;

  await tx.usuario.updateMany({
    where: { uuid: { in: alvos.map((a) => a.uuid) } },
    data: {
      arquivado: true,
      arquivadoEm: new Date(),
      diaPedido1: null,
      diaPedido2: null,
      diaAula: null,
      origemDiaAula: null,
      interesseRobotica: false,
      horarioRoboticaPedido: null,
      horarioRobotica: null,
      origemHorarioRobotica: null,
      fotoChave: null,
    },
  });
  for (const a of alvos) if (a.fotoChave) chavesDeFoto.push(a.fotoChave);
  return alvos.length;
}

export async function arquivarUsuario(uuid: string) {
  const alvo = await prisma.usuario.findUniqueOrThrow({ where: { uuid } });
  if (alvo.eAdmin) throw new AppError(400, "Administrador nao pode ser arquivado.");
  const fotos: string[] = [];
  await transacao((tx) => arquivarUsuarios(tx, [uuid], fotos));
  await Promise.all(fotos.map(removerArquivo));
  return prisma.usuario.findUniqueOrThrow({ where: { uuid } });
}

/** Previa do "encerrar turma": alunos (nao administradores) ainda ativos. */
export function contarAtivosParaEncerrar(): Promise<number> {
  return prisma.usuario.count({ where: { eAdmin: false, arquivado: false } });
}

/** Arquiva todos os alunos ativos de uma vez; o historico de presenca e mantido. */
export async function encerrarTurma(): Promise<number> {
  const fotos: string[] = [];
  const total = await transacao(async (tx) => {
    const ativos = await tx.usuario.findMany({ where: { eAdmin: false, arquivado: false }, select: { uuid: true } });
    return arquivarUsuarios(tx, ativos.map((a) => a.uuid), fotos);
  });
  await Promise.all(fotos.map(removerArquivo));
  return total;
}

/** Devolve o acesso; o dia de aula e atribuido depois. */
export function reativarUsuario(uuid: string) {
  return prisma.usuario.update({ where: { uuid }, data: { arquivado: false, arquivadoEm: null } });
}

export async function login(rgm: string, senhaPlana: string) {
  const usuario = await prisma.usuario.findUnique({ where: { rgm: rgm.trim() } });
  if (!usuario) {
    throw new AppError(401, "Credenciais invalidas.");
  }

  const senhaValida = await compararSenha(senhaPlana, usuario.senha);
  if (!senhaValida) {
    throw new AppError(401, "Credenciais invalidas.");
  }

  const token = assinarToken({ sub: usuario.uuid, eAdmin: usuario.eAdmin });
  return { token, usuario };
}

export interface LinhaImportacaoInvalida {
  linha: number;
  motivo: string;
}

export interface RelatorioImportacaoUsuario {
  nome: string;
  rgm: string;
  diaPedido1: DiaSemana;
  diaPedido2: DiaSemana;
  diaAula: DiaSemana | null;
  origem: string | null;
  interesseRobotica: boolean;
  horarioRobotica: HorarioRobotica | null;
  origemRobotica: string | null;
}

export interface ResultadoImportacao {
  totalNaPlanilha: number;
  totalApagados: number;
  totalImportadosAgora: number;
  relatorio: RelatorioImportacaoUsuario[];
  linhasInvalidas: LinhaImportacaoInvalida[];
}

/**
 * Le uma planilha publica do Google Sheets (colunas Nome | RGM | Dia1 |
 * Dia2 | InteresseRobotica | HorarioRobotica, a partir da linha 2) via
 * export CSV publico, e SUBSTITUI TODOS os alunos (nao-admin) pelos da
 * planilha: apaga todos e cria novos, alocando cada um em 1 dia final
 * (tenta Dia1, depois Dia2, ou realoca) e, se houver interesse em
 * robotica, em 1 horario final tambem. As 2 ultimas colunas sao opcionais:
 * se ausentes ou invalidas, o aluno e importado normalmente, so sem
 * robotica. Contas de administrador nao sao afetadas.
 */
export async function importarUsuariosDaPlanilha(spreadsheetIdOuUrl: string): Promise<ResultadoImportacao> {
  return importarLinhas(await baixarPlanilhaPublicaComoCsv(spreadsheetIdOuUrl));
}

/** Mesma importacao, a partir das linhas ja lidas (a 1a e o cabecalho). */
export async function importarLinhas(todasLinhas: string[][]): Promise<ResultadoImportacao> {
  const linhas = todasLinhas.slice(1); // pula o cabecalho

  const novos: {
    nome: string;
    rgm: string;
    diaPedido1: DiaSemana;
    diaPedido2: DiaSemana;
    horarioRoboticaPedido: HorarioRobotica | null;
  }[] = [];
  const linhasInvalidas: LinhaImportacaoInvalida[] = [];
  const rgmsVistos = new Set<string>();
  let totalPreenchidas = 0;

  linhas.forEach((linha, index) => {
    const [nome, rgm, dia1Texto, dia2Texto, interesseRoboticaTexto, horarioRoboticaTexto] = linha;
    if (!nome?.trim() && !rgm?.trim()) return; // linha em branco

    totalPreenchidas += 1;
    const numeroLinha = index + 2;

    if (!nome?.trim() || !rgm?.trim() || !dia1Texto?.trim() || !dia2Texto?.trim()) {
      linhasInvalidas.push({ linha: numeroLinha, motivo: "Colunas obrigatorias ausentes (Nome, RGM, Dia1, Dia2)." });
      return;
    }

    const rgmLimpo = rgm.trim();

    if (rgmsVistos.has(rgmLimpo)) {
      linhasInvalidas.push({ linha: numeroLinha, motivo: "RGM duplicado dentro da propria planilha." });
      return;
    }

    try {
      const diaPedido1 = parseDiaSemana(dia1Texto);
      const diaPedido2 = parseDiaSemana(dia2Texto);
      if (diaPedido1 === DiaSemana.SEXTA || diaPedido2 === DiaSemana.SEXTA) {
        throw new Error("Sexta-feira e exclusiva para robotica, nao esta mais disponivel para aula normal.");
      }
      if (diaPedido1 === diaPedido2) {
        throw new Error("A 1a e a 2a opcao de dia devem ser diferentes.");
      }

      // Robotica e opcional e best-effort: se o texto vier ausente ou
      // invalido, o aluno e importado do mesmo jeito, so sem robotica.
      let horarioRoboticaPedido: HorarioRobotica | null = null;
      if (parseInteresseRobotica(interesseRoboticaTexto)) {
        try {
          horarioRoboticaPedido = parseHorarioRobotica(horarioRoboticaTexto ?? "");
        } catch {
          horarioRoboticaPedido = null;
        }
      }

      rgmsVistos.add(rgmLimpo);
      novos.push({ nome: nome.trim(), rgm: rgmLimpo, diaPedido1, diaPedido2, horarioRoboticaPedido });
    } catch (erro) {
      linhasInvalidas.push({ linha: numeroLinha, motivo: (erro as Error).message });
    }
  });

  // A importacao apaga todos os alunos: sem ninguem pra colocar no lugar,
  // quase certamente e a planilha errada.
  if (novos.length === 0) {
    throw new AppError(400, "A planilha nao tem nenhum aluno valido. Nada foi apagado.");
  }

  const { resultados } = alocarDias(
    novos.map((n) => ({ chave: n.rgm, diaPedido1: n.diaPedido1, diaPedido2: n.diaPedido2 })),
    ocupacaoVazia(),
    env.capacidadeMaximaPorDia,
  );
  const resultadoPorRgm = new Map(resultados.map((r) => [r.chave, r]));

  const interessadosRobotica = novos.filter((n) => n.horarioRoboticaPedido);
  const { resultados: resultadosRobotica } = alocarHorariosRobotica(
    interessadosRobotica.map((n) => ({ chave: n.rgm, horarioPedido: n.horarioRoboticaPedido as HorarioRobotica })),
    ocupacaoRoboticaVazia(),
    env.capacidadeMaximaRobotica,
  );
  const resultadoRoboticaPorRgm = new Map(resultadosRobotica.map((r) => [r.chave, r]));

  // Hash de senha (bcrypt) e demais dados sao computados FORA da transacao:
  // bcrypt e lento (~50-100ms cada) e, com dezenas de alunos, rodar isso
  // sequencialmente dentro de uma transacao interativa do Prisma estoura o
  // timeout padrao (5s), principalmente com latencia de rede ate o banco.
  const senhasPorRgm = new Map(
    await Promise.all(
      novos.map(
        async (novo) => [novo.rgm, await hashSenha(gerarSenhaPadrao(novo.nome, novo.rgm))] as const,
      ),
    ),
  );

  const relatorio: RelatorioImportacaoUsuario[] = novos.map((novo) => {
    const resultado = resultadoPorRgm.get(novo.rgm);
    const resultadoRobotica = resultadoRoboticaPorRgm.get(novo.rgm);
    return {
      nome: novo.nome,
      rgm: novo.rgm,
      diaPedido1: novo.diaPedido1,
      diaPedido2: novo.diaPedido2,
      diaAula: resultado?.diaAula ?? null,
      origem: resultado?.origem ?? null,
      interesseRobotica: !!novo.horarioRoboticaPedido,
      horarioRobotica: resultadoRobotica?.horario ?? null,
      origemRobotica: resultadoRobotica?.origem ?? null,
    };
  });

  const dadosParaCriar = novos.map((novo) => {
    const resultado = resultadoPorRgm.get(novo.rgm);
    const resultadoRobotica = resultadoRoboticaPorRgm.get(novo.rgm);
    return {
      nome: novo.nome,
      rgm: novo.rgm,
      senha: senhasPorRgm.get(novo.rgm) as string,
      ...(resultado ? dadosDoResultadoAlocacao(resultado) : {}),
      ...(resultadoRobotica ? dadosDoResultadoRobotica(resultadoRobotica) : {}),
    };
  });

  // Dentro da transacao so sobra 1 delete + 1 insert em lote (bem rapido),
  // em vez de N creates sequenciais.
  const totalApagados = await prisma.$transaction(async (tx) => {
    const apagados = await tx.usuario.deleteMany({ where: { eAdmin: false } });
    if (dadosParaCriar.length > 0) {
      await tx.usuario.createMany({ data: dadosParaCriar });
    }
    return apagados.count;
  });

  return {
    totalNaPlanilha: totalPreenchidas,
    totalApagados,
    totalImportadosAgora: novos.length,
    relatorio,
    linhasInvalidas,
  };
}
