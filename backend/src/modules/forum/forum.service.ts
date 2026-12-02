import { EstadoMensagem, StatusTopico } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
import { Prisma } from "@prisma/client";
import { lerArquivo } from "../planejamento/armazenamento";
import { chavesDaFoto } from "../usuarios/foto";
import { exigirPodeEscrever, nomeParaExibicao } from "./autor";

export const TOPICOS_POR_PAGINA = 20;
export const MENSAGENS_POR_PAGINA = 50;
const CRIACOES_POR_JANELA = 6;
const JANELA_MS = 5 * 60 * 1000;

export const TEXTO_OCULTA = "Mensagem ocultada pela moderacao.";
export const TEXTO_REMOVIDA = "Mensagem removida.";

let limitador = criarLimitador(CRIACOES_POR_JANELA, JANELA_MS);

/** Zera os contadores de criacao (uso em testes). */
export function reiniciarLimitadorForum(): void {
  limitador = criarLimitador(CRIACOES_POR_JANELA, JANELA_MS);
}

/** Barra (429) quem ja usou as 6 criacoes da janela, sem contar. Chave: uuid da conta. */
export function verificarCriacao(usuarioUuid: string): void {
  limitador.verificar(usuarioUuid);
}

/** Conta uma criacao valida; lanca 429 se passou de 6 na janela. */
export function consumirCriacao(usuarioUuid: string): void {
  limitador.consumir(usuarioUuid);
}

export { exigirPodeEscrever };

/** Entre os autores dados, so quem ainda tem conta ativa com foto aparece (para a miniatura). */
async function autoresComFoto(uuids: Array<string | null>): Promise<Set<string>> {
  const ids = [...new Set(uuids.filter((u): u is string => u !== null))];
  if (ids.length === 0) return new Set();
  const contas = await prisma.usuario.findMany({
    where: { uuid: { in: ids }, arquivado: false, fotoChave: { not: null } },
    select: { uuid: true },
  });
  return new Set(contas.map((c) => c.uuid));
}

function totalPaginas(total: number, porPagina: number): number {
  return Math.max(1, Math.ceil(total / porPagina));
}

export async function listarTopicos(pagina: number) {
  const [topicos, total] = await Promise.all([
    prisma.forumTopico.findMany({
      orderBy: [{ dtaUltimaAtividade: "desc" }, { uuid: "asc" }],
      skip: (pagina - 1) * TOPICOS_POR_PAGINA,
      take: TOPICOS_POR_PAGINA,
    }),
    prisma.forumTopico.count(),
  ]);
  const uuids = topicos.map((t) => t.uuid);
  // Duas consultas para a pagina inteira (sem N+1): respostas agrupadas e mensagens iniciais.
  const [respostas, iniciais] =
    uuids.length === 0
      ? [[], []]
      : await Promise.all([
          prisma.forumMensagem.groupBy({
            by: ["topicoUuid"],
            where: { topicoUuid: { in: uuids }, ehPrimeira: false },
            _count: { _all: true },
          }),
          prisma.forumMensagem.findMany({
            where: { topicoUuid: { in: uuids }, ehPrimeira: true },
            select: { topicoUuid: true, autorUuid: true, autorNome: true, autorAdmin: true },
          }),
        ]);
  const contagem = new Map(respostas.map((r) => [r.topicoUuid, r._count._all]));
  const inicial = new Map(iniciais.map((m) => [m.topicoUuid, m]));
  const comFoto = await autoresComFoto(iniciais.map((m) => m.autorUuid));
  return {
    itens: topicos.map((t) => {
      const m = inicial.get(t.uuid);
      return {
        uuid: t.uuid,
        titulo: t.titulo,
        status: t.status,
        autor: { nome: m?.autorNome ?? "", admin: m?.autorAdmin ?? false },
        autorUuid: m?.autorUuid && comFoto.has(m.autorUuid) ? m.autorUuid : null,
        respostas: contagem.get(t.uuid) ?? 0,
        dtaCriacao: t.dtaCriacao,
        dtaUltimaAtividade: t.dtaUltimaAtividade,
      };
    }),
    pagina,
    totalPaginas: totalPaginas(total, TOPICOS_POR_PAGINA),
  };
}

export async function obterTopico(uuid: string, pagina: number, leitor: { id: string; eAdmin: boolean }) {
  const topico = await prisma.forumTopico.findUnique({ where: { uuid } });
  if (!topico) throw new AppError(404, "Topico nao encontrado.");
  const [mensagens, total] = await Promise.all([
    prisma.forumMensagem.findMany({
      where: { topicoUuid: uuid },
      orderBy: [{ dtaCriacao: "asc" }, { uuid: "asc" }],
      skip: (pagina - 1) * MENSAGENS_POR_PAGINA,
      take: MENSAGENS_POR_PAGINA,
    }),
    prisma.forumMensagem.count({ where: { topicoUuid: uuid } }),
  ]);
  const comFoto = await autoresComFoto(mensagens.map((m) => m.autorUuid));
  return {
    topico: { uuid: topico.uuid, titulo: topico.titulo, status: topico.status, dtaCriacao: topico.dtaCriacao },
    // Montado campo a campo: autor_rgm e outras colunas nunca saem daqui.
    mensagens: mensagens.map((m) => {
      const item: {
        uuid: string;
        autor: { nome: string; admin: boolean };
        autorUuid: string | null;
        texto: string;
        estado: EstadoMensagem;
        editada: boolean;
        minha: boolean;
        dtaCriacao: Date;
        textoOriginal?: string;
      } = {
        uuid: m.uuid,
        autor: { nome: m.autorNome, admin: m.autorAdmin },
        autorUuid: m.autorUuid && comFoto.has(m.autorUuid) ? m.autorUuid : null,
        texto:
          m.estado === EstadoMensagem.OCULTA
            ? TEXTO_OCULTA
            : m.estado === EstadoMensagem.REMOVIDA
              ? TEXTO_REMOVIDA
              : m.texto,
        estado: m.estado,
        editada: m.dtaEdicao !== null,
        minha: m.autorUuid !== null && m.autorUuid === leitor.id,
        dtaCriacao: m.dtaCriacao,
      };
      if (leitor.eAdmin && m.estado === EstadoMensagem.OCULTA) item.textoOriginal = m.texto;
      return item;
    }),
    pagina,
    totalPaginas: totalPaginas(total, MENSAGENS_POR_PAGINA),
  };
}

type Autor = Awaited<ReturnType<typeof exigirPodeEscrever>>;

function dadosDoAutor(autor: Autor) {
  return {
    autorUuid: autor.id,
    autorRgm: autor.rgm,
    autorNome: nomeParaExibicao(autor.nome),
    autorAdmin: autor.eAdmin,
  };
}

export async function criarTopico(autor: Autor, titulo: string, texto: string): Promise<string> {
  const topico = await prisma.forumTopico.create({
    data: {
      titulo,
      mensagens: { create: { ...dadosDoAutor(autor), texto, ehPrimeira: true } },
    },
    select: { uuid: true },
  });
  return topico.uuid;
}

export async function responder(autor: Autor, topicoUuid: string, texto: string): Promise<string> {
  return prisma.$transaction(async (tx) => {
    // O UPDATE trava a linha do topico: uma exclusao simultanea espera, sem mensagem orfa.
    const atualizado = await tx.forumTopico.updateMany({
      where: { uuid: topicoUuid, status: StatusTopico.ABERTO },
      data: { dtaUltimaAtividade: new Date() },
    });
    if (atualizado.count === 0) {
      const existe = await tx.forumTopico.findUnique({ where: { uuid: topicoUuid }, select: { uuid: true } });
      if (!existe) throw new AppError(404, "Topico nao encontrado.");
      throw new AppError(409, "Topico fechado.");
    }
    const m = await tx.forumMensagem.create({
      data: { ...dadosDoAutor(autor), topicoUuid, texto },
      select: { uuid: true },
    });
    return m.uuid;
  });
}

/**
 * Mensagem do autor, ainda visivel. 404 se nao existe, 403 se e de outra pessoa,
 * 409 se ja foi oculta ou removida.
 */
async function mensagemDoAutor(tx: Prisma.TransactionClient, uuid: string, usuarioUuid: string) {
  const m = await tx.forumMensagem.findUnique({ where: { uuid } });
  if (!m) throw new AppError(404, "Mensagem nao encontrada.");
  if (m.autorUuid !== usuarioUuid) throw new AppError(403, "Voce so pode alterar as suas mensagens.");
  if (m.estado !== EstadoMensagem.VISIVEL) throw new AppError(409, "Esta mensagem nao pode mais ser alterada.");
  return m;
}

export async function editarMensagem(autor: Autor, uuid: string, texto: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await mensagemDoAutor(tx, uuid, autor.id);
    // Condicional: uma exclusao ou ocultacao simultanea faz o UPDATE nao achar a linha (409).
    const { count } = await tx.forumMensagem.updateMany({
      where: { uuid, autorUuid: autor.id, estado: EstadoMensagem.VISIVEL },
      data: { texto, dtaEdicao: new Date() },
    });
    if (count === 0) throw new AppError(409, "Esta mensagem nao pode mais ser alterada.");
  });
}

/**
 * Apaga a mensagem do autor. O texto original e sobrescrito por vazio (o autor pediu
 * para apagar: nada fica recuperavel pela API, nem para admin); o nome instantaneo fica.
 * Mensagem inicial: se ha respostas vira REMOVIDA, senao o topico inteiro e excluido.
 * A verificacao de respostas e a escrita ocorrem na mesma transacao, com a linha do
 * topico travada (responder tambem a atualiza), entao nunca sobra resposta orfa.
 */
export async function apagarMensagem(autor: Autor, uuid: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const previa = await tx.forumMensagem.findUnique({ where: { uuid }, select: { topicoUuid: true, ehPrimeira: true } });
    if (!previa) throw new AppError(404, "Mensagem nao encontrada.");
    if (previa.ehPrimeira) {
      await tx.$queryRaw`SELECT uuid FROM forum_topico WHERE uuid = ${previa.topicoUuid} FOR UPDATE`;
    }
    const m = await mensagemDoAutor(tx, uuid, autor.id);
    if (m.ehPrimeira) {
      const respostas = await tx.forumMensagem.count({ where: { topicoUuid: m.topicoUuid, ehPrimeira: false } });
      if (respostas === 0) {
        await tx.forumTopico.deleteMany({ where: { uuid: m.topicoUuid } });
        return;
      }
    }
    const { count } = await tx.forumMensagem.updateMany({
      where: { uuid, autorUuid: autor.id, estado: EstadoMensagem.VISIVEL },
      data: { estado: EstadoMensagem.REMOVIDA, texto: "" },
    });
    if (count === 0) throw new AppError(409, "Esta mensagem nao pode mais ser alterada.");
  });
}

/** Uma denuncia por pessoa; repetir e aceito em silencio. Mensagem oculta/removida nao recebe denuncia nova. */
export async function denunciarMensagem(autor: Autor, uuid: string): Promise<void> {
  const m = await prisma.forumMensagem.findUnique({ where: { uuid }, select: { autorUuid: true, estado: true } });
  if (!m) throw new AppError(404, "Mensagem nao encontrada.");
  if (m.autorUuid === autor.id) throw new AppError(400, "Voce nao pode denunciar a propria mensagem.");
  if (m.estado !== EstadoMensagem.VISIVEL) return;
  try {
    await prisma.forumDenuncia.create({ data: { mensagemUuid: uuid, denuncianteUuid: autor.id } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") return; // ja denunciou (inclusive em pedidos paralelos)
      if (e.code === "P2003") throw new AppError(404, "Mensagem nao encontrada."); // apagada no meio
    }
    throw e;
  }
}

/** Miniatura/foto de um autor: so conta existente, ativa e com foto; tudo mais e o mesmo 404. */
export async function lerFotoDoAutor(uuid: string, tamanho: "mini" | "perfil"): Promise<Buffer> {
  const naoEncontrada = () => new AppError(404, "Foto nao encontrada.");
  const conta = await prisma.usuario.findFirst({
    where: { uuid, arquivado: false, fotoChave: { not: null } },
    select: { fotoChave: true },
  });
  if (!conta?.fotoChave) throw naoEncontrada();
  try {
    return await lerArquivo(chavesDaFoto(conta.fotoChave)[tamanho]);
  } catch {
    throw naoEncontrada();
  }
}
