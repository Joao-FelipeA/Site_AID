// Regras de calendario do planejamento: funcoes puras, sem banco.
// Datas sao texto "AAAA-MM-DD" e as contas sao feitas em UTC (sem fuso).

const DIA_MS = 86_400_000;

const paraMs = (data: string) => {
  const [a, m, d] = data.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
};
const paraTexto = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const diaSeguinte = (data: string) => paraTexto(paraMs(data) + DIA_MS);

export const dataValida = (data: string) => /^\d{4}-\d{2}-\d{2}$/.test(data) && paraTexto(paraMs(data)) === data;

export interface Recorrencia {
  frequencia: "semanal" | "mensal" | "diaria";
  intervalo?: number;
  diasSemana?: number[];
  fim?: string | null;
  quantidade?: number | null;
}

const MAXIMO_OCORRENCIAS = 400;

export function datasRecorrentes(inicio: string, rec: Recorrencia): string[] {
  const intervalo = Math.max(1, rec.intervalo ?? 1);
  const maximo = Math.min(rec.quantidade || MAXIMO_OCORRENCIAS, MAXIMO_OCORRENCIAS);
  const comeco = paraMs(inicio);
  const datas: string[] = [];

  if (rec.frequencia === "mensal") {
    // Sem data final, so a quantidade limita; sem os dois, 12 meses.
    const fim = rec.fim ? paraMs(rec.fim) : rec.quantidade ? Infinity : comeco + 366 * DIA_MS;
    const base = new Date(comeco);
    const dia = base.getUTCDate();
    for (let i = 0; i <= 500 && datas.length < maximo; i++) {
      const ms = Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + i * intervalo, dia);
      if (new Date(ms).getUTCDate() !== dia) continue; // mes sem esse dia (ex.: 31)
      if (ms > fim) break;
      datas.push(paraTexto(ms));
    }
    return datas;
  }

  const fim = rec.fim ? paraMs(rec.fim) : comeco + 366 * DIA_MS;
  if (rec.frequencia === "diaria") {
    for (let ms = comeco; ms <= fim && datas.length < maximo; ms += intervalo * DIA_MS) datas.push(paraTexto(ms));
    return datas;
  }

  const dias = rec.diasSemana?.length ? rec.diasSemana : [new Date(comeco).getUTCDay()];
  const inicioDaSemana = comeco - new Date(comeco).getUTCDay() * DIA_MS;
  for (let ms = comeco; ms <= fim && datas.length < maximo; ms += DIA_MS) {
    const semana = Math.floor((ms - inicioDaSemana) / (7 * DIA_MS));
    if (semana % intervalo === 0 && dias.includes(new Date(ms).getUTCDay())) datas.push(paraTexto(ms));
  }
  return datas;
}

export interface Turma {
  id: number;
  diaSemana: number;
  inicio: string | null;
  fim: string | null;
}

/** Informacoes pedagogicas que o item do plano repassa pras aulas geradas. */
export interface InfoItem {
  titulo: string;
  moduloId: number | null;
  tema: string;
  objetivos: string;
  roteiro: string;
}
export const CAMPOS_DO_ITEM = ["titulo", "moduloId", "tema", "objetivos", "roteiro"] as const;

export type ItemPlano = InfoItem & { id: number };

export interface DadosAgenda extends InfoItem {
  data: string;
  inicio: string | null;
  fim: string | null;
}

export interface AulaExistente extends DadosAgenda {
  id: number;
  itemId: number | null;
  horarioId: number | null;
  status: string;
  fixada: boolean;
}

export interface PlanoDoCurso {
  criar: (DadosAgenda & { itemId: number; horarioId: number })[];
  atualizar: { id: number; dados: Partial<DadosAgenda> }[];
  remover: number[];
  movidas: number;
  datas: string[];
}

const info = (item: InfoItem): InfoItem => ({
  titulo: item.titulo,
  moduloId: item.moduloId,
  tema: item.tema,
  objetivos: item.objetivos,
  roteiro: item.roteiro,
});

/**
 * Calcula o calendario de um curso: um item do plano por data, em cada turma,
 * a partir de `inicio`, pulando datas sem aula. Aulas que ja mudaram de
 * status ou tiveram a data ajustada a mao ficam paradas e as seguintes se
 * reorganizam em volta delas. So aulas ainda "planejadas" sao removidas.
 */
export function planejarCurso(entrada: {
  inicio: string | null;
  horarios: Turma[];
  itens: ItemPlano[];
  existentes: AulaExistente[];
  bloqueadas: Set<string>;
}): PlanoDoCurso {
  const plano: PlanoDoCurso = { criar: [], atualizar: [], remover: [], movidas: 0, datas: [] };
  const usadas = new Set<number>();
  const travada = (a: AulaExistente) => a.status !== "planejada" || a.fixada;

  if (entrada.inicio) {
    for (const turma of entrada.horarios) {
      const daTurma = entrada.existentes.filter((a) => a.horarioId === turma.id);
      const ocupadas = new Set(daTurma.filter(travada).map((a) => a.data));
      const proximaData = (apartirDe: string) => {
        let ms = paraMs(apartirDe);
        for (let i = 0; i < 1500; i++, ms += DIA_MS) {
          const data = paraTexto(ms);
          if (new Date(ms).getUTCDay() === turma.diaSemana && !entrada.bloqueadas.has(data) && !ocupadas.has(data)) {
            return data;
          }
        }
        return null;
      };

      let cursor = entrada.inicio;
      for (const item of entrada.itens) {
        const atual = daTurma.find((a) => a.itemId === item.id && !usadas.has(a.id));
        if (atual) usadas.add(atual.id);

        if (atual && travada(atual)) {
          if (atual.data >= cursor) cursor = diaSeguinte(atual.data);
          const dados = info(item);
          if (atual.status === "planejada" && CAMPOS_DO_ITEM.some((c) => atual[c] !== dados[c])) {
            plano.atualizar.push({ id: atual.id, dados });
          }
          plano.datas.push(atual.data);
          continue;
        }

        const data = proximaData(cursor);
        if (!data) break;
        cursor = diaSeguinte(data);
        plano.datas.push(data);

        const dados: DadosAgenda = { ...info(item), data, inicio: turma.inicio, fim: turma.fim };
        if (!atual) {
          plano.criar.push({ ...dados, itemId: item.id, horarioId: turma.id });
        } else if ((Object.keys(dados) as (keyof DadosAgenda)[]).some((c) => atual[c] !== dados[c])) {
          if (atual.data !== data) plano.movidas += 1;
          plano.atualizar.push({ id: atual.id, dados });
        }
      }
    }
  }

  plano.remover = entrada.existentes.filter((a) => !usadas.has(a.id) && a.status === "planejada").map((a) => a.id);
  return plano;
}
