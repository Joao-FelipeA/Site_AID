import { codigoDaChamada, janelaDe } from "../src/lib/presencaCodigo";
import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { baixarBytes, chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { selecionarAlunosFrequencia } from "../src/services/frequenciaSheetService";

usarServidor();

let admin = "";
let adminUuid = "";
before(async () => {
  const conta = await criarConta({ eAdmin: true });
  admin = conta.token;
  adminUuid = conta.usuario.uuid;
});

let n = 0;
async function alunoMatriculado(nome = "Aluno Arq") {
  const conta = await criarConta({ nome });
  await prisma.usuario.update({
    where: { uuid: conta.usuario.uuid },
    data: {
      diaAula: "TERCA",
      diaPedido1: "TERCA",
      diaPedido2: "QUARTA",
      origemDiaAula: "PRIMEIRA_OPCAO",
      interesseRobotica: true,
      horarioRoboticaPedido: "H14",
      horarioRobotica: "H14",
      fotoChave: "foto-arq.png",
    },
  });
  return conta;
}

async function aulaDeTerca(finalizada = false) {
  n += 1;
  return prisma.aula.create({
    data: { dataAula: new Date(), diaAula: "TERCA", qrCodePresenca: `qr-arq-${Date.now()}-${n}`, finalizada, chamadaAberta: true },
  });
}

describe("arquivamento de contas", () => {
  beforeEach(async () => {
    await prisma.presenca.deleteMany();
    await prisma.aula.deleteMany();
    await prisma.usuario.deleteMany({ where: { eAdmin: false } });
  });

  it("arquivar libera vaga e limpa matricula", async () => {
    const a = await alunoMatriculado();
    const antes = await prisma.usuario.count({ where: { diaAula: "TERCA" } });
    const r = await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.senha, undefined);
    const g = await chamar("GET", `/usuarios/${a.usuario.uuid}`, { token: admin });
    assert.equal(g.corpo.arquivado, true);
    assert.ok(g.corpo.arquivadoEm);
    for (const campo of ["diaAula", "diaPedido1", "diaPedido2", "origemDiaAula", "horarioRobotica", "horarioRoboticaPedido", "origemHorarioRobotica"]) {
      assert.equal(g.corpo[campo], null, campo);
    }
    assert.equal(g.corpo.interesseRobotica, false);
    assert.equal(g.corpo.temFoto, false);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.usuario.uuid } })).fotoChave, null);
    assert.equal(await prisma.usuario.count({ where: { diaAula: "TERCA" } }), antes - 1);
  });

  it("administrador nao e arquivado; repetir arquivar e reativar conta ativa nao da erro", async () => {
    const r = await chamar("POST", `/usuarios/${adminUuid}/arquivar`, { token: admin });
    assert.equal(r.status, 400);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: adminUuid } })).arquivado, false);

    const a = await alunoMatriculado();
    assert.equal((await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin })).status, 200);
    const primeira = (await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.usuario.uuid } })).arquivadoEm;
    assert.equal((await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin })).status, 200);
    const segunda = (await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.usuario.uuid } })).arquivadoEm;
    assert.equal(segunda?.getTime(), primeira?.getTime());

    const b = await criarConta();
    assert.equal((await chamar("POST", `/usuarios/${b.usuario.uuid}/reativar`, { token: admin })).status, 200);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: b.usuario.uuid } })).arquivado, false);
  });

  it("arquivado entra e ve o perfil, mas nao marca presenca", async () => {
    const a = await alunoMatriculado();
    await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin });
    const aula = await aulaDeTerca();

    const login = await chamar("POST", "/auth/login", { corpo: { rgm: a.rgm, senha: "senha-de-teste-1" } });
    assert.equal(login.status, 200);
    const me = await chamar("GET", "/usuarios/me", { token: a.token });
    assert.equal(me.status, 200);
    assert.equal(me.corpo.arquivado, true);

    const p = await chamar("POST", `/aulas/${aula.uuid}/presenca`, { token: a.token, corpo: { token: codigoDaChamada(aula.uuid, janelaDe(Date.now())) } });
    assert.equal(p.status, 403);
    assert.match(p.corpo.message ?? p.corpo.mensagem ?? p.corpo.erro ?? JSON.stringify(p.corpo), /arquivada/);
    const pa = await chamar("PUT", `/aulas/${aula.uuid}/presenca-admin`, {
      token: admin,
      corpo: { usuarioUuid: a.usuario.uuid, presente: true },
    });
    assert.equal(pa.status, 403);
    assert.match(JSON.stringify(pa.corpo), /arquivada/);
  });

  it("arquivado nao entra em contagens nem na planilha", async () => {
    const a = await alunoMatriculado("Aluno Arq Z");
    const b = await alunoMatriculado("Aluno Arq Y");
    await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin });

    const criada = await chamar("POST", "/aulas", { token: admin, corpo: { dataAula: "2027-03-02T15:00:00.000Z" } });
    assert.equal(criada.status, 201);
    assert.equal(criada.corpo.qtdAluno, 1);

    const fin = await chamar("POST", `/aulas/${criada.corpo.uuid}/finalizar`, { token: admin });
    assert.equal(fin.status, 200);
    assert.deepEqual(fin.corpo.ausentes.map((u: any) => u.uuid), [b.usuario.uuid]);

    const lista = await selecionarAlunosFrequencia();
    assert.deepEqual(lista.map((u) => u.uuid), [b.usuario.uuid]);
  });

  it("exportacao do semestre exclui arquivados de Frequencia e Alunos", async () => {
    const a = await alunoMatriculado("Aluno Arq Fora");
    const b = await alunoMatriculado("Aluno Arq Dentro");
    await aulaDeTerca(true);
    await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin });

    const r = await baixarBytes("/exportacao/semestre.xlsx", admin);
    assert.equal(r.status, 200);
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(r.bytes);
    for (const nome of ["Frequência", "Alunos"]) {
      const planilha = livro.getWorksheet(nome)!;
      const nomes = planilha.getRows(2, planilha.rowCount - 1)!.map((l) => String((l.values as any[])[2]));
      assert.ok(nomes.includes("Aluno Arq Dentro"), nome);
      assert.ok(!nomes.includes("Aluno Arq Fora"), nome);
    }
    const dentro = await chamar("GET", `/usuarios/${b.usuario.uuid}`, { token: admin });
    assert.equal(dentro.corpo.arquivado, false);
  });

  it("reativar devolve o acesso sem vaga", async () => {
    const a = await alunoMatriculado();
    await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin });
    const r = await chamar("POST", `/usuarios/${a.usuario.uuid}/reativar`, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.arquivado, false);
    assert.equal(r.corpo.arquivadoEm, null);
    assert.equal(r.corpo.diaAula, null);
    assert.equal(r.corpo.senha, undefined);
  });

  it("so admin arquivam", async () => {
    const a = await alunoMatriculado();
    const outro = await criarConta();
    assert.equal((await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: outro.token })).status, 403);
    assert.equal((await chamar("POST", `/usuarios/${a.usuario.uuid}/reativar`, { token: outro.token })).status, 403);
  });
});

describe("encerrar turma", () => {
  beforeEach(async () => {
    await prisma.presenca.deleteMany();
    await prisma.aula.deleteMany();
    await prisma.usuario.deleteMany({ where: { eAdmin: false } });
  });

  async function turma() {
    const a = await alunoMatriculado("Aluno Turma A");
    const b = await alunoMatriculado("Aluno Turma B");
    const c = await alunoMatriculado("Aluno Turma C");
    await prisma.usuario.update({ where: { uuid: c.usuario.uuid }, data: { arquivado: true, arquivadoEm: new Date() } });
    return { a, b, c };
  }

  it("previa conta so alunos ativos", async () => {
    await turma();
    const r = await chamar("GET", "/usuarios/encerrar-turma", { token: admin });
    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo, { total: 2 });
  });

  it("exige confirmacao", async () => {
    await turma();
    for (const corpo of [undefined, { confirmar: false }, { confirmar: "true" }]) {
      const r = await chamar("POST", "/usuarios/encerrar-turma", { token: admin, corpo });
      assert.equal(r.status, 400);
    }
    assert.equal(await prisma.usuario.count({ where: { eAdmin: false, arquivado: true } }), 1);
  });

  it("arquiva todos os ativos e poupa administradores", async () => {
    const { a } = await turma();
    const aula = await aulaDeTerca(true);
    await prisma.presenca.create({ data: { aulaUuid: aula.uuid, usuarioUuid: a.usuario.uuid } });
    const presencasAntes = await prisma.presenca.count();

    const r = await chamar("POST", "/usuarios/encerrar-turma", { token: admin, corpo: { confirmar: true } });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.arquivados, 2);
    assert.equal(await prisma.usuario.count({ where: { eAdmin: false, arquivado: false } }), 0);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: adminUuid } })).arquivado, false);
    assert.equal(await prisma.presenca.count(), presencasAntes);
  });

  it("repetir nao muda nada", async () => {
    await turma();
    await chamar("POST", "/usuarios/encerrar-turma", { token: admin, corpo: { confirmar: true } });
    const r = await chamar("POST", "/usuarios/encerrar-turma", { token: admin, corpo: { confirmar: true } });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.arquivados, 0);
  });

  it("so admin", async () => {
    const outro = await criarConta();
    assert.equal((await chamar("GET", "/usuarios/encerrar-turma", { token: outro.token })).status, 403);
    assert.equal(
      (await chamar("POST", "/usuarios/encerrar-turma", { token: outro.token, corpo: { confirmar: true } })).status,
      403,
    );
  });
});

describe("arquivado nao volta a ocupar vaga", () => {
  beforeEach(async () => {
    await prisma.presenca.deleteMany();
    await prisma.presencaRobotica.deleteMany();
    await prisma.aula.deleteMany();
    await prisma.aulaRobotica.deleteMany();
    await prisma.usuario.deleteMany({ where: { eAdmin: false } });
  });

  async function arquivado() {
    const a = await alunoMatriculado();
    await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin });
    return a;
  }

  it("trocar dia ou robotica de conta arquivada da 409 e nao muda nada", async () => {
    const a = await arquivado();
    const d = await chamar("PUT", `/usuarios/${a.usuario.uuid}/dias-aula`, {
      token: admin,
      corpo: { diaPedido1: "TERCA", diaPedido2: "QUARTA" },
    });
    assert.equal(d.status, 409);
    const r = await chamar("PUT", `/usuarios/${a.usuario.uuid}/robotica`, {
      token: admin,
      corpo: { interesse: true, horarioPedido: "H14" },
    });
    assert.equal(r.status, 409);
    const u = await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.usuario.uuid } });
    assert.equal(u.diaAula, null);
    assert.equal(u.horarioRobotica, null);
    const aula = await chamar("POST", "/aulas", { token: admin, corpo: { dataAula: "2027-03-02T15:00:00.000Z" } });
    assert.equal(aula.corpo.qtdAluno, 0);
  });

  it("contagens e finalizar ignoram arquivado mesmo com vaga gravada", async () => {
    const a = await alunoMatriculado("Aluno Arq Fantasma");
    const b = await alunoMatriculado("Aluno Arq Ativo");
    // Estado "impossivel" de proposito: arquivado mas ainda com dia e horario.
    await prisma.usuario.update({ where: { uuid: a.usuario.uuid }, data: { arquivado: true, arquivadoEm: new Date() } });

    const aula = await chamar("POST", "/aulas", { token: admin, corpo: { dataAula: "2027-03-02T15:00:00.000Z" } });
    assert.equal(aula.corpo.qtdAluno, 1);
    const rob = await chamar("POST", "/aulas-robotica", {
      token: admin,
      corpo: { dataAula: "2027-03-05T15:00:00.000Z", horario: "H14" },
    });
    assert.equal(rob.status, 201);
    assert.equal(rob.corpo.qtdAluno, 1);

    const fin = await chamar("POST", `/aulas-robotica/${rob.corpo.uuid}/finalizar`, { token: admin });
    assert.equal(fin.status, 200);
    assert.deepEqual(fin.corpo.ausentes.map((u: any) => u.uuid), [b.usuario.uuid]);
  });

  it("robotica: arquivado leva 403 arquivada no QR e na presenca manual", async () => {
    const a = await alunoMatriculado();
    await prisma.usuario.update({ where: { uuid: a.usuario.uuid }, data: { arquivado: true, arquivadoEm: new Date() } });
    const rob = await prisma.aulaRobotica.create({
      data: { dataAula: new Date("2027-03-05T15:00:00.000Z"), horario: "H14", qrCodePresenca: `qr-rob-arq-${Date.now()}`, chamadaAberta: true },
    });
    const p = await chamar("POST", `/aulas-robotica/${rob.uuid}/presenca`, {
      token: a.token,
      corpo: { token: codigoDaChamada(rob.uuid, janelaDe(Date.now())) },
    });
    assert.equal(p.status, 403);
    assert.match(JSON.stringify(p.corpo), /arquivada/);
    const pa = await chamar("PUT", `/aulas-robotica/${rob.uuid}/presenca-admin`, {
      token: admin,
      corpo: { usuarioUuid: a.usuario.uuid, presente: true },
    });
    assert.equal(pa.status, 403);
    assert.match(JSON.stringify(pa.corpo), /arquivada/);
  });

describe("faltasDesde", () => {
  it("reativar e atribuir dia: aulas antigas nao viram falta", async () => {
    const a = await alunoMatriculado();
    await prisma.usuario.update({ where: { uuid: a.usuario.uuid }, data: { dtaCriacao: new Date(Date.now() - 90 * 86_400_000) } });
    const antiga = await prisma.aula.create({
      data: { dataAula: new Date(Date.now() - 30 * 86_400_000), diaAula: "TERCA", qrCodePresenca: `qr-fd-${Date.now()}`, finalizada: true },
    });
    assert.ok(antiga.uuid);
    const antes = await chamar("GET", "/usuarios/me", { token: a.token });
    assert.equal(antes.corpo.faltas.aulas, 1);

    await chamar("POST", `/usuarios/${a.usuario.uuid}/arquivar`, { token: admin });
    assert.ok((await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.usuario.uuid } })).faltasDesde);
    await chamar("POST", `/usuarios/${a.usuario.uuid}/reativar`, { token: admin });
    const d = await chamar("PUT", `/usuarios/${a.usuario.uuid}/dias-aula`, {
      token: admin,
      corpo: { diaPedido1: "TERCA", diaPedido2: "QUARTA" },
    });
    assert.equal(d.status, 200);
    const depois = await chamar("GET", "/usuarios/me", { token: a.token });
    assert.equal(depois.corpo.faltas.aulas, 0);
  });

  it("admin trocar o dia reinicia a contagem; repetir o mesmo dia nao", async () => {
    const a = await alunoMatriculado();
    const id = a.usuario.uuid;
    await chamar("PUT", `/usuarios/${id}/dias-aula`, { token: admin, corpo: { diaPedido1: "TERCA", diaPedido2: "QUARTA" } });
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: id } })).faltasDesde, null);
    await chamar("PUT", `/usuarios/${id}/dias-aula`, { token: admin, corpo: { diaPedido1: "QUARTA", diaPedido2: "TERCA" } });
    assert.ok((await prisma.usuario.findUniqueOrThrow({ where: { uuid: id } })).faltasDesde);
  });

  it("admin trocar a robotica reinicia a contagem", async () => {
    const a = await alunoMatriculado();
    await chamar("PUT", `/usuarios/${a.usuario.uuid}/robotica`, { token: admin, corpo: { interesse: false } });
    assert.ok((await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.usuario.uuid } })).faltasDesde);
  });

  it("encerrar turma marca faltasDesde", async () => {
    const a = await alunoMatriculado();
    await chamar("POST", "/usuarios/encerrar-turma", { token: admin, corpo: { confirmar: true } });
    const u = await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.usuario.uuid } });
    assert.equal(u.arquivado, true);
    assert.ok(u.faltasDesde);
  });
});
});
