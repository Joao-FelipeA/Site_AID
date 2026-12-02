import ExcelJS from "exceljs";
import { prisma } from "../../lib/prisma";
import { labelDiaSemana } from "../../utils/diasSemana";
import { labelHorarioRobotica } from "../../utils/horarioRobotica";
import { aulaContaParaAluno, nivelDeFaltas, type NivelFaltas } from "../usuarios/faltas";

export interface Periodo {
  /** AAAA-MM-DD, inclusive. */
  de?: string;
  ate?: string;
}

const SITUACAO: Record<NivelFaltas, string> = { ok: "Em dia", atencao: "Atenção", limite: "No limite", excedido: "Acima do limite" };
const ORDEM: NivelFaltas[] = ["ok", "atencao", "limite", "excedido"];

const dataBr = (d: Date) =>
  `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

const VERDE = "FFC6EFCE";
const VERMELHO = "FFFFC7CE";

function cabecalho(planilha: ExcelJS.Worksheet, colunas: { titulo: string; largura: number }[]) {
  planilha.columns = colunas.map((c) => ({ width: c.largura }));
  const linha = planilha.addRow(colunas.map((c) => c.titulo));
  linha.font = { bold: true, color: { argb: "FFFFFFFF" } };
  linha.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  linha.eachCell((celula) => {
    celula.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F6B57" } };
  });
  planilha.views = [{ state: "frozen", ySplit: 1, xSplit: 2 }];
}

function marcar(celula: ExcelJS.Cell, valor: string) {
  celula.alignment = { horizontal: "center" };
  if (valor === "P") celula.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } };
  if (valor === "F") celula.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERMELHO } };
}

/**
 * Planilhas para entregar a coordenacao: frequencia por aluno e aula, lista de
 * alunos com a situacao de faltas, aulas realizadas e robotica. Conta so aulas
 * FINALIZADAS dentro do periodo, com a mesma regra do aviso de faltas.
 */
export async function gerarPlanilhaSemestre(periodo: Periodo = {}): Promise<ExcelJS.Workbook> {
  const intervalo = {
    ...(periodo.de ? { gte: new Date(`${periodo.de}T00:00:00.000Z`) } : {}),
    ...(periodo.ate ? { lte: new Date(`${periodo.ate}T23:59:59.999Z`) } : {}),
  };
  const filtroData = Object.keys(intervalo).length ? { dataAula: intervalo } : {};

  const [alunos, aulas, aulasRobotica] = await Promise.all([
    prisma.usuario.findMany({ where: { eAdmin: false, arquivado: false }, orderBy: { nome: "asc" } }),
    prisma.aula.findMany({
      where: { finalizada: true, ...filtroData },
      orderBy: { dataAula: "asc" },
      include: { aulasPlanejadas: { select: { titulo: true }, take: 1 } },
    }),
    prisma.aulaRobotica.findMany({ where: { finalizada: true, ...filtroData }, orderBy: { dataAula: "asc" } }),
  ]);
  const [presencas, presencasRobotica] = await Promise.all([
    prisma.presenca.findMany({ where: { aulaUuid: { in: aulas.map((a) => a.uuid) } }, select: { aulaUuid: true, usuarioUuid: true } }),
    prisma.presencaRobotica.findMany({
      where: { aulaRoboticaUuid: { in: aulasRobotica.map((a) => a.uuid) } },
      select: { aulaRoboticaUuid: true, usuarioUuid: true },
    }),
  ]);
  const presente = new Set(presencas.map((p) => `${p.aulaUuid}:${p.usuarioUuid}`));
  const presenteRobotica = new Set(presencasRobotica.map((p) => `${p.aulaRoboticaUuid}:${p.usuarioUuid}`));

  const livro = new ExcelJS.Workbook();
  livro.creator = "Projeto AID";
  livro.created = new Date();

  // ----- Frequencia (aluno x aula) -----
  // O Excel mostra as abas na ordem em que sao criadas: esta e a ordem pedida.
  const freq = livro.addWorksheet("Frequência");
  const lista = livro.addWorksheet("Alunos");
  const planilhaAulas = livro.addWorksheet("Aulas");
  const rob = livro.addWorksheet("Robótica");
  cabecalho(freq, [
    { titulo: "RGM", largura: 14 },
    { titulo: "Nome", largura: 34 },
    { titulo: "Dia", largura: 14 },
    ...aulas.map((a) => ({ titulo: dataBr(a.dataAula), largura: 12 })),
    { titulo: "Presenças", largura: 11 },
    { titulo: "Faltas", largura: 9 },
  ]);

  const totais = new Map<string, { faltas: number; faltasRobotica: number }>();
  for (const aluno of alunos) {
    let presencasDele = 0;
    let faltasDele = 0;
    const celulas = aulas.map((aula) => {
      if (!aula.diaAula || !aulaContaParaAluno(aula, aluno)) return "";
      if (presente.has(`${aula.uuid}:${aluno.uuid}`)) {
        presencasDele += 1;
        return "P";
      }
      faltasDele += 1;
      return "F";
    });
    totais.set(aluno.uuid, { faltas: faltasDele, faltasRobotica: 0 });
    const linha = freq.addRow([aluno.rgm, aluno.nome, aluno.diaAula ? labelDiaSemana(aluno.diaAula) : "", ...celulas, presencasDele, faltasDele]);
    celulas.forEach((valor, i) => marcar(linha.getCell(4 + i), valor));
  }

  // ----- Robotica (aluno x aula de robotica) -----
  cabecalho(rob, [
    { titulo: "RGM", largura: 14 },
    { titulo: "Nome", largura: 34 },
    { titulo: "Horário", largura: 10 },
    ...aulasRobotica.map((a) => ({ titulo: `${dataBr(a.dataAula)} ${labelHorarioRobotica(a.horario)}`, largura: 16 })),
    { titulo: "Presenças", largura: 11 },
    { titulo: "Faltas", largura: 9 },
  ]);
  for (const aluno of alunos.filter((a) => a.horarioRobotica)) {
    let presencasDele = 0;
    let faltasDele = 0;
    const celulas = aulasRobotica.map((aula) => {
      if (!aulaContaParaAluno(aula, aluno)) return "";
      if (presenteRobotica.has(`${aula.uuid}:${aluno.uuid}`)) {
        presencasDele += 1;
        return "P";
      }
      faltasDele += 1;
      return "F";
    });
    totais.get(aluno.uuid)!.faltasRobotica = faltasDele;
    const linha = rob.addRow([aluno.rgm, aluno.nome, labelHorarioRobotica(aluno.horarioRobotica!), ...celulas, presencasDele, faltasDele]);
    celulas.forEach((valor, i) => marcar(linha.getCell(4 + i), valor));
  }

  // ----- Alunos (resumo com a situacao de faltas) -----
  cabecalho(lista, [
    { titulo: "RGM", largura: 14 },
    { titulo: "Nome", largura: 34 },
    { titulo: "Dia de aula", largura: 16 },
    { titulo: "Robótica", largura: 11 },
    { titulo: "Frequência acumulada", largura: 14 },
    { titulo: "Frequência robótica", largura: 14 },
    { titulo: "Faltas (aulas)", largura: 12 },
    { titulo: "Faltas (robótica)", largura: 14 },
    { titulo: "Situação de faltas", largura: 20 },
  ]);
  for (const aluno of alunos) {
    const t = totais.get(aluno.uuid)!;
    const nivel = [nivelDeFaltas(t.faltas), nivelDeFaltas(t.faltasRobotica)].sort((a, b) => ORDEM.indexOf(b) - ORDEM.indexOf(a))[0];
    const linha = lista.addRow([
      aluno.rgm,
      aluno.nome,
      aluno.diaAula ? labelDiaSemana(aluno.diaAula) : "",
      aluno.horarioRobotica ? labelHorarioRobotica(aluno.horarioRobotica) : "",
      aluno.frequencia,
      aluno.frequenciaRobotica,
      t.faltas,
      t.faltasRobotica,
      SITUACAO[nivel],
    ]);
    if (nivel === "limite" || nivel === "excedido") {
      linha.getCell(9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERMELHO } };
    }
  }
  lista.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 9 } };

  // ----- Aulas realizadas -----
  cabecalho(planilhaAulas, [
    { titulo: "Data", largura: 12 },
    { titulo: "Dia", largura: 16 },
    { titulo: "Aula planejada", largura: 40 },
    { titulo: "Matriculados", largura: 14 },
    { titulo: "Presentes", largura: 11 },
  ]);
  for (const aula of aulas) {
    planilhaAulas.addRow([dataBr(aula.dataAula), labelDiaSemana(aula.diaAula), aula.aulasPlanejadas[0]?.titulo ?? "", aula.qtdAluno, aula.qtdPresenca]);
  }
  for (const aula of aulasRobotica) {
    planilhaAulas.addRow([dataBr(aula.dataAula), `Robótica ${labelHorarioRobotica(aula.horario)}`, "", aula.qtdAluno, aula.qtdPresenca]);
  }

  return livro;
}
