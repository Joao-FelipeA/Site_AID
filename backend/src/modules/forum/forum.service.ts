import { EstadoMensagem, StatusTopico } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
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
