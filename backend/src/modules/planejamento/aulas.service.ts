import { randomUUID } from "crypto";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../lib/appError";
import { criarAula } from "../aulas/aulas.service";
import { CAMPOS_DO_ITEM, datasRecorrentes } from "./calendario";
import { edicaoAulaSchema, novaAulaSchema } from "./planejamento.schema";
import { sincronizarCurso, transacao } from "./semestres.service";
import { registrar } from "./registro";

const conectar = (ids: number[]) => ids.map((id) => ({ id }));

export function criarAulaPlanejada({ recorrencia, conteudoIds = [], ...dados }: z.infer<typeof novaAulaSchema>) {
  const datas = recorrencia ? datasRecorrentes(dados.data, recorrencia) : [dados.data];
  if (!datas.length) throw new AppError(400, "A recorrencia nao gerou nenhuma data.");
  const serieId = recorrencia ? randomUUID() : null;

  return transacao(async (tx) => {
    const ids: number[] = [];
    for (const data of datas) {
      const aula = await tx.planAula.create({
        data: { ...dados, data, serieId, conteudos: { connect: conectar(conteudoIds) } },
      });
      ids.push(aula.id);
    }
    await registrar(
      tx,
      "aula",
      ids.length > 1 ? `Sequencia "${dados.titulo}" criada com ${ids.length} aulas` : `Aula "${dados.titulo}" cadastrada para ${dados.data}`,
      ids[0],
    );
    return { id: ids[0], ids };
  });
}

/** Campos que uma edicao "em sequencia" repassa pras outras ocorrencias. */
const CAMPOS_DA_SERIE = ["titulo", "inicio", "fim", "moduloId", "tema", "objetivos", "roteiro"] as const;

export async function atualizarAulaPlanejada(
  id: number,
  { escopo = "uma", conteudoIds, ...dados }: z.infer<typeof edicaoAulaSchema>,
) {
  const atual = await prisma.planAula.findUniqueOrThrow({ where: { id } });
  const conteudos = conteudoIds ? { set: conectar(conteudoIds) } : undefined;

  return transacao(async (tx) => {
    const alteracoes = { ...dados };

    if (atual.itemId) {
      // Aula gerada pelo plano: o que e pedagogico vai pro item (vale pra todas
      // as turmas); mudar data ou horario fixa esta aula.
      const doItem = Object.fromEntries(
        CAMPOS_DO_ITEM.filter((c) => dados[c] !== undefined && dados[c] !== atual[c]).map((c) => [c, dados[c]]),
      );
      if (Object.keys(doItem).length) await tx.planItem.update({ where: { id: atual.itemId }, data: doItem });

      const remarcada = (["data", "inicio", "fim"] as const).some((c) => dados[c] !== undefined && dados[c] !== atual[c]);
      if (alteracoes.fixada === undefined && remarcada) alteracoes.fixada = true;
    }

    await tx.planAula.update({ where: { id }, data: { ...alteracoes, conteudos } });

    if (dados.status && dados.status !== atual.status) {
      await registrar(tx, "aula", `"${atual.titulo}": status de ${atual.status} para ${dados.status}`, id);
    } else if (dados.data && dados.data !== atual.data) {
      await registrar(tx, "aula", `"${atual.titulo}" remarcada de ${atual.data} para ${dados.data}`, id);
    } else {
      await registrar(tx, "aula", `"${atual.titulo}" atualizada`, id);
    }

    let afetadas = 1;
    if (atual.serieId && escopo !== "uma") {
      const compartilhados = Object.fromEntries(
        CAMPOS_DA_SERIE.filter((c) => dados[c] !== undefined).map((c) => [c, dados[c]]),
      );
      const outras = await tx.planAula.findMany({
        where: { serieId: atual.serieId, id: { not: id }, ...(escopo === "seguintes" ? { data: { gte: atual.data } } : {}) },
        select: { id: true },
      });
      for (const outra of outras) {
        await tx.planAula.update({ where: { id: outra.id }, data: { ...compartilhados, conteudos } });
      }
      afetadas += outras.length;
    }

    const sincronizacao = atual.itemId && atual.cursoId ? await sincronizarCurso(tx, atual.cursoId) : undefined;
    return { id, afetadas, sincronizacao };
  });
}

export async function removerAulaPlanejada(id: number, escopo: string) {
  const atual = await prisma.planAula.findUniqueOrThrow({ where: { id } });
  if (atual.itemId) {
    throw new AppError(
      409,
      "Esta aula faz parte do plano do semestre. Desative ou exclua o item no plano, ou marque a aula como cancelada.",
    );
  }
  const where =
    atual.serieId && (escopo === "todas" || escopo === "seguintes")
      ? { serieId: atual.serieId, ...(escopo === "seguintes" ? { data: { gte: atual.data } } : {}) }
      : { id };

  return transacao(async (tx) => {
    const { count } = await tx.planAula.deleteMany({ where });
    await registrar(tx, "aula", count > 1 ? `${count} aulas de "${atual.titulo}" excluidas` : `Aula "${atual.titulo}" (${atual.data}) excluida`);
    return { removidas: count };
  });
}

/**
 * Liga a aula planejada a aula de presenca (QR code) da mesma data,
 * reaproveitando a que ja existir pra nao cadastrar duas vezes.
 */
export async function abrirPresenca(id: number) {
  const aula = await prisma.planAula.findUniqueOrThrow({ where: { id } });
  if (aula.aulaPresencaUuid) return { aulaPresencaUuid: aula.aulaPresencaUuid };

  const dia = new Date(`${aula.data}T12:00:00.000Z`);
  if ([0, 5, 6].includes(dia.getUTCDay())) {
    throw new AppError(400, "A presenca normal so existe de segunda a quinta. Sexta e da robotica.");
  }

  const existente = await prisma.aula.findFirst({
    where: { dataAula: { gte: new Date(`${aula.data}T00:00:00.000Z`), lte: new Date(`${aula.data}T23:59:59.999Z`) } },
  });
  const presenca = existente ?? (await criarAula(dia.toISOString()));
  await prisma.planAula.update({ where: { id }, data: { aulaPresencaUuid: presenca.uuid } });
  return { aulaPresencaUuid: presenca.uuid };
}
