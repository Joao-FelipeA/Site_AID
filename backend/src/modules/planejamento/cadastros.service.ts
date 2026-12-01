import { z } from "zod";
import { prisma } from "../../lib/prisma";
import * as s from "./planejamento.schema";
import { sincronizarTodos, transacao } from "./semestres.service";
import { registrar } from "./registro";
import { removerArquivo, usandoSupabase } from "./armazenamento";
import { env } from "../../config/env";

interface Recurso {
  criar(corpo: unknown): Promise<unknown>;
  atualizar(id: number, corpo: unknown): Promise<unknown>;
  remover(id: number): Promise<unknown>;
}

/** CRUD com validacao e anotacao no historico. */
function cadastro<E extends z.ZodRawShape>(entidade: string, rotulo: string, schema: z.ZodObject<E>, modelo: any): Recurso {
  const nomeDe = (r: any) => r.nome ?? r.titulo ?? "";
  return {
    async criar(corpo) {
      const registro = await modelo.create({ data: schema.parse(corpo) });
      await registrar(prisma, entidade, `${rotulo} "${nomeDe(registro)}": cadastro`);
      return registro;
    },
    async atualizar(id, corpo) {
      return modelo.update({ where: { id }, data: schema.partial().parse(corpo) });
    },
    async remover(id) {
      const registro = await modelo.delete({ where: { id } });
      await registrar(prisma, entidade, `${rotulo} "${nomeDe(registro)}": exclusao`);
      return { removidos: 1 };
    },
  };
}

// Mudar uma turma reorganiza os calendarios dos semestres.
const horarios: Recurso = {
  criar: (corpo) => prisma.planHorario.create({ data: s.horarioSchema.parse(corpo) }),
  atualizar(id, corpo) {
    const dados = s.horarioSchema.partial().parse(corpo);
    return transacao(async (tx) => {
      await tx.planHorario.update({ where: { id }, data: dados });
      return { id, sincronizacao: await sincronizarTodos(tx) };
    });
  },
  remover(id) {
    return transacao(async (tx) => {
      await tx.planHorario.delete({ where: { id } });
      return { removidos: 1, sincronizacao: await sincronizarTodos(tx) };
    });
  },
};

const atividadesBase = cadastro("atividade", "Atividade", s.atividadeSchema, prisma.planAtividade);
const atividades: Recurso = {
  ...atividadesBase,
  criar(corpo) {
    const dados = s.atividadeSchema.parse(corpo);
    return prisma.planAtividade.create({
      data: { ...dados, concluidaEm: dados.status === "concluida" ? new Date() : null },
    });
  },
  async atualizar(id, corpo) {
    const dados = s.atividadeSchema.partial().parse(corpo);
    const atual = await prisma.planAtividade.findUniqueOrThrow({ where: { id } });
    const mudouStatus = dados.status !== undefined && dados.status !== atual.status;
    const atividade = await prisma.planAtividade.update({
      where: { id },
      data: { ...dados, ...(mudouStatus ? { concluidaEm: dados.status === "concluida" ? new Date() : null } : {}) },
    });
    if (mudouStatus) {
      await registrar(prisma, "atividade", `Atividade "${atual.nome}": ${atual.status} para ${dados.status}`, atividade.aulaId ?? undefined);
    }
    return atividade;
  },
};

/** Converte o corpo da API ({ arquivo }) nas colunas do banco. */
const colunasDoArquivo = (arquivo?: z.infer<typeof s.arquivoSchema>) =>
  arquivo ? { arquivoChave: arquivo.chave, arquivoNome: arquivo.nome, tamanho: arquivo.tamanho } : {};

const materiais: Recurso = {
  async criar(corpo) {
    const { arquivo, ...dados } = s.materialSchema.parse(corpo);
    const material = await prisma.planMaterial.create({ data: { ...dados, ...colunasDoArquivo(arquivo) } });
    await registrar(prisma, "material", `Material "${material.nome}": cadastro`, material.aulaId ?? undefined);
    return material;
  },
  async atualizar(id, corpo) {
    const { arquivo, ...dados } = s.materialSchema.partial().parse(corpo);
    const atual = await prisma.planMaterial.findUniqueOrThrow({ where: { id } });
    const material = await prisma.planMaterial.update({ where: { id }, data: { ...dados, ...colunasDoArquivo(arquivo) } });
    if (arquivo && atual.arquivoChave && atual.arquivoChave !== arquivo.chave) await removerArquivo(atual.arquivoChave);
    return material;
  },
  async remover(id) {
    const material = await prisma.planMaterial.delete({ where: { id } });
    if (material.arquivoChave) await removerArquivo(material.arquivoChave);
    await registrar(prisma, "material", `Material "${material.nome}": exclusao`);
    return { removidos: 1 };
  },
};

export const RECURSOS: Record<string, Recurso> = {
  horarios,
  modulos: cadastro("modulo", "Modulo", s.moduloSchema, prisma.planModulo),
  conteudos: cadastro("conteudo", "Conteudo", s.conteudoSchema, prisma.planConteudo),
  atividades,
  compromissos: cadastro("compromisso", "Compromisso", s.compromissoSchema, prisma.planCompromisso),
  materiais,
};

export function definirDatasSemAula(datas: { data: string; motivo?: string }[]) {
  const unicas = [...new Map(datas.map((d) => [d.data, d])).values()];
  return transacao(async (tx) => {
    await tx.planDataBloqueada.deleteMany();
    await tx.planDataBloqueada.createMany({ data: unicas });
    return { sincronizacao: await sincronizarTodos(tx) };
  });
}

/** Tudo de uma vez: o volume e pequeno e as telas cruzam varios cadastros. */
export async function obterEstado(historicoCompleto = false) {
  const [horariosTodos, modulos, conteudos, semestres, cursos, itens, aulas, atividadesTodas, materiaisTodos, compromissos, datasSemAula, registros] =
    await Promise.all([
      prisma.planHorario.findMany({ orderBy: [{ diaSemana: "asc" }, { inicio: "asc" }] }),
      prisma.planModulo.findMany({ orderBy: [{ ordem: "asc" }, { id: "asc" }] }),
      prisma.planConteudo.findMany({ orderBy: [{ moduloId: "asc" }, { ordem: "asc" }, { id: "asc" }] }),
      prisma.planSemestre.findMany({ orderBy: [{ ano: "desc" }, { periodo: "desc" }] }),
      prisma.planCurso.findMany({ orderBy: [{ semestreId: "asc" }, { ordem: "asc" }, { id: "asc" }] }),
      prisma.planItem.findMany({ orderBy: [{ cursoId: "asc" }, { ordem: "asc" }, { id: "asc" }] }),
      prisma.planAula.findMany({
        orderBy: [{ data: "asc" }, { inicio: "asc" }, { id: "asc" }],
        include: {
          conteudos: { select: { id: true } },
          // Sem o token do QR code: aqui so interessa o andamento.
          aulaPresenca: { select: { finalizada: true, qtdAluno: true, qtdPresenca: true } },
        },
      }),
      prisma.planAtividade.findMany({ orderBy: { id: "asc" } }),
      prisma.planMaterial.findMany({ orderBy: { criadoEm: "desc" } }),
      prisma.planCompromisso.findMany({ orderBy: [{ data: "asc" }, { inicio: "asc" }] }),
      prisma.planDataBloqueada.findMany({ orderBy: { data: "asc" } }),
      prisma.planRegistro.findMany({ orderBy: { id: "desc" }, ...(historicoCompleto ? {} : { take: 500 }) }),
    ]);

  return {
    horarios: horariosTodos,
    modulos,
    conteudos,
    semestres,
    cursos,
    itens,
    aulas: aulas.map(({ conteudos: c, ...aula }) => ({ ...aula, conteudoIds: c.map((x) => x.id) })),
    atividades: atividadesTodas,
    materiais: materiaisTodos,
    compromissos,
    datasSemAula,
    registros,
    arquivos: { limiteMb: env.limiteUploadMb, permanente: usandoSupabase },
  };
}
