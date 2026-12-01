import type { Noticia } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import type { EdicaoNoticia, NovaNoticia } from "./noticias.schema";

const POR_PAGINA = 10;

/** Montado campo a campo: coluna nova na tabela nao vaza para o publico. */
function resumoPublico(n: Noticia) {
  return {
    id: n.id,
    titulo: n.titulo,
    resumo: n.resumo,
    publicadaEm: n.publicadaEm,
    temImagem: n.imagemChave !== null,
    imagemDescricao: n.imagemDescricao,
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
  return prisma.noticia.update({
    where: { id },
    data: { ...dados, ...(primeiraPublicacao ? { publicadaEm: new Date() } : {}) },
  });
}

export async function removerNoticia(id: number) {
  await prisma.noticia.delete({ where: { id } });
  return { removidas: 1 };
}
