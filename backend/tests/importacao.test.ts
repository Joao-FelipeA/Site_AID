import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, limparBanco, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { hashSenha } from "../src/lib/senha";
import { env } from "../src/config/env";
import * as svc from "../src/modules/usuarios/usuarios.service";

usarServidor();

const CAB = ["Nome", "RGM", "Dia1", "Dia2", "Interesse", "Horario", "Telefone", "Email", "Curso", "Periodo"];
const L = (nome: string, rgm: string, extra: string[] = []) => [nome, rgm, "Segunda", "Terca", "", "", ...extra];

async function aluno(nome: string, rgm: string, extra: Record<string, unknown> = {}) {
  return prisma.usuario.create({
    data: { nome, rgm, senha: await hashSenha("senha-antiga-1"), senhaAlterada: true, ...extra },
  });
}

beforeEach(async () => {
  await limparBanco();
});

describe("importacao em duas etapas", () => {
  it("previa nao grava e classifica", async () => {
    await aluno("Ana", "1");
    await aluno("Bia", "2");
    await aluno("Cai", "3", { arquivado: true, arquivadoEm: new Date() });
    const antes = await prisma.usuario.count();
    const previa = await svc.analisarImportacao([CAB, L("Ana", "1"), L("Cai", "3"), L("Dan", "4")]);
    assert.deepEqual(previa.criar.map((p) => p.rgm), ["4"]);
    assert.deepEqual(previa.atualizar.map((p) => p.rgm), ["1"]);
    assert.deepEqual(previa.reativar.map((p) => p.rgm), ["3"]);
    assert.deepEqual(previa.arquivar.map((p) => p.rgm), ["2"]);
    assert.ok(previa.arquivar[0].uuid);
    assert.equal(await prisma.usuario.count(), antes);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { rgm: "2" } })).arquivado, false);
  });

  it("aplicar cria, atualiza, reativa e arquiva sem apagar", async () => {
    const a = await aluno("Ana", "1");
    const b = await aluno("Bia", "2");
    await aluno("Cai", "3", { arquivado: true, arquivadoEm: new Date() });
    const aula = await prisma.aula.create({
      data: { dataAula: new Date("2026-12-07T12:00:00Z"), diaAula: "SEGUNDA", qrCodePresenca: "qr-imp-1" },
    });
    await prisma.presenca.create({ data: { usuarioUuid: b.uuid, aulaUuid: aula.uuid } });

    const r = await svc.aplicarImportacao([CAB, L("Ana", "1"), L("Cai", "3"), L("Dan", "4")], {});
    assert.equal(r.criados, 1);
    assert.equal(r.atualizados, 1);
    assert.equal(r.reativados, 1);
    assert.equal(r.arquivados, 1);

    const b2 = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "2" } });
    assert.equal(b2.arquivado, true);
    assert.equal(await prisma.presenca.count({ where: { usuarioUuid: b.uuid } }), 1);

    const d = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "4" } });
    assert.equal(d.senhaAlterada, false);
    assert.equal(r.credenciais.length, 1);
    assert.equal(r.credenciais[0].rgm, "4");
    const login = await chamar("POST", "/auth/login", { corpo: { rgm: "4", senha: r.credenciais[0].senhaTemporaria } });
    assert.equal(login.status, 200);

    const a2 = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "1" } });
    assert.equal(a2.senha, a.senha);
    assert.equal(a2.senhaAlterada, true);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { rgm: "3" } })).arquivado, false);
  });

  it("importar duas vezes e idempotente", async () => {
    const linhas = [CAB, L("Ana", "1"), L("Bia", "2")];
    await svc.aplicarImportacao(linhas, {});
    const antes = await prisma.usuario.findMany({ orderBy: { rgm: "asc" } });
    const r = await svc.aplicarImportacao(linhas, {});
    assert.equal(r.criados, 0);
    assert.equal(r.arquivados, 0);
    assert.deepEqual(r.credenciais, []);
    const depois = await prisma.usuario.findMany({ orderBy: { rgm: "asc" } });
    assert.deepEqual(
      depois.map((u) => [u.senha, u.frequencia]),
      antes.map((u) => [u.senha, u.frequencia]),
    );
  });

  it("nao substitui o que o aluno preencheu", async () => {
    await aluno("Ana", "1", { telefone: "antigo" });
    await svc.aplicarImportacao([CAB, L("Ana", "1", ["novo", "a@b.com", "ADS", "3"])], {});
    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "1" } });
    assert.equal(u.telefone, "antigo");
    assert.equal(u.email, "a@b.com");
    assert.equal(u.curso, "ADS");
    assert.equal(u.periodo, "3");
  });

  it("naoArquivar poupa quem foi marcado", async () => {
    const b = await aluno("Bia", "2", { diaAula: "SEGUNDA" });
    const r = await svc.aplicarImportacao([CAB, L("Ana", "1")], { naoArquivar: [b.rgm] });
    assert.equal(r.arquivados, 0);
    const b2 = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "2" } });
    assert.equal(b2.arquivado, false);
    assert.equal(b2.diaAula, "SEGUNDA");
  });

  it("naoArquivar ocupa vaga na alocacao", async () => {
    const mantidos: string[] = [];
    for (let i = 0; i < env.capacidadeMaximaPorDia; i++) {
      mantidos.push((await aluno(`M${i}`, `m${i}`, { diaAula: "SEGUNDA" })).rgm);
    }
    const r = await svc.aplicarImportacao([CAB, L("Ana", "1")], { naoArquivar: mantidos });
    assert.equal(r.relatorio[0].diaAula, "TERCA");
  });

  it("zerarFrequencia", async () => {
    const a = await aluno("Ana", "1", { frequencia: 5, frequenciaRobotica: 3 });
    const aula = await prisma.aula.create({
      data: { dataAula: new Date("2026-12-07T12:00:00Z"), diaAula: "SEGUNDA", qrCodePresenca: "qr-imp-2" },
    });
    await prisma.presenca.create({ data: { usuarioUuid: a.uuid, aulaUuid: aula.uuid } });
    const linhas = [CAB, L("Ana", "1")];

    await svc.aplicarImportacao(linhas, {});
    let u = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "1" } });
    assert.equal(u.frequencia, 5);
    assert.equal(u.frequenciaRobotica, 3);

    await svc.aplicarImportacao(linhas, { zerarFrequencia: true });
    u = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "1" } });
    assert.equal(u.frequencia, 0);
    assert.equal(u.frequenciaRobotica, 0);
    assert.equal(await prisma.presenca.count({ where: { usuarioUuid: a.uuid } }), 1);
  });

  it("rgm: apara, mantem zeros, rejeita repetido e admin", async () => {
    const adm = await criarConta({ eAdmin: true });
    const linhas = [CAB, L("Ana", " 123 "), L("Bia", "00123"), L("Cai", "00123"), L("Adm", adm.rgm)];
    const previa = await svc.analisarImportacao(linhas);
    assert.deepEqual(previa.criar.map((p) => p.rgm), ["123", "00123"]);
    assert.deepEqual(previa.invalidas.map((i) => i.linha), [4, 5]);
    assert.ok(!previa.arquivar.some((p) => p.uuid === adm.usuario.uuid));

    await svc.aplicarImportacao(linhas, {});
    const a = await prisma.usuario.findUniqueOrThrow({ where: { uuid: adm.usuario.uuid } });
    assert.equal(a.arquivado, false);
    assert.equal(a.nome, "Pessoa Teste");
    assert.ok(await prisma.usuario.findUnique({ where: { rgm: "00123" } }));
  });

  it("planilha sem linha valida", async () => {
    const { usuario } = await criarConta();
    const linhas = [CAB.slice(0, 4), ["Fulano", "1", "xx", "yy"]];
    await assert.rejects(() => svc.analisarImportacao(linhas), /nenhum aluno/i);
    await assert.rejects(() => svc.aplicarImportacao(linhas, {}), /nenhum aluno/i);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: usuario.uuid } })).arquivado, false);
  });

  it("so admin", async () => {
    const { token } = await criarConta();
    for (const rota of ["/usuarios/importar/previa", "/usuarios/importar"]) {
      const r = await chamar("POST", rota, { token, corpo: { spreadsheetIdOuUrl: "x" } });
      assert.equal(r.status, 403, rota);
    }
  });

  it("apply preso a previa: confirmarArquivar", async () => {
    await aluno("Bia", "2");
    const linhas = [CAB, L("Ana", "1")];
    const previa = await svc.analisarImportacao(linhas);
    const b = previa.arquivar.map((p) => p.uuid);
    const e = await aluno("Eva", "5");
    await assert.rejects(
      () => svc.aplicarImportacao(linhas, { confirmarArquivar: b }),
      (err: any) => err.statusCode === 409 || err.status === 409,
    );
    assert.equal(await prisma.usuario.count({ where: { arquivado: true } }), 0);
    assert.equal(await prisma.usuario.count({ where: { rgm: "1" } }), 0);
    const r = await svc.aplicarImportacao(linhas, { confirmarArquivar: [...b, e.uuid] });
    assert.equal(r.arquivados, 2);
  });

  it("linha invalida de aluno ativo nao o arquiva", async () => {
    await aluno("Bia", "2");
    const linhas = [CAB, L("Ana", "1"), ["Bia", "2", "xx", "yy"]];
    const previa = await svc.analisarImportacao(linhas);
    assert.deepEqual(previa.arquivar, []);
    assert.deepEqual(previa.invalidas.map((i) => i.linha), [3]);
    const r = await svc.aplicarImportacao(linhas, {});
    assert.equal(r.arquivados, 0);
    const b = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "2" } });
    assert.equal(b.arquivado, false);
  });

  it("contato invalido da planilha vira null", async () => {
    await svc.aplicarImportacao([CAB, L("Ana", "1", ["1199", "joao", "x".repeat(5000), "3"])], {});
    const u = await prisma.usuario.findUniqueOrThrow({ where: { rgm: "1" } });
    assert.equal(u.email, null);
    assert.equal(u.curso, null);
    assert.equal(u.telefone, "1199");
    assert.equal(u.periodo, "3");
  });

describe("importacao e faltasDesde", () => {
  it("trocar de dia pela importacao reinicia; manter o dia nao", async () => {
    const mudou = await aluno("Ana", "1", { diaAula: "TERCA", diaPedido1: "TERCA" });
    const igual = await aluno("Bia", "2", { diaAula: "SEGUNDA", diaPedido1: "SEGUNDA", diaPedido2: "TERCA" });
    await svc.aplicarImportacao([CAB, L("Ana", "1"), L("Bia", "2")], {});
    const a = await prisma.usuario.findUniqueOrThrow({ where: { uuid: mudou.uuid } });
    const b = await prisma.usuario.findUniqueOrThrow({ where: { uuid: igual.uuid } });
    assert.equal(a.diaAula, "SEGUNDA");
    assert.ok(a.faltasDesde);
    assert.equal(b.diaAula, "SEGUNDA");
    assert.equal(b.faltasDesde, null);
  });

  it("reativar pela importacao e zerarFrequencia reiniciam; aulas antigas deixam de contar", async () => {
    const velho = new Date(Date.now() - 90 * 86_400_000);
    const a = await aluno("Ana", "1", { dtaCriacao: velho, diaAula: "SEGUNDA", diaPedido1: "SEGUNDA", diaPedido2: "TERCA" });
    const c = await aluno("Cai", "3", { dtaCriacao: velho, arquivado: true, arquivadoEm: new Date() });
    await prisma.aula.create({
      data: { dataAula: new Date(Date.now() - 30 * 86_400_000), diaAula: "SEGUNDA", qrCodePresenca: "qr-imp-fd", finalizada: true },
    });
    const { calcularFaltas } = await import("../src/modules/usuarios/faltas");
    const antes = await calcularFaltas([a]);
    assert.equal(antes.get(a.uuid)?.aulas, 1);

    await svc.aplicarImportacao([CAB, L("Ana", "1"), L("Cai", "3")], { zerarFrequencia: true });
    const a2 = await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.uuid } });
    const c2 = await prisma.usuario.findUniqueOrThrow({ where: { uuid: c.uuid } });
    assert.ok(a2.faltasDesde);
    assert.ok(c2.faltasDesde);
    assert.equal((await calcularFaltas([a2])).get(a.uuid)?.aulas, 0);
    assert.equal((await calcularFaltas([c2])).get(c.uuid)?.aulas, 0);
  });

  it("zerarFrequencia sozinha reinicia quem manteve o dia", async () => {
    const a = await aluno("Ana", "1", { diaAula: "SEGUNDA", diaPedido1: "SEGUNDA", diaPedido2: "TERCA" });
    await svc.aplicarImportacao([CAB, L("Ana", "1")], {});
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.uuid } })).faltasDesde, null);
    await svc.aplicarImportacao([CAB, L("Ana", "1")], { zerarFrequencia: true });
    assert.ok((await prisma.usuario.findUniqueOrThrow({ where: { uuid: a.uuid } })).faltasDesde);
  });
});
});

describe("robotica: horarios que nao sao mais oferecidos", () => {
  const comHorario = (nome: string, rgm: string, horario: string) => [nome, rgm, "Segunda", "Terca", "Sim", horario];

  it("a previa lista quem vai ficar sem robotica", async () => {
    // Bia ja tem o horario antigo e o mantem; Ana e nova; Cai esta arquivado.
    await aluno("Bia", "2", { interesseRobotica: true, horarioRobotica: "H14", horarioRoboticaPedido: "H14" });
    await aluno("Cai", "3", { arquivado: true, arquivadoEm: new Date() });
    const previa = await svc.analisarImportacao([
      CAB,
      comHorario("Ana", "1", "14h"),
      comHorario("Bia", "2", "14h"),
      comHorario("Cai", "3", "16h"),
      comHorario("Dan", "4", "15h"),
    ]);
    assert.deepEqual(previa.semRobotica.map((p) => [p.rgm, p.horario]), [["1", "H14"], ["3", "H16"]]);
  });

  it("mover para as 15h lotadas mantem o horario antigo", async () => {
    const admin = (await criarConta({ eAdmin: true })).token;
    for (let i = 0; i < env.capacidadeMaximaRobotica; i++) {
      await aluno(`Cheio ${i}`, `80${i}`, { interesseRobotica: true, horarioRobotica: "H15", horarioRoboticaPedido: "H15" });
    }
    const antigo = await aluno("Antigo", "900", { interesseRobotica: true, horarioRobotica: "H14", horarioRoboticaPedido: "H14" });
    const r = await chamar("PUT", `/usuarios/${antigo.uuid}/robotica`, {
      token: admin,
      corpo: { interesse: true, horarioPedido: "H15" },
    });
    assert.equal(r.status, 409);
    const depois = await prisma.usuario.findUniqueOrThrow({ where: { uuid: antigo.uuid } });
    assert.deepEqual([depois.horarioRobotica, depois.horarioRoboticaPedido], ["H14", "H14"]);
  });

  it("quem nao tinha horario continua recebendo a resposta de sem vaga", async () => {
    const admin = (await criarConta({ eAdmin: true })).token;
    for (let i = 0; i < env.capacidadeMaximaRobotica; i++) {
      await aluno(`Cheio ${i}`, `81${i}`, { interesseRobotica: true, horarioRobotica: "H15", horarioRoboticaPedido: "H15" });
    }
    const sem = await aluno("Sem", "901");
    const r = await chamar("PUT", `/usuarios/${sem.uuid}/robotica`, {
      token: admin,
      corpo: { interesse: true, horarioPedido: "H15" },
    });
    assert.equal(r.status, 200);
    assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { uuid: sem.uuid } })).horarioRobotica, null);
  });
});
