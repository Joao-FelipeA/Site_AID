import type { Noticia } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { lerArquivo, removerArquivo, tipoVisualizavel } from "../planejamento/armazenamento";
import { CHAVE_IMAGEM } from "./imagem";
import type { EdicaoNoticia, NovaNoticia } from "./noticias.schema";

const POR_PAGINA = 10;

/** So apaga o que for imagem de noticia: o armazenamento tambem guarda os materiais. */
async function apagarImagem(chave: string | null): Promise<void> {
  if (chave && CHAVE_IMAGEM.test(chave)) await removerArquivo(chave);
}

async function lerImagem(chave: string | null | undefined) {
  // Confere de novo na saida: um material do planejamento nunca sai por aqui.
  if (!chave || !CHAVE_IMAGEM.test(chave)) throw new AppError(404, "Imagem nao encontrada.");
  return { conteudo: await lerArquivo(chave), tipo: tipoVisualizavel(chave)! };
}

export async function imagemPublicada(id: number) {
  const noticia = await prisma.noticia.findFirst({ where: { id, publicada: true } });
  return lerImagem(noticia?.imagemChave);
}

/** Para o admin: inclui a imagem de rascunho. */
export async function imagemDaNoticia(id: number) {
  const noticia = await prisma.noticia.findUnique({ where: { id } });
  return lerImagem(noticia?.imagemChave);
}

const TAMANHO_DO_TRECHO = 280;

/** Comeco do texto, em uma linha so, cortado no fim de uma palavra. */
export function trechoDe(texto: string): string {
  const corrido = texto.replace(/\s+/g, " ").trim();
  if (corrido.length <= TAMANHO_DO_TRECHO) return corrido;
  const corte = corrido.slice(0, TAMANHO_DO_TRECHO + 1);
  const espaco = corte.lastIndexOf(" ");
  return `${corte.slice(0, espaco > 0 ? espaco : TAMANHO_DO_TRECHO)}…`;
}

/** Montado campo a campo: coluna nova na tabela nao vaza para o publico. */
function resumoPublico(n: Noticia) {
  return {
    id: n.id,
    titulo: n.titulo,
    resumo: n.resumo,
    publicadaEm: n.publicadaEm,
    temImagem: n.imagemChave !== null,
    imagemDescricao: n.imagemDescricao,
    trecho: trechoDe(n.texto),
  };
}

export async function listarPublicadas(pagina: number) {
  const where = { publicada: true };
  const [noticias, total] = await Promise.all([
    prisma.noticia.findMany({
      where,
      orderBy: [{ publicadaEm: "desc" }, { id: "desc" }],
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
    prisma.noticia.count({ where }),
  ]);
  return {
    itens: noticias.map(resumoPublico),
    pagina,
    totalPaginas: Math.max(1, Math.ceil(total / POR_PAGINA)),
  };
}

/** Rascunho responde igual a uma noticia que nao existe. */
export async function obterPublicada(id: number) {
  const noticia = await prisma.noticia.findFirst({ where: { id, publicada: true } });
  if (!noticia) throw new AppError(404, "Noticia nao encontrada.");
  return { ...resumoPublico(noticia), texto: noticia.texto };
}

/** Para o admin: todas, inclusive rascunhos, das criadas mais recentemente para as mais antigas. */
export function listarTodas() {
  return prisma.noticia.findMany({ orderBy: [{ criadaEm: "desc" }, { id: "desc" }] });
}

export function criarNoticia(dados: NovaNoticia) {
  return prisma.noticia.create({
    data: { ...dados, publicadaEm: dados.publicada ? new Date() : null },
  });
}

export async function atualizarNoticia(id: number, dados: EdicaoNoticia) {
  const atual = await prisma.noticia.findUniqueOrThrow({ where: { id } });
  // A data e gravada so na primeira publicacao.
  const primeiraPublicacao = dados.publicada === true && atual.publicadaEm === null;
  const noticia = await prisma.noticia.update({
    where: { id },
    data: { ...dados, ...(primeiraPublicacao ? { publicadaEm: new Date() } : {}) },
  });
  // O arquivo antigo so sai depois que o banco confirmou a troca.
  if (atual.imagemChave !== noticia.imagemChave) await apagarImagem(atual.imagemChave);
  return noticia;
}

export async function removerNoticia(id: number) {
  const { imagemChave } = await prisma.noticia.delete({ where: { id } });
  await apagarImagem(imagemChave);
  return { removidas: 1 };
}
