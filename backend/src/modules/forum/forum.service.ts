import { CategoriaForum, EstadoMensagem, Prisma, StatusTopico, TipoAutor } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarLimitador } from "../../lib/limitador";
import { lerArquivo } from "../planejamento/armazenamento";
import { chavesDaFoto } from "../usuarios/foto";
import { miniaturaDaFotoGoogle } from "../../lib/fotoGoogle";
import { env } from "../../config/env";
import { exigirPodeEscrever, type Autor } from "./autor";

export const TOPICOS_POR_PAGINA = 20;
export const MENSAGENS_POR_PAGINA = 50;
const CRIACOES_POR_JANELA = 6;
const JANELA_MS = 5 * 60 * 1000;
// Visitante (conta aberta a qualquer pessoa com Google): limite mais apertado, por janela e por dia.
const CRIACOES_VISITANTE_POR_JANELA = 4;
const CRIACOES_VISITANTE_POR_DIA = 20;
const DIA_MS = 24 * 60 * 60 * 1000;
// Leitura publica sem sessao valida: por IP, contada a cada requisicao (inclusive 404).
const LEITURAS_POR_MINUTO = 300;
const JANELA_LEITURA_MS = 60 * 1000;
// Miniaturas de autor: contador proprio e folgado (uma turma inteira atras do mesmo IP).
const FOTOS_POR_MINUTO = 600;
export const TOPICOS_NO_SITEMAP = 1000;
export const NOME_VISITANTE_REMOVIDO = "Visitante removido";
const TITULO_VISITANTE_REMOVIDO = "Tópico de visitante removido";

export const TEXTO_OCULTA = "Mensagem ocultada pela moderacao.";
export const TEXTO_REMOVIDA = "Mensagem removida.";

let limitador = criarLimitador(CRIACOES_POR_JANELA, JANELA_MS);
let limitadorVisitante = criarLimitador(CRIACOES_VISITANTE_POR_JANELA, JANELA_MS);
let limitadorVisitanteDia = criarLimitador(CRIACOES_VISITANTE_POR_DIA, DIA_MS);
let limitadorLeitura = criarLimitador(LEITURAS_POR_MINUTO, JANELA_LEITURA_MS);
let limitadorFoto = criarLimitador(FOTOS_POR_MINUTO, JANELA_LEITURA_MS);

/** Zera os contadores de criacao e de leitura (uso em testes). */
export function reiniciarLimitadorForum(): void {
  limitador = criarLimitador(CRIACOES_POR_JANELA, JANELA_MS);
  limitadorVisitante = criarLimitador(CRIACOES_VISITANTE_POR_JANELA, JANELA_MS);
  limitadorVisitanteDia = criarLimitador(CRIACOES_VISITANTE_POR_DIA, DIA_MS);
  limitadorLeitura = criarLimitador(LEITURAS_POR_MINUTO, JANELA_LEITURA_MS);
  limitadorFoto = criarLimitador(FOTOS_POR_MINUTO, JANELA_LEITURA_MS);
}

/**
 * Barra (429) quem ja usou as criacoes da janela (aluno/admin: 6 a cada 5 min; visitante: 4 a cada
 * 5 min e 20 por dia), sem contar. Chave: uuid da conta.
 */
export function verificarCriacao(autor: Pick<Autor, "tipo" | "id">): void {
  if (autor.tipo === TipoAutor.VISITANTE) {
    limitadorVisitante.verificar(autor.id);
    limitadorVisitanteDia.verificar(autor.id);
  } else {
    limitador.verificar(autor.id);
  }
}

/** Conta uma criacao valida (chamar logo depois de verificar e validar, sem await no meio). */
export function consumirCriacao(autor: Pick<Autor, "tipo" | "id">): void {
  if (autor.tipo === TipoAutor.VISITANTE) {
    limitadorVisitante.consumir(autor.id);
    limitadorVisitanteDia.consumir(autor.id);
  } else {
    limitador.consumir(autor.id);
  }
}

/** Conta uma leitura publica do IP; lanca 429 a partir da 301a no minuto. */
export function consumirLeitura(ip: string): void {
  limitadorLeitura.consumir(ip);
}

/** Conta um pedido de miniatura do IP (separado das leituras); lanca 429 a partir do 601o no minuto. */
export function consumirFoto(ip: string): void {
  limitadorFoto.consumir(ip);
}

/** Quem esta lendo: nada (anonimo), conta de aluno/admin ou visitante. Define `minha` e `textoOriginal`. */
export type Leitor = { usuarioId: string; eAdmin: boolean } | { visitanteId: string } | null;

/**
 * Quais contas tem a foto visivel para este leitor: admin ve todas; aluno ve as publicas e a propria;
 * anonimo e visitante, so as publicas. Vale para a miniatura e para o `autorUuid`.
 */
function fotoVisivelPara(leitor: Leitor): Prisma.UsuarioWhereInput {
  if (leitor === null || !("usuarioId" in leitor)) return { fotoPublica: true };
  if (leitor.eAdmin) return {};
  return { OR: [{ fotoPublica: true }, { uuid: leitor.usuarioId }] };
}

/** Quem altera ou apaga: so o necessario para achar "o que e seu". */
export type Identidade = Pick<Autor, "tipo" | "id">;

function ehDoAutor(m: { autorUuid: string | null; autorVisitanteUuid: string | null }, quem: Identidade): boolean {
  return quem.tipo === TipoAutor.VISITANTE ? m.autorVisitanteUuid === quem.id : m.autorUuid === quem.id;
}

function filtroDoAutor(quem: Identidade): Prisma.ForumMensagemWhereInput {
  return quem.tipo === TipoAutor.VISITANTE ? { autorVisitanteUuid: quem.id } : { autorUuid: quem.id };
}

export { exigirPodeEscrever };

/**
 * Entre os autores dados, so quem ainda tem conta ativa com foto visivel para o leitor aparece (para a miniatura).
 */
async function autoresComFoto(uuids: Array<string | null>, leitor: Leitor): Promise<Set<string>> {
  const ids = [...new Set(uuids.filter((u): u is string => u !== null))];
  if (ids.length === 0) return new Set();
  const contas = await prisma.usuario.findMany({
    where: { AND: [{ uuid: { in: ids }, arquivado: false, fotoChave: { not: null } }, fotoVisivelPara(leitor)] },
    select: { uuid: true },
  });
  return new Set(contas.map((c) => c.uuid));
}

/** Visitante so aparece com foto se marcou isso, tem foto no Google e nao esta bloqueado. */
const VISITANTE_COM_FOTO = { fotoPublica: true, fotoGoogle: { not: null }, bloqueado: false } as const;

type Autoria = { autorTipo: TipoAutor; autorUuid: string | null; autorVisitanteUuid: string | null };

/** Para cada mensagem, o id que a tela usa para pedir a miniatura; nulo quando nao ha foto visivel. */
async function idsDeFoto(mensagens: Autoria[], leitor: Leitor): Promise<(m: Autoria) => string | null> {
  const ehVisitante = (m: Autoria) => m.autorTipo === TipoAutor.VISITANTE;
  const idsVisitantes = mensagens.flatMap((m) => (ehVisitante(m) && m.autorVisitanteUuid ? [m.autorVisitanteUuid] : []));
  const [contas, visitantes] = await Promise.all([
    autoresComFoto(mensagens.filter((m) => !ehVisitante(m)).map((m) => m.autorUuid), leitor),
    idsVisitantes.length === 0
      ? []
      : prisma.visitante.findMany({ where: { uuid: { in: idsVisitantes }, ...VISITANTE_COM_FOTO }, select: { uuid: true } }),
  ]);
  const comFoto = new Set([...contas, ...visitantes.map((v) => v.uuid)]);
  return (m) => {
    const id = ehVisitante(m) ? m.autorVisitanteUuid : m.autorUuid;
    return id && comFoto.has(id) ? id : null;
  };
}

function totalPaginas(total: number, porPagina: number): number {
  return Math.max(1, Math.ceil(total / porPagina));
}

export interface FiltroDeTopicos {
  categoria?: CategoriaForum;
  busca?: string;
}

/**
 * A busca ignora maiusculas e acentos ("robotica" acha "Robótica"). O ILIKE do Prisma nao faz isso,
 * entao a comparacao e feita em SQL: o texto do banco passa por translate() (que troca as letras
 * acentuadas, maiusculas ou nao, pelas simples) e lower(); o termo recebe o mesmo tratamento aqui.
 */
export const LETRAS_COM_ACENTO = "áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ";
export const LETRAS_SEM_ACENTO = "aaaaaeeeeiiiiooooouuuucn".repeat(2);

const semAcento = (termo: string) => termo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const BARRA = String.fromCharCode(92);
/** Com a barra na frente, %, _ e a propria barra viram texto comum no LIKE. */
const comoTexto = (termo: string) =>
  Array.from(termo, (c) => (c === "%" || c === "_" || c === BARRA ? BARRA + c : c)).join("");

const dobrar = (coluna: Prisma.Sql) => Prisma.sql`lower(translate(${coluna}, ${LETRAS_COM_ACENTO}, ${LETRAS_SEM_ACENTO}))`;

async function topicosDaBusca(busca: string): Promise<string[]> {
  const padrao = `%${comoTexto(semAcento(busca))}%`;
  // So mensagens visiveis: o que a moderacao escondeu nao pode ser achado pela busca.
  const linhas = await prisma.$queryRaw<{ uuid: string }[]>(Prisma.sql`
    SELECT t.uuid FROM forum_topico t
    WHERE ${dobrar(Prisma.sql`t.titulo`)} LIKE ${padrao}
       OR EXISTS (
         SELECT 1 FROM forum_mensagem m
         WHERE m.topico_uuid = t.uuid AND m.estado = 'VISIVEL'::"EstadoMensagem" AND ${dobrar(Prisma.sql`m.texto`)} LIKE ${padrao}
       )`);
  return linhas.map((l) => l.uuid);
}

async function ondeFiltrar({ categoria, busca }: FiltroDeTopicos): Promise<Prisma.ForumTopicoWhereInput> {
  const onde: Prisma.ForumTopicoWhereInput = categoria ? { categoria } : {};
  if (busca) onde.uuid = { in: await topicosDaBusca(busca) };
  return onde;
}

export async function listarTopicos(pagina: number, leitor: Leitor, filtro: FiltroDeTopicos = {}) {
  const where = await ondeFiltrar(filtro);
  const [topicos, total] = await Promise.all([
    prisma.forumTopico.findMany({
      where,
      orderBy: [{ fixado: "desc" }, { dtaUltimaAtividade: "desc" }, { uuid: "asc" }],
      skip: (pagina - 1) * TOPICOS_POR_PAGINA,
      take: TOPICOS_POR_PAGINA,
    }),
    prisma.forumTopico.count({ where }),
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
            select: { topicoUuid: true, autorUuid: true, autorVisitanteUuid: true, autorNome: true, autorAdmin: true, autorTipo: true },
          }),
        ]);
  const contagem = new Map(respostas.map((r) => [r.topicoUuid, r._count._all]));
  const inicial = new Map(iniciais.map((m) => [m.topicoUuid, m]));
  const idDaFoto = await idsDeFoto(iniciais, leitor);
  return {
    itens: topicos.map((t) => {
      const m = inicial.get(t.uuid);
      return {
        uuid: t.uuid,
        titulo: t.titulo,
        status: t.status,
        categoria: t.categoria,
        fixado: t.fixado,
        autor: { nome: m?.autorNome ?? "", admin: m?.autorAdmin ?? false, tipo: m?.autorTipo ?? TipoAutor.ALUNO },
        autorUuid: m ? idDaFoto(m) : null,
        respostas: contagem.get(t.uuid) ?? 0,
        dtaCriacao: t.dtaCriacao,
        dtaUltimaAtividade: t.dtaUltimaAtividade,
      };
    }),
    pagina,
    totalPaginas: totalPaginas(total, TOPICOS_POR_PAGINA),
  };
}

export async function obterTopico(uuid: string, pagina: number, leitor: Leitor) {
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
  const idDaFoto = await idsDeFoto(mensagens, leitor);
  return {
    topico: {
      uuid: topico.uuid,
      titulo: topico.titulo,
      status: topico.status,
      categoria: topico.categoria,
      fixado: topico.fixado,
      dtaCriacao: topico.dtaCriacao,
    },
    // Montado campo a campo: autor_rgm e outras colunas nunca saem daqui.
    mensagens: mensagens.map((m) => {
      const item: {
        uuid: string;
        autor: { nome: string; admin: boolean; tipo: TipoAutor };
        autorUuid: string | null;
        texto: string;
        estado: EstadoMensagem;
        editada: boolean;
        minha?: boolean;
        dtaCriacao: Date;
        textoOriginal?: string;
      } = {
        uuid: m.uuid,
        autor: { nome: m.autorNome, admin: m.autorAdmin, tipo: m.autorTipo },
        autorUuid: idDaFoto(m),
        texto:
          m.estado === EstadoMensagem.OCULTA
            ? TEXTO_OCULTA
            : m.estado === EstadoMensagem.REMOVIDA
              ? TEXTO_REMOVIDA
              : m.texto,
        estado: m.estado,
        editada: m.dtaEdicao !== null,
        dtaCriacao: m.dtaCriacao,
      };
      // Anonimo nao recebe `minha` nem `textoOriginal`.
      if (leitor !== null) {
        item.minha =
          "visitanteId" in leitor
            ? m.autorVisitanteUuid !== null && m.autorVisitanteUuid === leitor.visitanteId
            : m.autorUuid !== null && m.autorUuid === leitor.usuarioId;
        if (!("visitanteId" in leitor) && leitor.eAdmin && m.estado === EstadoMensagem.OCULTA) item.textoOriginal = m.texto;
      }
      return item;
    }),
    pagina,
    totalPaginas: totalPaginas(total, MENSAGENS_POR_PAGINA),
  };
}

function dadosDoAutor(autor: Autor) {
  const visitante = autor.tipo === TipoAutor.VISITANTE;
  return {
    autorUuid: visitante ? null : autor.id,
    autorVisitanteUuid: visitante ? autor.id : null,
    autorRgm: autor.rgm,
    autorNome: autor.nome,
    autorAdmin: autor.eAdmin,
    autorTipo: autor.tipo,
  };
}

/**
 * Visitante escrevendo: trava (FOR KEY SHARE) a linha da conta durante a transacao. Apagar a conta pega
 * FOR UPDATE nessa mesma linha antes de qualquer outra, entao ou a escrita termina antes (e a exclusao a
 * ve e apaga o texto) ou espera e leva 401 depois, nunca fica texto de conta ja apagada. Sempre primeiro
 * a conta, depois o topico: mesma ordem da exclusao, sem impasse.
 */
async function travarVisitante(tx: Prisma.TransactionClient, autor: Autor): Promise<void> {
  if (autor.tipo !== TipoAutor.VISITANTE) return;
  const linhas = await tx.$queryRaw<Array<{ uuid: string }>>`SELECT uuid FROM visitante WHERE uuid = ${autor.id} AND email <> '' FOR KEY SHARE`;
  if (linhas.length === 0) throw new AppError(401, "Token de autenticacao invalido ou expirado.");
}

export async function criarTopico(
  autor: Autor,
  titulo: string,
  texto: string,
  categoria: CategoriaForum = CategoriaForum.GERAL,
): Promise<string> {
  return prisma.$transaction(async (tx) => {
    await travarVisitante(tx, autor);
    const topico = await tx.forumTopico.create({
      data: {
        titulo,
        categoria,
        mensagens: { create: { ...dadosDoAutor(autor), texto, ehPrimeira: true } },
      },
      select: { uuid: true },
    });
    return topico.uuid;
  });
}

export async function responder(autor: Autor, topicoUuid: string, texto: string): Promise<string> {
  return prisma.$transaction(async (tx) => {
    await travarVisitante(tx, autor);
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
async function mensagemDoAutor(tx: Prisma.TransactionClient, uuid: string, quem: Identidade) {
  const m = await tx.forumMensagem.findUnique({ where: { uuid } });
  if (!m) throw new AppError(404, "Mensagem nao encontrada.");
  if (!ehDoAutor(m, quem)) throw new AppError(403, "Voce so pode alterar as suas mensagens.");
  if (m.estado !== EstadoMensagem.VISIVEL) throw new AppError(409, "Esta mensagem nao pode mais ser alterada.");
  return m;
}

export async function editarMensagem(autor: Autor, uuid: string, texto: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await mensagemDoAutor(tx, uuid, autor);
    // Condicional: uma exclusao ou ocultacao simultanea faz o UPDATE nao achar a linha (409).
    const { count } = await tx.forumMensagem.updateMany({
      where: { uuid, ...filtroDoAutor(autor), estado: EstadoMensagem.VISIVEL },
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
async function removerMensagem(uuid: string, quem: { autor: Identidade } | { admin: true }): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const previa = await tx.forumMensagem.findUnique({ where: { uuid }, select: { topicoUuid: true, ehPrimeira: true } });
    if (!previa) throw new AppError(404, "Mensagem nao encontrada.");
    if (previa.ehPrimeira) {
      await tx.$queryRaw`SELECT uuid FROM forum_topico WHERE uuid = ${previa.topicoUuid} FOR UPDATE`;
    }
    const m = await tx.forumMensagem.findUnique({ where: { uuid } });
    if (!m) throw new AppError(404, "Mensagem nao encontrada.");
    if ("autor" in quem) {
      if (!ehDoAutor(m, quem.autor)) throw new AppError(403, "Voce so pode alterar as suas mensagens.");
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
        "autor" in quem
          ? { uuid, ...filtroDoAutor(quem.autor), estado: EstadoMensagem.VISIVEL }
          : { uuid, estado: { in: [EstadoMensagem.VISIVEL, EstadoMensagem.OCULTA] } },
      data: { estado: EstadoMensagem.REMOVIDA, texto: "" },
    });
    if (count === 0) {
      if ("autor" in quem) throw new AppError(409, "Esta mensagem nao pode mais ser alterada.");
      return; // admin: outra remocao concorrente ja fez o servico
    }
    await tx.forumDenuncia.updateMany({ where: { mensagemUuid: uuid, resolvida: false }, data: { resolvida: true } });
  });
}

export const apagarMensagem = (autor: Identidade, uuid: string) => removerMensagem(uuid, { autor });
export const removerMensagemComoAdmin = (uuid: string) => removerMensagem(uuid, { admin: true });

/**
 * Uma denuncia por pessoa; repetir e aceito em silencio. Mensagem oculta/removida nao recebe denuncia nova.
 * Se a denuncia anterior da mesma pessoa ja foi resolvida pelo admin, ela e reaberta (nova data):
 * senao uma mensagem "mantida" nunca mais poderia voltar a fila.
 */
export async function denunciarMensagem(autor: Autor, uuid: string): Promise<void> {
  const m = await prisma.forumMensagem.findUnique({
    where: { uuid },
    select: { autorUuid: true, autorVisitanteUuid: true, estado: true },
  });
  if (!m) throw new AppError(404, "Mensagem nao encontrada.");
  if (ehDoAutor(m, autor)) throw new AppError(400, "Voce nao pode denunciar a propria mensagem.");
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

/**
 * Miniatura de um autor (so a mini, nunca a foto grande): conta existente, ativa, com foto, e com a foto
 * publica OU pedida pelo dono ou por um admin; tudo mais e o mesmo 404.
 */
export async function lerFotoDoAutor(uuid: string, leitor: Leitor): Promise<Buffer> {
  const naoEncontrada = () => new AppError(404, "Foto nao encontrada.");
  const conta = await prisma.usuario.findFirst({
    where: { AND: [{ uuid, arquivado: false, fotoChave: { not: null } }, fotoVisivelPara(leitor)] },
    select: { fotoChave: true },
  });
  if (!conta?.fotoChave) {
    const visitante = await prisma.visitante.findFirst({
      where: { uuid, ...VISITANTE_COM_FOTO },
      select: { fotoGoogle: true },
    });
    if (!visitante?.fotoGoogle) throw naoEncontrada();
    try {
      return await miniaturaDaFotoGoogle(visitante.fotoGoogle);
    } catch {
      throw naoEncontrada();
    }
  }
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
      autor_tipo: TipoAutor;
      texto: string;
      estado: EstadoMensagem;
      n: bigint;
      primeira: Date;
    }>
  >`
    SELECT m.uuid AS mensagem_uuid, m.topico_uuid, t.titulo, m.autor_nome, m.autor_admin, m.autor_tipo, m.texto, m.estado,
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
    autor: { nome: l.autor_nome, admin: l.autor_admin, tipo: l.autor_tipo },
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

/** Fixar/desafixar e mover de categoria nao mexem na ultima atividade. */
export async function organizarTopico(uuid: string, dados: { fixado?: boolean; categoria?: CategoriaForum }): Promise<void> {
  const { count } = await prisma.forumTopico.updateMany({ where: { uuid }, data: dados });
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

/**
 * Bloqueia o autor de uma mensagem: aluno pelo RGM guardado nela (nunca devolvido, funciona mesmo com a
 * conta excluida); visitante pela propria conta (coluna `bloqueado`). Admin e recusado (400).
 */
export async function bloquearAutorDaMensagem(uuid: string, adminUuid: string): Promise<void> {
  const m = await prisma.forumMensagem.findUnique({
    where: { uuid },
    select: { autorRgm: true, autorTipo: true, autorVisitanteUuid: true },
  });
  if (!m) throw new AppError(404, "Mensagem nao encontrada.");
  if (m.autorTipo === TipoAutor.VISITANTE) {
    // Conta apagada: a mensagem ja esta anonima e nao ha quem bloquear.
    if (!m.autorVisitanteUuid) throw new AppError(409, "O autor desta mensagem nao existe mais.");
    const { count } = await prisma.visitante.updateMany({ where: { uuid: m.autorVisitanteUuid }, data: { bloqueado: true } });
    if (count === 0) throw new AppError(409, "O autor desta mensagem nao existe mais.");
    return;
  }
  if (!m.autorRgm) throw new AppError(409, "Esta mensagem nao tem RGM para bloquear.");
  await bloquearRgm(m.autorRgm, adminUuid);
}

export async function desbloquearRgm(rgm: string): Promise<void> {
  await prisma.forumBloqueio.deleteMany({ where: { rgm } });
}

// ---------------------------------------------------------------------------
// Conta de visitante apagada (pela propria pessoa ou pelo admin)
// ---------------------------------------------------------------------------

/**
 * Apaga tudo o que o visitante deixou no forum e a propria conta, DENTRO da transacao dada:
 *  1. trava a linha da conta (FOR UPDATE): escritas em andamento terminam antes e as novas esperam e
 *     levam 401 (ver `travarVisitante`);
 *  2. trava, em ordem fixa, os topicos onde ele escreveu (o mesmo bloqueio de linha do topico que
 *     `responder` e a remocao de mensagem usam): respostas de terceiros ou entram antes (e o topico
 *     fica) ou esperam e levam 404 se o topico for excluido;
 *  3. exclui os topicos que ficariam sem nenhuma outra mensagem;
 *  4. nas demais mensagens: texto apagado, estado REMOVIDA, autor "Visitante removido", sem vinculo
 *     com a conta; resolve as denuncias dessas mensagens;
 *  5. remove a conta. Com `manterBloqueio` (a propria pessoa apagando) e a conta bloqueada, a linha fica
 *     so com google_sub e o bloqueio (e-mail vazio), para o mesmo Google nao voltar desbloqueado.
 * Nos topicos que ele criou e que ficam, o titulo (escrito por ele) tambem e substituido.
 * Devolve false se a conta ja nao existe (nada a fazer).
 */
export async function apagarRastrosDoVisitante(
  tx: Prisma.TransactionClient,
  visitanteUuid: string,
  { manterBloqueio }: { manterBloqueio: boolean },
): Promise<boolean> {
  const conta = await tx.$queryRaw<Array<{ bloqueado: boolean }>>`SELECT bloqueado FROM visitante WHERE uuid = ${visitanteUuid} FOR UPDATE`;
  if (conta.length === 0) return false;

  const travados = await tx.$queryRaw<Array<{ uuid: string }>>`
    SELECT t.uuid FROM forum_topico t
    WHERE t.uuid IN (SELECT m.topico_uuid FROM forum_mensagem m WHERE m.autor_visitante_uuid = ${visitanteUuid})
    ORDER BY t.uuid
    FOR UPDATE`;
  const topicos = travados.map((t) => t.uuid);

  if (topicos.length > 0) {
    const comOutros = await tx.forumMensagem.groupBy({
      by: ["topicoUuid"],
      where: {
        topicoUuid: { in: topicos },
        OR: [{ autorVisitanteUuid: null }, { autorVisitanteUuid: { not: visitanteUuid } }],
      },
    });
    const mantidos = new Set(comOutros.map((g) => g.topicoUuid));
    // Mensagens e denuncias dos topicos excluidos saem em cascata.
    await tx.forumTopico.deleteMany({ where: { uuid: { in: topicos.filter((t) => !mantidos.has(t)) } } });
  }

  await tx.forumTopico.updateMany({
    where: { mensagens: { some: { autorVisitanteUuid: visitanteUuid, ehPrimeira: true } } },
    data: { titulo: TITULO_VISITANTE_REMOVIDO },
  });

  const restantes = await tx.forumMensagem.findMany({ where: { autorVisitanteUuid: visitanteUuid }, select: { uuid: true } });
  if (restantes.length > 0) {
    const ids = restantes.map((m) => m.uuid);
    await tx.forumMensagem.updateMany({
      where: { uuid: { in: ids } },
      data: { estado: EstadoMensagem.REMOVIDA, texto: "", autorNome: NOME_VISITANTE_REMOVIDO, autorVisitanteUuid: null },
    });
    await tx.forumDenuncia.updateMany({ where: { mensagemUuid: { in: ids }, resolvida: false }, data: { resolvida: true } });
  }
  if (manterBloqueio && conta[0].bloqueado) {
    await tx.visitante.update({
      where: { uuid: visitanteUuid },
      data: { email: "", nome: NOME_VISITANTE_REMOVIDO, fotoGoogle: null, fotoPublica: false },
    });
  } else {
    await tx.visitante.deleteMany({ where: { uuid: visitanteUuid } });
  }
  return true;
}

// ---------------------------------------------------------------------------
// Sitemap (publico)
// ---------------------------------------------------------------------------
function escaparXml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** A pagina /forum e ate 1.000 topicos mais recentes: so a URL e a data da ultima atividade, nenhum dado pessoal. */
export async function montarSitemap(): Promise<string> {
  const topicos = await prisma.forumTopico.findMany({
    orderBy: [{ dtaUltimaAtividade: "desc" }, { uuid: "asc" }],
    take: TOPICOS_NO_SITEMAP,
    select: { uuid: true, dtaUltimaAtividade: true },
  });
  const urls = [
    `  <url>\n    <loc>${escaparXml(`${env.frontendUrl}/forum`)}</loc>\n  </url>`,
    ...topicos.map(
      (t) =>
        `  <url>\n    <loc>${escaparXml(`${env.frontendUrl}/forum/${t.uuid}`)}</loc>\n    <lastmod>${t.dtaUltimaAtividade.toISOString()}</lastmod>\n  </url>`,
    ),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}
