import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { nivelDeFaltas } from "../src/modules/usuarios/faltas";

usarServidor();

const DIA = 86_400_000;
let admin = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
});

let contador = 0;
/** Aula de terca (ou outro dia) ja finalizada, `dias` a partir de agora (negativo = antes da conta existir). */
async function aulaFinalizada(dias: number, diaAula: "TERCA" | "QUARTA" = "TERCA", finalizada = true) {
  contador += 1;
  return prisma.aula.create({
    data: {
      dataAula: new Date(Date.now() + dias * DIA),
      diaAula,
      qrCodePresenca: `qr-faltas-${Date.now()}-${contador}`,
      finalizada,
    },
  });
}

async function alunoDeTerca() {
  const conta = await criarConta();
  await prisma.usuario.update({ where: { uuid: conta.usuario.uuid }, data: { diaAula: "TERCA" } });
  return conta;
}

describe("nivelDeFaltas (limite 3)", () => {
  it("ok, atencao, limite e excedido", () => {
    assert.equal(nivelDeFaltas(0), "ok");
    assert.equal(nivelDeFaltas(1), "ok");
    assert.equal(nivelDeFaltas(2), "atencao");
    assert.equal(nivelDeFaltas(3), "limite");
    assert.equal(nivelDeFaltas(4), "excedido");
  });
});

describe("faltas do aluno", () => {
  // As aulas de um teste nao podem entrar na conta do aluno de outro.
  beforeEach(async () => {
    await prisma.presenca.deleteMany();
    await prisma.aula.deleteMany();
    await prisma.aulaRobotica.deleteMany();
  });

  it("conta as aulas finalizadas do dia dele em que nao ha presenca", async () => {
    const aluno = await alunoDeTerca();
    const aulas = [await aulaFinalizada(1), await aulaFinalizada(2), await aulaFinalizada(3), await aulaFinalizada(4)];
    await prisma.presenca.create({ data: { aulaUuid: aulas[0].uuid, usuarioUuid: aluno.usuario.uuid } });

    const r = await chamar("GET", "/usuarios/me", { token: aluno.token });
    assert.equal(r.status, 200);
    assert.deepEqual(
      [r.corpo.faltas.aulas, r.corpo.faltas.limite, r.corpo.faltas.nivel],
      [3, 3, "limite"],
    );
    assert.equal(r.corpo.faltas.robotica, 0);
  });

  it("nao conta aula aberta, de outro dia ou anterior a entrada do aluno", async () => {
    const aluno = await alunoDeTerca();
    await aulaFinalizada(1, "TERCA", false); // ainda aberta
    await aulaFinalizada(2, "QUARTA"); // outro dia
    await aulaFinalizada(-10); // antes de a conta existir
    const r = await chamar("GET", "/usuarios/me", { token: aluno.token });
    assert.equal(r.corpo.faltas.aulas, 0);
    assert.equal(r.corpo.faltas.nivel, "ok");
  });

  it("aluno sem dia de aula nao tem faltas", async () => {
    const aluno = await criarConta();
    await aulaFinalizada(1);
    const r = await chamar("GET", "/usuarios/me", { token: aluno.token });
    assert.equal(r.corpo.faltas.aulas, 0);
  });

  it("robotica tem a propria contagem", async () => {
    const aluno = await criarConta();
    await prisma.usuario.update({
      where: { uuid: aluno.usuario.uuid },
      data: { interesseRobotica: true, horarioRobotica: "H14" },
    });
    for (let i = 1; i <= 2; i++) {
      await prisma.aulaRobotica.create({
        data: {
          dataAula: new Date(Date.now() + i * DIA),
          horario: "H14",
          qrCodePresenca: `qr-rob-${Date.now()}-${i}`,
          finalizada: true,
        },
      });
    }
    const r = await chamar("GET", "/usuarios/me", { token: aluno.token });
    assert.deepEqual([r.corpo.faltas.aulas, r.corpo.faltas.robotica, r.corpo.faltas.nivelRobotica], [0, 2, "atencao"]);
  });

  it("admin ve as faltas de todos; aluno nao ve a de ninguem", async () => {
    const aluno = await alunoDeTerca();
    await aulaFinalizada(1);
    const lista = await chamar("GET", "/usuarios", { token: admin });
    const dele = lista.corpo.find((u: any) => u.uuid === aluno.usuario.uuid);
    assert.equal(dele.faltas.aulas >= 1, true);
    assert.equal((await chamar("GET", "/usuarios", { token: aluno.token })).status, 403);
  });

  it("aulas finalizadas antes de faltasDesde nao contam", async () => {
    const aluno = await alunoDeTerca();
    await prisma.usuario.update({
      where: { uuid: aluno.usuario.uuid },
      data: { dtaCriacao: new Date(Date.now() - 60 * DIA), faltasDesde: new Date(Date.now() - 2 * DIA) },
    });
    await aulaFinalizada(-20); // semestre anterior: ignorada
    await aulaFinalizada(-10); // idem
    await aulaFinalizada(1); // depois do marco: conta
    const r = await chamar("GET", "/usuarios/me", { token: aluno.token });
    assert.equal(r.corpo.faltas.aulas, 1);
    assert.equal(r.corpo.faltasDesde, undefined);
  });

  it("sem faltasDesde, vale a data de criacao da conta", async () => {
    const aluno = await alunoDeTerca();
    await prisma.usuario.update({ where: { uuid: aluno.usuario.uuid }, data: { dtaCriacao: new Date(Date.now() - 60 * DIA) } });
    await aulaFinalizada(-20);
    const r = await chamar("GET", "/usuarios/me", { token: aluno.token });
    assert.equal(r.corpo.faltas.aulas, 1);
  });
});
