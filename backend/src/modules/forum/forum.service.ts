import { EstadoMensagem, Prisma, StatusTopico } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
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
    autorTipo: autor.eAdmin ? ("ADMIN" as const) : ("ALUNO" as const),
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
 * Remove uma mensagem: o texto e sobrescrito por vazio (nada fica recuperavel pela API, nem
 * para admin); o nome instantaneo fica e as denuncias abertas se resolvem na mesma transacao.
 * Mensagem inicial: se ha respostas vira REMOVIDA, senao o topico inteiro e excluido.
 * A verificacao de respostas e a escrita ocorrem na mesma transacao, com a linha do
 * topico travada (responder tambem a atualiza), entao nunca sobra resposta orfa.
 *
 * Autor: so a propria mensagem ainda VISIVEL (404 / 403 / 409). Nao exige conta ativa nem
 * desbloqueada: apagar o que e seu e sempre possivel.
 * Admin: qualquer mensagem VISIVEL ou OCULTA; ja REMOVIDA e no-op (204); inexistente 404.
 */
async function removerMensagem(uuid: string, quem: { autorId: string } | { admin: true }): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const previa = await tx.forumMensagem.findUnique({ where: { uuid }, select: { topicoUuid: true, ehPrimeira: true } });
    if (!previa) throw new AppError(404, "Mensagem nao encontrada.");
    if (previa.ehPrimeira) {
      await tx.$queryRaw`SELECT uuid FROM forum_topico WHERE uuid = ${previa.topicoUuid} FOR UPDATE`;
    }
    const m = await tx.forumMensagem.findUnique({ where: { uuid } });
    if (!m) throw new AppError(404, "Mensagem nao encontrada.");
    if ("autorId" in quem) {
      if (m.autorUuid !== quem.autorId) throw new AppError(403, "Voce so pode alterar as suas mensagens.");
      if (m.estado !== EstadoMensagem.VISIVEL) throw new AppError(409, "Esta mensagem nao pode mais ser alterada.");
    } else if (m.estado === EstadoMensagem.REMOVIDA) {
      return;
    }
    if (m.ehPrimeira) {
      const respostas = await tx.forumMensagem.count({ where: { topicoUuid: m.topicoUuid, ehPrimeira: false } });
      if (respostas === 0) {
        await tx.forumTopico.deleteMany({ where: { uuid: m.topicoUuid } });
        return;
      }
    }
    const { count } = await tx.forumMensagem.updateMany({
      where:
        "autorId" in quem
          ? { uuid, autorUuid: quem.autorId, estado: EstadoMensagem.VISIVEL }
          : { uuid, estado: { in: [EstadoMensagem.VISIVEL, EstadoMensagem.OCULTA] } },
      data: { estado: EstadoMensagem.REMOVIDA, texto: "" },
    });
    if (count === 0) {
      if ("autorId" in quem) throw new AppError(409, "Esta mensagem nao pode mais ser alterada.");
      return; // admin: outra remocao concorrente ja fez o servico
    }
    await tx.forumDenuncia.updateMany({ where: { mensagemUuid: uuid, resolvida: false }, data: { resolvida: true } });
  });
}

export const apagarMensagem = (autorId: string, uuid: string) => removerMensagem(uuid, { autorId });
export const removerMensagemComoAdmin = (uuid: string) => removerMensagem(uuid, { admin: true });

/**
 * Uma denuncia por pessoa; repetir e aceito em silencio. Mensagem oculta/removida nao recebe denuncia nova.
 * Se a denuncia anterior da mesma pessoa ja foi resolvida pelo admin, ela e reaberta (nova data):
 * senao uma mensagem "mantida" nunca mais poderia voltar a fila.
 */
export async function denunciarMensagem(autor: Autor, uuid: string): Promise<void> {
  const m = await prisma.forumMensagem.findUnique({ where: { uuid }, select: { autorUuid: true, estado: true } });
  if (!m) throw new AppError(404, "Mensagem nao encontrada.");
  if (m.autorUuid === autor.id) throw new AppError(400, "Voce nao pode denunciar a propria mensagem.");
  if (m.estado !== EstadoMensagem.VISIVEL) return;
  try {
    await prisma.forumDenuncia.create({ data: { mensagemUuid: uuid, denuncianteUuid: autor.id } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") {
        // ja denunciou (inclusive em pedidos paralelos): so reabre se a anterior estava resolvida
        await prisma.forumDenuncia.updateMany({
          where: { mensagemUuid: uuid, denuncianteUuid: autor.id, resolvida: true },
          data: { resolvida: false, dtaCriacao: new Date() },
        });
        return;
      }
      if (e.code === "P2003") throw new AppError(404, "Mensagem nao encontrada."); // apagada no meio
    }
    throw e;
  }
}

/** Miniatura de um autor (so a mini, nunca a foto grande): so conta existente, ativa e com foto; tudo mais e o mesmo 404. */
export async function lerFotoDoAutor(uuid: string): Promise<Buffer> {
  const naoEncontrada = () => new AppError(404, "Foto nao encontrada.");
  const conta = await prisma.usuario.findFirst({
    where: { uuid, arquivado: false, fotoChave: { not: null } },
    select: { fotoChave: true },
  });
  if (!conta?.fotoChave) throw naoEncontrada();
  try {
    return await lerArquivo(chavesDaFoto(conta.fotoChave).mini);
  } catch (erro) {
    // O 404 e identico para quem pede, mas falha que nao seja "arquivo nao existe" fica no log.
    if (!(erro instanceof AppError && erro.status === 404)) console.error("Falha ao ler foto do autor:", erro);
    throw naoEncontrada();
  }
}

// ---------------------------------------------------------------------------
// Moderacao do admin
// ---------------------------------------------------------------------------

/**
 * Fila de denuncias: mensagens com denuncias nao resolvidas, exceto as REMOVIDAS,
 * da mais denunciada para a menos (empate: a que foi denunciada primeiro). Uma consulta so.
 * `texto` e o original (VISIVEL ou OCULTA); so o admin chega aqui.
 */
export async function listarDenuncias() {
  const linhas = await prisma.$queryRaw<
    Array<{
      mensagem_uuid: string;
      topico_uuid: string;
      titulo: string;
      autor_nome: string;
      autor_admin: boolean;
      texto: string;
      estado: EstadoMensagem;
      n: bigint;
      primeira: Date;
    }>
  >`
    SELECT m.uuid AS mensagem_uuid, m.topico_uuid, t.titulo, m.autor_nome, m.autor_admin, m.texto, m.estado,
           count(*) AS n, min(d.dta_criacao) AS primeira
    FROM forum_denuncia d
    JOIN forum_mensagem m ON m.uuid = d.mensagem_uuid
    JOIN forum_topico t ON t.uuid = m.topico_uuid
    WHERE d.resolvida = false AND m.estado <> 'REMOVIDA'
    GROUP BY m.uuid, t.uuid
    ORDER BY n DESC, primeira ASC, m.uuid ASC`;
  return linhas.map((l) => ({
    mensagemUuid: l.mensagem_uuid,
    topicoUuid: l.topico_uuid,
    topicoTitulo: l.titulo,
    autor: { nome: l.autor_nome, admin: l.autor_admin },
    texto: l.texto,
    estado: l.estado,
    denuncias: Number(l.n),
    primeiraEm: l.primeira.toISOString(),
  }));
}

/**
 * VISIVEL -> OCULTA (resolve as denuncias na mesma transacao). Ja OCULTA: so resolve denuncias antigas.
 * REMOVIDA: 409, nada muda. UPDATE condicional: se o autor apagar no meio, vira 409, nunca 500.
 */
export async function ocultarMensagem(uuid: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.forumMensagem.updateMany({
      where: { uuid, estado: EstadoMensagem.VISIVEL },
      data: { estado: EstadoMensagem.OCULTA },
    });
    if (count > 0) {
      await tx.forumDenuncia.updateMany({ where: { mensagemUuid: uuid, resolvida: false }, data: { resolvida: true } });
      return;
    }
    const m = await tx.forumMensagem.findUnique({ where: { uuid }, select: { estado: true } });
    if (!m) throw new AppError(404, "Mensagem nao encontrada.");
    if (m.estado === EstadoMensagem.REMOVIDA) throw new AppError(409, "Mensagem ja removida.");
    // Ja OCULTA: nada a mudar, mas denuncias antigas ainda abertas se resolvem.
    await tx.forumDenuncia.updateMany({ where: { mensagemUuid: uuid, resolvida: false }, data: { resolvida: true } });
  });
}

/** So OCULTA -> VISIVEL. Ja VISIVEL: so resolve as denuncias abertas (descartar). REMOVIDA: 409 (o texto nao existe mais). */
export async function restaurarMensagem(uuid: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.forumMensagem.updateMany({
      where: { uuid, estado: EstadoMensagem.OCULTA },
      data: { estado: EstadoMensagem.VISIVEL },
    });
    if (count > 0) return;
    const m = await tx.forumMensagem.findUnique({ where: { uuid }, select: { estado: true } });
    if (!m) throw new AppError(404, "Mensagem nao encontrada.");
    if (m.estado === EstadoMensagem.REMOVIDA) throw new AppError(409, "Mensagem ja removida.");
    // Ja VISIVEL: restaurar tambem serve para descartar denuncias de uma mensagem denunciada sem motivo.
    await tx.forumDenuncia.updateMany({ where: { mensagemUuid: uuid, resolvida: false }, data: { resolvida: true } });
  });
}

/** Fechar/abrir e idempotente; 404 so se o topico nao existe. */
export async function definirStatusTopico(uuid: string, status: StatusTopico): Promise<void> {
  const { count } = await prisma.forumTopico.updateMany({ where: { uuid }, data: { status } });
  if (count === 0) throw new AppError(404, "Topico nao encontrado.");
}

/** Exclui o topico; mensagens e denuncias saem em cascata. */
export async function excluirTopico(uuid: string): Promise<void> {
  const { count } = await prisma.forumTopico.deleteMany({ where: { uuid } });
  if (count === 0) throw new AppError(404, "Topico nao encontrado.");
}

export async function listarBloqueios() {
  return prisma.forumBloqueio.findMany({
    orderBy: [{ dtaCriacao: "desc" }, { rgm: "asc" }],
    select: { rgm: true, dtaCriacao: true },
  });
}

const MSG_BLOQUEAR_ADMIN = "Nao e possivel bloquear um administrador.";

/**
 * Bloqueia pelo RGM (vale mesmo sem conta ou com a conta recriada). Repetir e no-op. Admin: 400.
 * Devolve se existe conta com esse RGM, para a tela avisar de erro de digitacao (o bloqueio e criado mesmo assim).
 */
export async function bloquearRgm(rgm: string, adminUuid: string): Promise<{ contaExiste: boolean }> {
  const conta = await prisma.usuario.findUnique({ where: { rgm }, select: { eAdmin: true } });
  if (conta?.eAdmin) throw new AppError(400, MSG_BLOQUEAR_ADMIN);
  await prisma.forumBloqueio.createMany({ data: [{ rgm, bloqueadoPor: adminUuid }], skipDuplicates: true });
  return { contaExiste: conta !== null };
}

/** Bloqueia o autor de uma mensagem pelo RGM guardado nela (nunca devolvido). Funciona mesmo com a conta excluida. */
export async function bloquearAutorDaMensagem(uuid: string, adminUuid: string): Promise<void> {
  const m = await prisma.forumMensagem.findUnique({ where: { uuid }, select: { autorRgm: true } });
  if (!m) throw new AppError(404, "Mensagem nao encontrada.");
  // Mensagem de visitante nao tem RGM; o bloqueio de visitante entra na Task 2.
  if (!m.autorRgm) throw new AppError(409, "Esta mensagem nao tem RGM para bloquear.");
  await bloquearRgm(m.autorRgm, adminUuid);
}

export async function desbloquearRgm(rgm: string): Promise<void> {
  await prisma.forumBloqueio.deleteMany({ where: { rgm } });
}
