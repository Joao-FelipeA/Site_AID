import { DiaSemana, HorarioRobotica, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { assinarToken } from "../../lib/jwt";
import { compararSenha, gerarSenhaPadrao, hashSenha, senhaInicial } from "../../lib/senha";
import { parseDiaSemana } from "../../utils/diasSemana";
import { HORARIO_ROBOTICA, parseHorarioRobotica, parseInteresseRobotica } from "../../utils/horarioRobotica";
import { baixarPlanilhaPublicaComoCsv } from "../../lib/planilhaPublica";
import { env } from "../../config/env";
import { alocarDias, ocupacaoVazia, OcupacaoPorDia, ResultadoAlocacaoAluno } from "../../services/alocacaoDias";
import {
  alocarHorariosRobotica,
  ocupacaoRoboticaVazia,
  OcupacaoPorHorario,
  ResultadoAlocacaoRobotica,
} from "../../services/alocacaoRobotica";
import { lerArquivo, removerArquivo, salvarArquivo } from "../planejamento/armazenamento";
import { chavesDaFoto, novaChaveDeFoto, processarFoto } from "./foto";
import { transacao, Tx } from "../planejamento/semestres.service";
import { contatoPlanilhaSchema, CriarUsuarioInput, AtualizarUsuarioInput, AtualizarPerfilInput } from "./usuarios.schema";

type ClientOuTx = PrismaClient | Prisma.TransactionClient;

export async function obterOcupacaoAtual(client: ClientOuTx, excluirUsuarioUuid?: string): Promise<OcupacaoPorDia> {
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

export async function obterOcupacaoRoboticaAtual(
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

export function dadosDoResultadoAlocacao(resultado: ResultadoAlocacaoAluno) {
  return {
    diaPedido1: resultado.diaPedido1,
    diaPedido2: resultado.diaPedido2,
    diaAula: resultado.diaAula,
    origemDiaAula: resultado.origem,
  };
}

export function dadosDoResultadoRobotica(resultado: ResultadoAlocacaoRobotica) {
  return {
    interesseRobotica: true,
    horarioRoboticaPedido: resultado.horarioPedido,
    horarioRobotica: resultado.horario,
    origemHorarioRobotica: resultado.origem,
  };
}

export const SEM_ROBOTICA = {
  interesseRobotica: false,
  horarioRoboticaPedido: null,
  horarioRobotica: null,
  origemHorarioRobotica: null,
};

type Contatos = Partial<Record<"telefone" | "email" | "curso" | "periodo", string | null>>;

/** So preenche o que esta vazio: o que a conta ja tem prevalece. */
export function contatosSoNoVazio(atual: Contatos, novos: Contatos): Contatos {
  const dados: Contatos = {};
  for (const campo of ["telefone", "email", "curso", "periodo"] as const) {
    if (!atual[campo] && novos[campo]) dados[campo] = novos[campo];
  }
  return dados;
}

/** Devolve o acesso a uma conta arquivada; so conta falta dali em diante. */
export const dadosDeReativacao = () => ({ arquivado: false, arquivadoEm: null, faltasDesde: new Date() });

/** Senha temporaria e o hash dela (bcrypt e lento: chame antes de abrir transacao). */
export async function prepararSenhaTemporaria(nome: string, rgm: string) {
  const senhaTemporaria = senhaInicial(nome, rgm);
  return { senhaTemporaria, hash: await hashSenha(senhaTemporaria) };
}

export function listarUsuarios() {
  return prisma.usuario.findMany({ orderBy: { nome: "asc" } });
}

export function obterUsuarioPorId(uuid: string) {
  return prisma.usuario.findUniqueOrThrow({ where: { uuid } });
}

export async function criarUsuario(input: CriarUsuarioInput) {
  const senhaTemporaria = input.senha ? null : senhaInicial(input.nome, input.rgm, input.eAdmin);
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

/** Ponto de troca para os testes simularem falha no armazenamento (os exports do modulo nao sao mockaveis). */
export const gravadorDeFoto = { salvar: salvarArquivo };

/** Apaga as duas copias (mini e perfil) de cada foto; falha ao apagar nao interrompe (ver removerArquivo). */
async function removerFotos(bases: string[]): Promise<void> {
  await Promise.all(bases.flatMap((base) => Object.values(chavesDaFoto(base))).map(removerArquivo));
}

export async function deletarUsuario(uuid: string) {
  const excluido = await prisma.usuario.delete({ where: { uuid } });
  if (excluido.fotoChave) await removerFotos([excluido.fotoChave]);
  return excluido;
}

/**
 * Contato do proprio aluno; nome, RGM e perfil de administrador so o admin muda.
 * Conta arquivada ainda pode editar o proprio contato (ela consegue entrar; so
 * foto, vaga e presenca ficam bloqueadas).
 */
export function atualizarPerfilProprio(uuid: string, dados: AtualizarPerfilInput) {
  const data: Prisma.UsuarioUpdateInput = {};
  if (dados.telefone !== undefined) data.telefone = dados.telefone;
  if (dados.email !== undefined) data.email = dados.email;
  if (dados.curso !== undefined) data.curso = dados.curso;
  if (dados.periodo !== undefined) data.periodo = dados.periodo;
  if (dados.nomeExibicao !== undefined) data.nomeExibicao = dados.nomeExibicao;
  return prisma.usuario.update({ where: { uuid }, data });
}

/**
 * Processa, grava as duas copias novas, aponta o registro para elas e so entao
 * apaga as antigas. Se algo falhar antes de apontar, o registro e os arquivos
 * antigos ficam como estavam.
 */
export async function trocarFoto(uuid: string, bytes: Buffer): Promise<void> {
  const usuario = await prisma.usuario.findUniqueOrThrow({
    where: { uuid },
    select: { arquivado: true, fotoChave: true },
  });
  if (usuario.arquivado) throw new AppError(403, "Conta arquivada: nao e possivel alterar a foto.");

  const { mini, perfil } = await processarFoto(bytes);
  const base = novaChaveDeFoto();
  const chaves = chavesDaFoto(base);
  try {
    await gravadorDeFoto.salvar(chaves.mini, mini);
    await gravadorDeFoto.salvar(chaves.perfil, perfil);
  } catch (erro) {
    await removerFotos([base]);
    throw erro;
  }

  let trocou = 0;
  try {
    // Condicional: um PUT concorrente (ou arquivamento) que mexeu na foto no meio nao e sobrescrito as cegas.
    ({ count: trocou } = await prisma.usuario.updateMany({
      where: { uuid, arquivado: false, fotoChave: usuario.fotoChave },
      // Foto nova exige novo consentimento para ser publica (pode haver menores).
      data: { fotoChave: base, fotoPublica: false },
    }));
  } catch (erro) {
    await removerFotos([base]);
    throw erro;
  }
  if (trocou === 0) {
    await removerFotos([base]);
    throw new AppError(409, "A foto mudou durante o envio. Tente de novo.");
  }
  if (usuario.fotoChave) await removerFotos([usuario.fotoChave]);
}

export async function lerFoto(uuid: string, tamanho: "mini" | "perfil"): Promise<Buffer> {
  const usuario = await prisma.usuario.findUnique({ where: { uuid }, select: { fotoChave: true } });
  if (!usuario?.fotoChave) throw new AppError(404, "Foto nao encontrada.");
  return lerArquivo(chavesDaFoto(usuario.fotoChave)[tamanho]);
}

/** Escolha do aluno: so liga com foto e conta ativa, numa unica instrucao (apagar em paralelo nao deixa a marca ligada). */
export async function definirFotoPublica(uuid: string, publica: boolean): Promise<void> {
  const { count } = await prisma.usuario.updateMany({
    where: { uuid, ...(publica ? { arquivado: false, fotoChave: { not: null } } : {}) },
    data: { fotoPublica: publica },
  });
  if (publica && count === 0) throw new AppError(409, "Envie uma foto antes de torna-la publica.");
}

/** Usada pelo dono e pelo admin. Idempotente; se a foto for trocada no meio, 409 (a nova continua la). */
export async function apagarFoto(uuid: string): Promise<void> {
  const usuario = await prisma.usuario.findUnique({ where: { uuid }, select: { fotoChave: true } });
  if (!usuario) throw new AppError(404, "Usuario nao encontrado.");
  if (!usuario.fotoChave) return;
  const { count } = await prisma.usuario.updateMany({ where: { uuid, fotoChave: usuario.fotoChave }, data: { fotoChave: null, fotoPublica: false } });
  if (count === 0) throw new AppError(409, "A foto mudou durante a remocao. Tente de novo.");
  await removerFotos([usuario.fotoChave]);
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

/** Admin: volta a senha do usuario para a inicial (devolvida na resposta). */
export async function resetarSenhaParaPadrao(uuid: string) {
  const conta = await prisma.usuario.findUniqueOrThrow({ where: { uuid } });
  const senhaTemporaria = senhaInicial(conta.nome, conta.rgm, conta.eAdmin);
  const senhaHash = await hashSenha(senhaTemporaria);

  // Se a redefinicao e porque alguem entrou na conta, o Google vinculado nao pode continuar valendo.
  await prisma.contaGoogle.deleteMany({ where: { usuarioUuid: uuid } });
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
    const antes = await tx.usuario.findUniqueOrThrow({ where: { uuid }, select: { diaAula: true } });
    const ocupacao = await obterOcupacaoAtual(tx, uuid);
    const { resultados } = alocarDias(
      [{ chave: uuid, diaPedido1, diaPedido2 }],
      ocupacao,
      env.capacidadeMaximaPorDia,
    );

    const dados = dadosDoResultadoAlocacao(resultados[0]);
    const usuario = await tx.usuario.update({
      where: { uuid },
      data: { ...dados, ...(dados.diaAula !== antes.diaAula ? { faltasDesde: new Date() } : {}) },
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
    const antes = await tx.usuario.findUniqueOrThrow({ where: { uuid }, select: { horarioRobotica: true } });
    if (!interesse || !horarioPedido) {
      const usuario = await tx.usuario.update({
        where: { uuid },
        data: {
          interesseRobotica: false,
          horarioRoboticaPedido: null,
          horarioRobotica: null,
          origemHorarioRobotica: null,
          ...(antes.horarioRobotica !== null ? { faltasDesde: new Date() } : {}),
        },
      });
      return { usuario, resultado: null };
    }

    const ocupacao = await obterOcupacaoRoboticaAtual(tx, uuid);
    const { resultados } = alocarHorariosRobotica([{ chave: uuid, horarioPedido }], ocupacao, env.capacidadeMaximaRobotica);

    const dadosRobotica = dadosDoResultadoRobotica(resultados[0]);
    // Sem vaga no horario pedido, quem ja tem um horario nao o perde.
    if (dadosRobotica.horarioRobotica === null && antes.horarioRobotica !== null) {
      throw new AppError(409, "As 15h estao lotadas. Nada foi alterado: o horario atual do aluno foi mantido.");
    }
    const usuario = await tx.usuario.update({
      where: { uuid },
      data: { ...dadosRobotica, ...(dadosRobotica.horarioRobotica !== antes.horarioRobotica ? { faltasDesde: new Date() } : {}) },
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
  // Trava as linhas antes de ler a foto: um envio concorrente espera o commit e
  // nao troca a fotoChave entre a leitura e o UPDATE (a chave apagada e a que estava la).
  await tx.$queryRaw`SELECT uuid FROM usuario WHERE uuid = ANY(${uuids}::text[]) FOR UPDATE`;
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
      faltasDesde: new Date(),
      diaPedido1: null,
      diaPedido2: null,
      diaAula: null,
      origemDiaAula: null,
      interesseRobotica: false,
      horarioRoboticaPedido: null,
      horarioRobotica: null,
      origemHorarioRobotica: null,
      fotoChave: null,
      fotoPublica: false,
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
  await removerFotos(fotos);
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
  await removerFotos(fotos);
  return total;
}

/** Devolve o acesso; o dia de aula e atribuido depois. */
export function reativarUsuario(uuid: string) {
  return prisma.usuario.update({ where: { uuid }, data: dadosDeReativacao() });
}

const soDigitos = (v: string) => v.replace(/[^0-9]/g, "");
/** Digitos finais comparados: ignora DDI, DDD e formatacao. */
const DIGITOS_DO_TELEFONE = 8;

/**
 * No primeiro acesso a senha e previsivel (nome + RGM), entao o aluno confirma
 * tambem o telefone cadastrado, ou o e-mail se nao houver telefone. Conta sem
 * nenhum dos dois entra so com a senha.
 */
function conferirContato(
  usuario: { eAdmin: boolean; senhaAlterada: boolean; telefone: string | null; email: string | null },
  confirmacao: string | undefined,
): void {
  if (usuario.eAdmin || usuario.senhaAlterada) return;
  const telefone = soDigitos(usuario.telefone ?? "");
  const campo = telefone.length >= DIGITOS_DO_TELEFONE ? "telefone" : usuario.email?.trim() ? "email" : null;
  if (!campo) return;

  const nomeDoCampo = campo === "telefone" ? "telefone" : "e-mail";
  const informado = confirmacao?.trim() ?? "";
  if (!informado) {
    throw new AppError(403, `Primeiro acesso: confirme o ${nomeDoCampo} cadastrado.`, { pedirConfirmacao: campo });
  }
  const confere =
    campo === "telefone"
      ? soDigitos(informado).length >= DIGITOS_DO_TELEFONE &&
        soDigitos(informado).slice(-DIGITOS_DO_TELEFONE) === telefone.slice(-DIGITOS_DO_TELEFONE)
      : informado.toLowerCase() === usuario.email?.trim().toLowerCase();
  if (!confere) {
    throw new AppError(401, `O ${nomeDoCampo} nao confere com o cadastrado. Se mudou, fale com um administrador.`, {
      pedirConfirmacao: campo,
    });
  }
}

export async function login(rgm: string, senhaPlana: string, confirmacao?: string) {
  const usuario = await prisma.usuario.findUnique({ where: { rgm: rgm.trim() } });
  if (!usuario) {
    throw new AppError(401, "Credenciais invalidas.");
  }

  const senhaValida = await compararSenha(senhaPlana, usuario.senha);
  if (!senhaValida) {
    throw new AppError(401, "Credenciais invalidas.");
  }

  conferirContato(usuario, confirmacao);

  const token = assinarToken({ sub: usuario.uuid, eAdmin: usuario.eAdmin });
  return { token, usuario };
}


export interface LinhaImportacaoInvalida {
  linha: number;
  motivo: string;
}

export interface Pessoa {
  nome: string;
  rgm: string;
}

export interface PreviaImportacao {
  criar: Pessoa[];
  atualizar: Pessoa[];
  reativar: Pessoa[];
  arquivar: (Pessoa & { uuid: string })[];
  invalidas: LinhaImportacaoInvalida[];
  /** Pediram um horario de robotica que nao e mais oferecido e vao ficar sem robotica. */
  semRobotica: (Pessoa & { horario: HorarioRobotica })[];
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

export interface CredencialImportacao {
  nome: string;
  rgm: string;
  senhaTemporaria: string;
}

export interface ResultadoImportacao {
  criados: number;
  atualizados: number;
  reativados: number;
  arquivados: number;
  credenciais: CredencialImportacao[];
  linhasInvalidas: LinhaImportacaoInvalida[];
  relatorio: RelatorioImportacaoUsuario[];
}

export interface OpcoesImportacao {
  /** RGMs de alunos ausentes da planilha que devem continuar ativos. */
  naoArquivar?: string[];
  zerarFrequencia?: boolean;
  /** uuids vistos na previa: se o que sera arquivado nao couber aqui, nada e feito (409). */
  confirmarArquivar?: string[];
}

interface AlunoPlanilha {
  linha: number;
  nome: string;
  rgm: string;
  diaPedido1: DiaSemana;
  diaPedido2: DiaSemana;
  horarioRoboticaPedido: HorarioRobotica | null;
  /** Horario pedido na planilha que nao e mais oferecido: nao concede vaga. */
  horarioForaDaOferta: HorarioRobotica | null;
  telefone: string | null;
  email: string | null;
  curso: string | null;
  periodo: string | null;
}

const NENHUM_ALUNO = "A planilha nao tem nenhum aluno valido. Nada foi alterado.";

/** Contato da planilha: mesma validacao do cadastro; valor invalido vira null (nao derruba a linha). */
function contatoOuNulo(campo: "telefone" | "email" | "curso" | "periodo", valor: string | undefined): string | null {
  if (!valor?.trim()) return null;
  const r = contatoPlanilhaSchema.shape[campo].safeParse(valor);
  return r.success ? (r.data ?? null) : null;
}

/**
 * Le as linhas (a 1a e o cabecalho). Colunas: Nome | RGM | Dia1 | Dia2 |
 * InteresseRobotica | HorarioRobotica | Telefone | Email | Curso | Periodo.
 * As 2 de robotica e as 4 de contato sao opcionais. O RGM e aparado, mas
 * mantem zeros a esquerda.
 */
function lerLinhasDaPlanilha(todasLinhas: string[][]): {
  alunos: AlunoPlanilha[];
  invalidas: LinhaImportacaoInvalida[];
  rgmsPresentes: Set<string>;
} {
  const rgmsPresentes = new Set<string>();
  const alunos: AlunoPlanilha[] = [];
  const invalidas: LinhaImportacaoInvalida[] = [];
  const rgmsVistos = new Set<string>();

  todasLinhas.slice(1).forEach((linha, index) => {
    const [nome, rgm, dia1Texto, dia2Texto, interesseRoboticaTexto, horarioRoboticaTexto, telefone, email, curso, periodo] =
      linha;
    if (!nome?.trim() && !rgm?.trim()) return; // linha em branco
    // Todo RGM que aparece na planilha (valido ou nao) protege a conta de ser arquivada.
    if (rgm?.trim()) rgmsPresentes.add(rgm.trim());

    const numeroLinha = index + 2;

    if (!nome?.trim() || !rgm?.trim() || !dia1Texto?.trim() || !dia2Texto?.trim()) {
      invalidas.push({ linha: numeroLinha, motivo: "Colunas obrigatorias ausentes (Nome, RGM, Dia1, Dia2)." });
      return;
    }

    const rgmLimpo = rgm.trim();

    if (rgmsVistos.has(rgmLimpo)) {
      invalidas.push({ linha: numeroLinha, motivo: "RGM duplicado dentro da propria planilha." });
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

      // Robotica e opcional e best-effort: se o texto vier ausente, invalido
      // ou fora das 15h, o aluno e importado do mesmo jeito, so sem robotica.
      let horarioLido: HorarioRobotica | null = null;
      if (parseInteresseRobotica(interesseRoboticaTexto)) {
        try {
          horarioLido = parseHorarioRobotica(horarioRoboticaTexto ?? "");
        } catch {
          horarioLido = null;
        }
      }

      rgmsVistos.add(rgmLimpo);
      alunos.push({
        linha: numeroLinha,
        nome: nome.trim(),
        rgm: rgmLimpo,
        diaPedido1,
        diaPedido2,
        horarioRoboticaPedido: horarioLido === HORARIO_ROBOTICA ? horarioLido : null,
        horarioForaDaOferta: horarioLido !== HORARIO_ROBOTICA ? horarioLido : null,
        telefone: contatoOuNulo("telefone", telefone),
        email: contatoOuNulo("email", email),
        curso: contatoOuNulo("curso", curso),
        periodo: contatoOuNulo("periodo", periodo),
      });
    } catch (erro) {
      invalidas.push({ linha: numeroLinha, motivo: (erro as Error).message });
    }
  });

  return { alunos, invalidas, rgmsPresentes };
}

type UsuarioBanco = Prisma.UsuarioGetPayload<Record<string, never>>;

interface AnaliseImportacao {
  previa: PreviaImportacao;
  alunos: AlunoPlanilha[];
  existentes: Map<string, UsuarioBanco>;
  /** Ativos nao administradores que nao estao na planilha (antes do naoArquivar). */
  ausentes: UsuarioBanco[];
}

/** Conta ativa que ja tem (ou pediu) o horario antigo da planilha continua como esta. */
function mantemHorarioAntigo(u: UsuarioBanco | undefined, antigo: HorarioRobotica): boolean {
  return !!u && !u.arquivado && (u.horarioRobotica === antigo || u.horarioRoboticaPedido === antigo);
}

/** Compara a planilha com o banco. So le: nao grava nada. */
async function analisar(client: ClientOuTx, todasLinhas: string[][]): Promise<AnaliseImportacao> {
  const { alunos: lidos, invalidas, rgmsPresentes } = lerLinhasDaPlanilha(todasLinhas);

  const admins = await client.usuario.findMany({ where: { eAdmin: true }, select: { rgm: true } });
  const rgmsAdmin = new Set(admins.map((a) => a.rgm));
  const alunos = lidos.filter((a) => {
    if (!rgmsAdmin.has(a.rgm)) return true;
    invalidas.push({ linha: a.linha, motivo: "RGM pertence a um administrador e nao pode ser importado." });
    return false;
  });
  invalidas.sort((a, b) => a.linha - b.linha);

  // Nada valido quase certamente e a planilha errada: nao mexe em ninguem.
  if (alunos.length === 0) throw new AppError(400, NENHUM_ALUNO);

  const rgmsPlanilha = new Set(alunos.map((a) => a.rgm));
  const existentes = new Map(
    (await client.usuario.findMany({ where: { rgm: { in: [...rgmsPlanilha] } } })).map((u) => [u.rgm, u]),
  );
  const ausentes = (
    await client.usuario.findMany({ where: { eAdmin: false, arquivado: false }, orderBy: { nome: "asc" } })
  ).filter((u) => !rgmsPresentes.has(u.rgm));

  const previa: PreviaImportacao = { criar: [], atualizar: [], reativar: [], arquivar: [], invalidas, semRobotica: [] };
  for (const a of alunos) {
    const existente = existentes.get(a.rgm);
    const pessoa = { nome: a.nome, rgm: a.rgm };
    if (!existente) previa.criar.push(pessoa);
    else if (existente.arquivado) previa.reativar.push(pessoa);
    else previa.atualizar.push(pessoa);
    const antigo = a.horarioForaDaOferta;
    if (antigo && !mantemHorarioAntigo(existente, antigo)) previa.semRobotica.push({ ...pessoa, horario: antigo });
  }
  previa.arquivar = ausentes.map((u) => ({ uuid: u.uuid, nome: u.nome, rgm: u.rgm }));

  return { previa, alunos, existentes, ausentes };
}

/** Etapa 1: mostra o que a importacao faria, sem gravar nada. */
export async function analisarImportacao(linhas: string[][]): Promise<PreviaImportacao> {
  return (await analisar(prisma, linhas)).previa;
}

export async function analisarImportacaoDaPlanilha(spreadsheetIdOuUrl: string): Promise<PreviaImportacao> {
  return analisarImportacao(await baixarPlanilhaPublicaComoCsv(spreadsheetIdOuUrl));
}

/**
 * Etapa 2: aplica. A planilha manda no RGM: quem esta nela e criado,
 * atualizado ou reativado; quem nao esta e ARQUIVADO (nunca apagado, o
 * historico fica), exceto os RGMs de `naoArquivar`, que continuam ativos e
 * ocupam vaga na alocacao. Dados de contato so preenchem campos vazios, e a
 * senha so e definida (temporaria) para contas criadas.
 */
export async function aplicarImportacao(
  linhas: string[][],
  opcoes: OpcoesImportacao = {},
): Promise<ResultadoImportacao> {
  const poupados = new Set((opcoes.naoArquivar ?? []).map((r) => r.trim()));

  // bcrypt e lento: os hashes saem ANTES da transacao, so para quem sera criado.
  const preliminar = await analisar(prisma, linhas);
  const novos = preliminar.alunos.filter((a) => !preliminar.existentes.has(a.rgm));
  const senhas = new Map(
    await Promise.all(
      novos.map(async (a) => {
        const senhaTemporaria = senhaInicial(a.nome, a.rgm);
        return [a.rgm, { senhaTemporaria, hash: await hashSenha(senhaTemporaria) }] as const;
      }),
    ),
  );

  const fotos: string[] = [];
  const resultado = await transacao(async (tx) => {
    const { previa, alunos, existentes, ausentes } = await analisar(tx, linhas);

    const mantidos = ausentes.filter((u) => poupados.has(u.rgm));
    const aArquivar = ausentes.filter((u) => !poupados.has(u.rgm));
    if (opcoes.confirmarArquivar) {
      const confirmados = new Set(opcoes.confirmarArquivar);
      if (aArquivar.some((u) => !confirmados.has(u.uuid))) {
        throw new AppError(
          409,
          "A lista de alunos a arquivar mudou desde a previa. Nada foi alterado: confira a previa de novo.",
        );
      }
    }
    const arquivados = await arquivarUsuarios(tx, aArquivar.map((u) => u.uuid), fotos);

    const ocupacaoDias = ocupacaoVazia();
    const ocupacaoRobotica = ocupacaoRoboticaVazia();
    for (const u of mantidos) {
      if (u.diaAula) ocupacaoDias[u.diaAula] += 1;
      if (u.horarioRobotica) ocupacaoRobotica[u.horarioRobotica] += 1;
    }

    // Dado antigo repetido na planilha (conta ativa que ja pediu ou tem aquele
    // horario): a robotica da conta fica como esta.
    const roboticaMantida = new Map<string, UsuarioBanco>();
    for (const a of alunos) {
      const u = existentes.get(a.rgm);
      const antigo = a.horarioForaDaOferta;
      if (!antigo || !u || !mantemHorarioAntigo(u, antigo)) continue;
      roboticaMantida.set(a.rgm, u);
      if (u.horarioRobotica) ocupacaoRobotica[u.horarioRobotica] += 1;
    }

    const { resultados } = alocarDias(
      alunos.map((a) => ({ chave: a.rgm, diaPedido1: a.diaPedido1, diaPedido2: a.diaPedido2 })),
      ocupacaoDias,
      env.capacidadeMaximaPorDia,
    );
    const diaPorRgm = new Map(resultados.map((r) => [r.chave, r]));

    const interessados = alunos.filter((a) => a.horarioRoboticaPedido);
    const { resultados: resultadosRobotica } = alocarHorariosRobotica(
      interessados.map((a) => ({ chave: a.rgm, horarioPedido: a.horarioRoboticaPedido as HorarioRobotica })),
      ocupacaoRobotica,
      env.capacidadeMaximaRobotica,
    );
    const roboticaPorRgm = new Map(resultadosRobotica.map((r) => [r.chave, r]));

    const credenciais: CredencialImportacao[] = [];
    const relatorio: RelatorioImportacaoUsuario[] = [];

    for (const a of alunos) {
      const dia = diaPorRgm.get(a.rgm);
      const robotica = roboticaPorRgm.get(a.rgm);
      const mantida = roboticaMantida.get(a.rgm);
      const dadosAlocacao = {
        ...(dia ? dadosDoResultadoAlocacao(dia) : { diaPedido1: a.diaPedido1, diaPedido2: a.diaPedido2, diaAula: null, origemDiaAula: null }),
        ...(mantida
          ? {
              interesseRobotica: mantida.interesseRobotica,
              horarioRoboticaPedido: mantida.horarioRoboticaPedido,
              horarioRobotica: mantida.horarioRobotica,
              origemHorarioRobotica: mantida.origemHorarioRobotica,
            }
          : robotica
            ? dadosDoResultadoRobotica(robotica)
            : SEM_ROBOTICA),
      };

      const existente = existentes.get(a.rgm);
      if (existente) {
        await tx.usuario.update({
          where: { uuid: existente.uuid },
          data: {
            nome: a.nome,
            ...dadosAlocacao,
            ...(existente.arquivado ? dadosDeReativacao() : {}),
            // Mudou de dia ou de horario de robotica (ou voltou): so conta falta dali em diante.
            ...(existente.arquivado ||
            existente.diaAula !== dadosAlocacao.diaAula ||
            existente.horarioRobotica !== dadosAlocacao.horarioRobotica
              ? { faltasDesde: new Date() }
              : {}),
            ...contatosSoNoVazio(existente, a),
          },
        });
      } else {
        let senha = senhas.get(a.rgm);
        if (!senha) {
          const senhaTemporaria = senhaInicial(a.nome, a.rgm);
          senha = { senhaTemporaria, hash: await hashSenha(senhaTemporaria) };
        }
        await tx.usuario.create({
          data: {
            nome: a.nome,
            rgm: a.rgm,
            senha: senha.hash,
            senhaAlterada: false,
            telefone: a.telefone,
            email: a.email,
            curso: a.curso,
            periodo: a.periodo,
            ...dadosAlocacao,
          },
        });
        credenciais.push({ nome: a.nome, rgm: a.rgm, senhaTemporaria: senha.senhaTemporaria });
      }

      relatorio.push({
        nome: a.nome,
        rgm: a.rgm,
        diaPedido1: a.diaPedido1,
        diaPedido2: a.diaPedido2,
        diaAula: dia?.diaAula ?? null,
        origem: dia?.origem ?? null,
        interesseRobotica: mantida ? mantida.interesseRobotica : !!a.horarioRoboticaPedido,
        horarioRobotica: mantida ? mantida.horarioRobotica : (robotica?.horario ?? null),
        origemRobotica: mantida ? mantida.origemHorarioRobotica : (robotica?.origem ?? null),
      });
    }

    if (opcoes.zerarFrequencia) {
      await tx.usuario.updateMany({
        where: { arquivado: false, eAdmin: false },
        data: { frequencia: 0, frequenciaRobotica: 0, faltasDesde: new Date() },
      });
    }

    return {
      criados: previa.criar.length,
      atualizados: previa.atualizar.length,
      reativados: previa.reativar.length,
      arquivados,
      credenciais,
      linhasInvalidas: previa.invalidas,
      relatorio,
    };
  });

  await removerFotos(fotos);
  return resultado;
}

export async function aplicarImportacaoDaPlanilha(
  spreadsheetIdOuUrl: string,
  opcoes: OpcoesImportacao = {},
): Promise<ResultadoImportacao> {
  return aplicarImportacao(await baixarPlanilhaPublicaComoCsv(spreadsheetIdOuUrl), opcoes);
}
