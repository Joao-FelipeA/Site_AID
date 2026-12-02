import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { codigoDaChamada, janelaDe } from "../src/lib/presencaCodigo";
import * as aulasService from "../src/modules/aulas/aulas.service";
import * as roboticaService from "../src/modules/aulasRobotica/aulasRobotica.service";

usarServidor();

async function admin() {
  return (await criarConta({ eAdmin: true })).token;
}

async function aluno(diaAula: "TERCA" | "QUARTA" = "TERCA", arquivado = false) {
  const c = await criarConta();
  await prisma.usuario.update({ where: { uuid: c.usuario.uuid }, data: { diaAula, arquivado } });
  return c;
}

let n = 0;
async function aula(dados: { finalizada?: boolean; chamadaAberta?: boolean } = {}) {
  n += 1;
  return prisma.aula.create({
    data: { dataAula: new Date(), diaAula: "TERCA", qrCodePresenca: `qr-ch-${Date.now()}-${n}`, ...dados },
  });
}

const agoraJanela = () => janelaDe(Date.now());

describe("chamada: abrir e fechar", () => {
  it("so admin; abrir e idempotente; fechar", async () => {
    const adm = await admin();
    const al = await aluno();
    const a = await aula();
    assert.equal((await chamar("POST", `/aulas/${a.uuid}/chamada/abrir`, { token: al.token })).status, 403);
    const r1 = await chamar("POST", `/aulas/${a.uuid}/chamada/abrir`, { token: adm });
    assert.equal(r1.status, 200);
    assert.equal(r1.corpo.chamadaAberta, true);
    assert.equal((await chamar("POST", `/aulas/${a.uuid}/chamada/abrir`, { token: adm })).corpo.chamadaAberta, true);
    assert.equal((await chamar("POST", `/aulas/${a.uuid}/chamada/fechar`, { token: al.token })).status, 403);
    const f = await chamar("POST", `/aulas/${a.uuid}/chamada/fechar`, { token: adm });
    assert.equal(f.status, 200);
    assert.equal(f.corpo.chamadaAberta, false);
  });

  it("abrir em aula finalizada -> 409", async () => {
    const adm = await admin();
    const a = await aula({ finalizada: true });
    const r = await chamar("POST", `/aulas/${a.uuid}/chamada/abrir`, { token: adm });
    assert.equal(r.status, 409);
    assert.match(JSON.stringify(r.corpo), /Aula ja finalizada nao pode abrir chamada\./);
  });

  it("finalizar fecha a chamada", async () => {
    const adm = await admin();
    const a = await aula({ chamadaAberta: true });
    assert.equal((await chamar("POST", `/aulas/${a.uuid}/finalizar`, { token: adm })).status, 200);
    assert.equal((await prisma.aula.findUniqueOrThrow({ where: { uuid: a.uuid } })).chamadaAberta, false);
  });
});

describe("chamada: codigo", () => {
  it("so com chamada aberta, so admin", async () => {
    const adm = await admin();
    const al = await aluno();
    const a = await aula();
    const caminho = `/aulas/${a.uuid}/chamada/codigo`;
    const fechada = await chamar("GET", caminho, { token: adm });
    assert.equal(fechada.status, 409);
    assert.match(JSON.stringify(fechada.corpo), /A chamada nao esta aberta\./);
    await chamar("POST", `/aulas/${a.uuid}/chamada/abrir`, { token: adm });
    const r = await chamar("GET", caminho, { token: adm });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.aberta, true);
    assert.equal(r.corpo.janelaSegundos, 20);
    assert.equal(r.corpo.presentes, 0);
    assert.ok(r.corpo.url.includes(`/presenca-confirmar?aula=${a.uuid}&token=`));
    assert.ok(new Date(r.corpo.expiraEm).getTime() > new Date(r.corpo.agora).getTime());
    assert.equal((await chamar("GET", caminho, { token: al.token })).status, 403);
    assert.equal((await chamar("GET", caminho)).status, 401);
  });

  it("aula finalizada -> 409", async () => {
    const adm = await admin();
    const a = await aula({ finalizada: true, chamadaAberta: true });
    assert.equal((await chamar("GET", `/aulas/${a.uuid}/chamada/codigo`, { token: adm })).status, 409);
  });

  it("contagem de presentes acompanha as presencas", async () => {
    const adm = await admin();
    const a = await aula({ chamadaAberta: true });
    const al = await aluno();
    const cod = await chamar("GET", `/aulas/${a.uuid}/chamada/codigo`, { token: adm });
    const token = new URL(cod.corpo.url).searchParams.get("token");
    assert.equal((await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo: { token } })).status, 201);
    assert.equal((await chamar("GET", `/aulas/${a.uuid}/chamada/codigo`, { token: adm })).corpo.presentes, 1);
  });
});

describe("chamada: presenca", () => {
  it("com o codigo da tela: 201, repetir 409, outro dia 403, arquivada 403", async () => {
    const a = await aula({ chamadaAberta: true });
    const codigo = codigoDaChamada(a.uuid, agoraJanela());
    const al = await aluno();
    const ok = await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo: { token: codigo } });
    assert.equal(ok.status, 201);
    const dup = await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo: { token: codigo } });
    assert.equal(dup.status, 409);
    assert.match(JSON.stringify(dup.corpo), /Presenca ja registrada/);
    const outro = await aluno("QUARTA");
    assert.equal((await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: outro.token, corpo: { token: codigo } })).status, 403);
    const arq = await aluno("TERCA", true);
    assert.equal((await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: arq.token, corpo: { token: codigo } })).status, 403);
  });

  it("chamada fechada -> 409; vencido -> 400; outra aula -> 400", async () => {
    const al = await aluno();
    const fechada = await aula();
    const r = await chamar("POST", `/aulas/${fechada.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(fechada.uuid, agoraJanela()) },
    });
    assert.equal(r.status, 409);
    assert.match(JSON.stringify(r.corpo), /A chamada nao esta aberta\./);

    const aberta = await aula({ chamadaAberta: true });
    const venc = await chamar("POST", `/aulas/${aberta.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(aberta.uuid, agoraJanela() - 2) },
    });
    assert.equal(venc.status, 400);
    assert.match(JSON.stringify(venc.corpo), /QR vencido\. Escaneie o QR da tela de novo\./);

    const inv = await chamar("POST", `/aulas/${aberta.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(fechada.uuid, agoraJanela()) },
    });
    assert.equal(inv.status, 400);
    assert.match(JSON.stringify(inv.corpo), /QR code invalido para esta aula\./);
  });

  it("servico aceita agoraMs injetado (expiracao deterministica)", async () => {
    const a = await aula({ chamadaAberta: true });
    const al = await aluno();
    const t0 = Date.UTC(2027, 0, 1, 12, 0, 0);
    const codigo = codigoDaChamada(a.uuid, janelaDe(t0));
    await assert.rejects(aulasService.marcarPresenca(a.uuid, al.usuario.uuid, codigo, t0 + 60_000), /QR vencido/);
    const p = await aulasService.marcarPresenca(a.uuid, al.usuario.uuid, codigo, t0 + 25_000);
    assert.equal(p.usuarioUuid, al.usuario.uuid);
  });

  it("limite: 21a tentativa do mesmo aluno no minuto -> 429", async () => {
    const a = await aula({ chamadaAberta: true });
    const al = await aluno();
    for (let i = 0; i < 20; i++) {
      const r = await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo: { token: "lixo" } });
      assert.equal(r.status, 400);
    }
    const r = await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo: { token: "lixo" } });
    assert.equal(r.status, 429);
  });
});

describe("chamada: corridas e bordas", () => {
  it("gravacao com aula finalizada/fechada entre a checagem e a transacao nao deixa presenca", async () => {
    const al = await aluno();
    for (const dados of [{ finalizada: true, chamadaAberta: true }, { chamadaAberta: false }]) {
      const a = await aula(dados);
      await assert.rejects(
        aulasService.gravarPresencaComChamadaAberta(a.uuid, al.usuario.uuid),
        /A chamada nao esta aberta\./,
      );
      assert.equal(await prisma.presenca.count({ where: { aulaUuid: a.uuid } }), 0);
      assert.equal((await prisma.aula.findUniqueOrThrow({ where: { uuid: a.uuid } })).qtdPresenca, 0);
    }
  });

  it("duas confirmacoes simultaneas do mesmo aluno: um 201 e um 409", async () => {
    const a = await aula({ chamadaAberta: true });
    const al = await aluno();
    const corpo = { token: codigoDaChamada(a.uuid, agoraJanela()) };
    const rs = await Promise.all([
      chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo }),
      chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo }),
    ]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409]);
    const dup = rs.find((r) => r.status === 409)!;
    assert.match(JSON.stringify(dup.corpo), /Presenca ja registrada para esta aula\./);
    assert.equal((await prisma.aula.findUniqueOrThrow({ where: { uuid: a.uuid } })).qtdPresenca, 1);
  });

  it("aberta e depois fechada -> presenca 409", async () => {
    const adm = await admin();
    const al = await aluno();
    const a = await aula();
    await chamar("POST", `/aulas/${a.uuid}/chamada/abrir`, { token: adm });
    await chamar("POST", `/aulas/${a.uuid}/chamada/fechar`, { token: adm });
    const r = await chamar("POST", `/aulas/${a.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(a.uuid, agoraJanela()) },
    });
    assert.equal(r.status, 409);
    assert.match(JSON.stringify(r.corpo), /A chamada nao esta aberta\./);
  });

  it("aula inexistente -> 404 em abrir e codigo", async () => {
    const adm = await admin();
    const id = "00000000-0000-4000-8000-000000000000";
    assert.equal((await chamar("POST", `/aulas/${id}/chamada/abrir`, { token: adm })).status, 404);
    assert.equal((await chamar("GET", `/aulas/${id}/chamada/codigo`, { token: adm })).status, 404);
  });

  it("codigo de 5 janelas atras e rejeitado com 400 (vencido ou invalido)", async () => {
    const al = await aluno();
    const a = await aula({ chamadaAberta: true });
    const r = await chamar("POST", `/aulas/${a.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(a.uuid, agoraJanela() - 5) },
    });
    assert.equal(r.status, 400);
    assert.match(JSON.stringify(r.corpo), /QR code invalido para esta aula\./);
  });

  it("token com mais de 64 caracteres -> 400", async () => {
    const al = await aluno();
    const a = await aula({ chamadaAberta: true });
    const r = await chamar("POST", `/aulas/${a.uuid}/presenca`, { token: al.token, corpo: { token: "x".repeat(65) } });
    assert.equal(r.status, 400);
  });
});

describe("chamada: finalizar x confirmar simultaneos", () => {
  it("invariantes: frequencia +1 por presenca e qtdPresenca == linhas", async () => {
    const adm = await admin();
    for (let rodada = 0; rodada < 5; rodada++) {
      const a = await aula({ chamadaAberta: true });
      const alunos = await Promise.all(Array.from({ length: 6 }, () => aluno()));
      const antes = new Map(alunos.map((x) => [x.usuario.uuid, x.usuario.frequencia]));
      const corpo = { token: codigoDaChamada(a.uuid, agoraJanela()) };
      const rs = await Promise.all([
        chamar("POST", `/aulas/${a.uuid}/finalizar`, { token: adm }),
        ...alunos.map((x) => chamar("POST", `/aulas/${a.uuid}/presenca`, { token: x.token, corpo })),
      ]);
      assert.equal(rs[0].status, 200);
      for (const r of rs.slice(1)) assert.ok([201, 409].includes(r.status), String(r.status));
      const fim = await prisma.aula.findUniqueOrThrow({ where: { uuid: a.uuid }, include: { presencas: true } });
      assert.equal(fim.finalizada, true);
      assert.equal(fim.chamadaAberta, false);
      assert.equal(fim.qtdPresenca, fim.presencas.length);
      assert.equal(rs[0].corpo.presentes.length, fim.presencas.length);
      for (const x of alunos) {
        const tem = fim.presencas.some((p) => p.usuarioUuid === x.usuario.uuid);
        const u = await prisma.usuario.findUniqueOrThrow({ where: { uuid: x.usuario.uuid } });
        assert.equal(u.frequencia - (antes.get(x.usuario.uuid) ?? 0), tem ? 1 : 0);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Robotica: mesmo contrato, aluno casado por horarioRobotica, URL em /presenca-confirmar-robotica
// ---------------------------------------------------------------------------------------------

type Horario = "H13" | "H14";

async function alunoRob(horario: Horario = "H13", arquivado = false) {
  const c = await criarConta();
  await prisma.usuario.update({ where: { uuid: c.usuario.uuid }, data: { horarioRobotica: horario, arquivado } });
  return c;
}

async function aulaRob(dados: { finalizada?: boolean; chamadaAberta?: boolean } = {}) {
  n += 1;
  return prisma.aulaRobotica.create({
    data: { dataAula: new Date(), horario: "H13", qrCodePresenca: `qr-rob-${Date.now()}-${n}`, ...dados },
  });
}

const R = "/aulas-robotica";

describe("chamada robotica: abrir e fechar", () => {
  it("so admin; abrir e idempotente; fechar", async () => {
    const adm = await admin();
    const al = await alunoRob();
    const a = await aulaRob();
    assert.equal((await chamar("POST", `${R}/${a.uuid}/chamada/abrir`, { token: al.token })).status, 403);
    const r1 = await chamar("POST", `${R}/${a.uuid}/chamada/abrir`, { token: adm });
    assert.equal(r1.status, 200);
    assert.equal(r1.corpo.chamadaAberta, true);
    assert.equal((await chamar("POST", `${R}/${a.uuid}/chamada/abrir`, { token: adm })).corpo.chamadaAberta, true);
    assert.equal((await chamar("POST", `${R}/${a.uuid}/chamada/fechar`, { token: al.token })).status, 403);
    const f = await chamar("POST", `${R}/${a.uuid}/chamada/fechar`, { token: adm });
    assert.equal(f.status, 200);
    assert.equal(f.corpo.chamadaAberta, false);
  });

  it("abrir em aula finalizada -> 409", async () => {
    const adm = await admin();
    const a = await aulaRob({ finalizada: true });
    const r = await chamar("POST", `${R}/${a.uuid}/chamada/abrir`, { token: adm });
    assert.equal(r.status, 409);
    assert.match(JSON.stringify(r.corpo), /Aula ja finalizada nao pode abrir chamada\./);
  });

  it("finalizar fecha a chamada", async () => {
    const adm = await admin();
    const a = await aulaRob({ chamadaAberta: true });
    assert.equal((await chamar("POST", `${R}/${a.uuid}/finalizar`, { token: adm })).status, 200);
    assert.equal((await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid: a.uuid } })).chamadaAberta, false);
  });

  it("rota antiga de QR fixo foi removida", async () => {
    const adm = await admin();
    const a = await aulaRob({ chamadaAberta: true });
    assert.equal((await chamar("GET", `${R}/${a.uuid}/qrcode`, { token: adm })).status, 404);
  });
});

describe("chamada robotica: codigo", () => {
  it("so com chamada aberta, so admin", async () => {
    const adm = await admin();
    const al = await alunoRob();
    const a = await aulaRob();
    const caminho = `${R}/${a.uuid}/chamada/codigo`;
    const fechada = await chamar("GET", caminho, { token: adm });
    assert.equal(fechada.status, 409);
    assert.match(JSON.stringify(fechada.corpo), /A chamada nao esta aberta\./);
    await chamar("POST", `${R}/${a.uuid}/chamada/abrir`, { token: adm });
    const r = await chamar("GET", caminho, { token: adm });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.aberta, true);
    assert.equal(r.corpo.janelaSegundos, 20);
    assert.equal(r.corpo.presentes, 0);
    assert.ok(r.corpo.url.includes(`/presenca-confirmar-robotica?aula=${a.uuid}&token=`));
    assert.ok(new Date(r.corpo.expiraEm).getTime() > new Date(r.corpo.agora).getTime());
    assert.equal((await chamar("GET", caminho, { token: al.token })).status, 403);
    assert.equal((await chamar("GET", caminho)).status, 401);
  });

  it("aula finalizada -> 409", async () => {
    const adm = await admin();
    const a = await aulaRob({ finalizada: true, chamadaAberta: true });
    assert.equal((await chamar("GET", `${R}/${a.uuid}/chamada/codigo`, { token: adm })).status, 409);
  });

  it("contagem de presentes acompanha as presencas", async () => {
    const adm = await admin();
    const a = await aulaRob({ chamadaAberta: true });
    const al = await alunoRob();
    const cod = await chamar("GET", `${R}/${a.uuid}/chamada/codigo`, { token: adm });
    const token = new URL(cod.corpo.url).searchParams.get("token");
    assert.equal((await chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo: { token } })).status, 201);
    assert.equal((await chamar("GET", `${R}/${a.uuid}/chamada/codigo`, { token: adm })).corpo.presentes, 1);
  });
});

describe("chamada robotica: presenca", () => {
  it("com o codigo da tela: 201, repetir 409, outro horario 403, arquivada 403", async () => {
    const a = await aulaRob({ chamadaAberta: true });
    const codigo = codigoDaChamada(a.uuid, agoraJanela());
    const al = await alunoRob();
    const ok = await chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo: { token: codigo } });
    assert.equal(ok.status, 201);
    const dup = await chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo: { token: codigo } });
    assert.equal(dup.status, 409);
    assert.match(JSON.stringify(dup.corpo), /Presenca ja registrada/);
    const outro = await alunoRob("H14");
    const rOutro = await chamar("POST", `${R}/${a.uuid}/presenca`, { token: outro.token, corpo: { token: codigo } });
    assert.equal(rOutro.status, 403);
    assert.match(JSON.stringify(rOutro.corpo), /Voce nao esta matriculado neste horario de robotica\./);
    const arq = await alunoRob("H13", true);
    assert.equal((await chamar("POST", `${R}/${a.uuid}/presenca`, { token: arq.token, corpo: { token: codigo } })).status, 403);
  });

  it("chamada fechada -> 409; vencido -> 400; outra aula -> 400", async () => {
    const al = await alunoRob();
    const fechada = await aulaRob();
    const r = await chamar("POST", `${R}/${fechada.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(fechada.uuid, agoraJanela()) },
    });
    assert.equal(r.status, 409);
    assert.match(JSON.stringify(r.corpo), /A chamada nao esta aberta\./);

    const aberta = await aulaRob({ chamadaAberta: true });
    const venc = await chamar("POST", `${R}/${aberta.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(aberta.uuid, agoraJanela() - 2) },
    });
    assert.equal(venc.status, 400);
    assert.match(JSON.stringify(venc.corpo), /QR vencido\. Escaneie o QR da tela de novo\./);

    const inv = await chamar("POST", `${R}/${aberta.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(fechada.uuid, agoraJanela()) },
    });
    assert.equal(inv.status, 400);
    assert.match(JSON.stringify(inv.corpo), /QR code invalido para esta aula\./);
  });

  it("aula finalizada -> 409 com a mensagem de finalizada", async () => {
    const al = await alunoRob();
    const a = await aulaRob({ finalizada: true, chamadaAberta: true });
    const r = await chamar("POST", `${R}/${a.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(a.uuid, agoraJanela()) },
    });
    assert.equal(r.status, 409);
    assert.match(JSON.stringify(r.corpo), /Esta aula ja foi finalizada\./);
  });

  it("servico aceita agoraMs injetado (expiracao deterministica)", async () => {
    const a = await aulaRob({ chamadaAberta: true });
    const al = await alunoRob();
    const t0 = Date.UTC(2027, 0, 1, 12, 0, 0);
    const codigo = codigoDaChamada(a.uuid, janelaDe(t0));
    await assert.rejects(roboticaService.marcarPresencaRobotica(a.uuid, al.usuario.uuid, codigo, t0 + 60_000), /QR vencido/);
    const p = await roboticaService.marcarPresencaRobotica(a.uuid, al.usuario.uuid, codigo, t0 + 25_000);
    assert.equal(p.usuarioUuid, al.usuario.uuid);
  });

  it("limite: 21a tentativa do mesmo aluno no minuto -> 429", async () => {
    const a = await aulaRob({ chamadaAberta: true });
    const al = await alunoRob();
    for (let i = 0; i < 20; i++) {
      const r = await chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo: { token: "lixo" } });
      assert.equal(r.status, 400);
    }
    const r = await chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo: { token: "lixo" } });
    assert.equal(r.status, 429);
  });
});

describe("chamada robotica: corridas e bordas", () => {
  it("gravacao com aula finalizada/fechada entre a checagem e a transacao nao deixa presenca", async () => {
    const al = await alunoRob();
    for (const dados of [{ finalizada: true, chamadaAberta: true }, { chamadaAberta: false }]) {
      const a = await aulaRob(dados);
      await assert.rejects(
        roboticaService.gravarPresencaRoboticaComChamadaAberta(a.uuid, al.usuario.uuid),
        /A chamada nao esta aberta\./,
      );
      assert.equal(await prisma.presencaRobotica.count({ where: { aulaRoboticaUuid: a.uuid } }), 0);
      assert.equal((await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid: a.uuid } })).qtdPresenca, 0);
    }
  });

  it("duas confirmacoes simultaneas do mesmo aluno: um 201 e um 409", async () => {
    const a = await aulaRob({ chamadaAberta: true });
    const al = await alunoRob();
    const corpo = { token: codigoDaChamada(a.uuid, agoraJanela()) };
    const rs = await Promise.all([
      chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo }),
      chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo }),
    ]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409]);
    const dup = rs.find((r) => r.status === 409)!;
    assert.match(JSON.stringify(dup.corpo), /Presenca ja registrada para esta aula\./);
    assert.equal((await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid: a.uuid } })).qtdPresenca, 1);
  });

  it("aberta e depois fechada -> presenca 409", async () => {
    const adm = await admin();
    const al = await alunoRob();
    const a = await aulaRob();
    await chamar("POST", `${R}/${a.uuid}/chamada/abrir`, { token: adm });
    await chamar("POST", `${R}/${a.uuid}/chamada/fechar`, { token: adm });
    const r = await chamar("POST", `${R}/${a.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(a.uuid, agoraJanela()) },
    });
    assert.equal(r.status, 409);
    assert.match(JSON.stringify(r.corpo), /A chamada nao esta aberta\./);
  });

  it("aula inexistente -> 404 em abrir e codigo", async () => {
    const adm = await admin();
    const id = "00000000-0000-4000-8000-000000000000";
    assert.equal((await chamar("POST", `${R}/${id}/chamada/abrir`, { token: adm })).status, 404);
    assert.equal((await chamar("GET", `${R}/${id}/chamada/codigo`, { token: adm })).status, 404);
  });

  it("codigo de 5 janelas atras e rejeitado com 400", async () => {
    const al = await alunoRob();
    const a = await aulaRob({ chamadaAberta: true });
    const r = await chamar("POST", `${R}/${a.uuid}/presenca`, {
      token: al.token,
      corpo: { token: codigoDaChamada(a.uuid, agoraJanela() - 5) },
    });
    assert.equal(r.status, 400);
    assert.match(JSON.stringify(r.corpo), /QR code invalido para esta aula\./);
  });

  it("token com mais de 64 caracteres -> 400", async () => {
    const al = await alunoRob();
    const a = await aulaRob({ chamadaAberta: true });
    const r = await chamar("POST", `${R}/${a.uuid}/presenca`, { token: al.token, corpo: { token: "x".repeat(65) } });
    assert.equal(r.status, 400);
  });
});

describe("chamada robotica: finalizar x confirmar simultaneos", () => {
  it("invariantes: frequenciaRobotica +1 por presenca e qtdPresenca == linhas", async () => {
    const adm = await admin();
    for (let rodada = 0; rodada < 5; rodada++) {
      const a = await aulaRob({ chamadaAberta: true });
      const alunos = await Promise.all(Array.from({ length: 6 }, () => alunoRob()));
      const antes = new Map(alunos.map((x) => [x.usuario.uuid, x.usuario.frequenciaRobotica]));
      const corpo = { token: codigoDaChamada(a.uuid, agoraJanela()) };
      const rs = await Promise.all([
        chamar("POST", `${R}/${a.uuid}/finalizar`, { token: adm }),
        ...alunos.map((x) => chamar("POST", `${R}/${a.uuid}/presenca`, { token: x.token, corpo })),
      ]);
      assert.equal(rs[0].status, 200);
      for (const r of rs.slice(1)) assert.ok([201, 409].includes(r.status), String(r.status));
      const fim = await prisma.aulaRobotica.findUniqueOrThrow({ where: { uuid: a.uuid }, include: { presencas: true } });
      assert.equal(fim.finalizada, true);
      assert.equal(fim.chamadaAberta, false);
      assert.equal(fim.qtdPresenca, fim.presencas.length);
      assert.equal(rs[0].corpo.presentes.length, fim.presencas.length);
      for (const x of alunos) {
        const tem = fim.presencas.some((p) => p.usuarioUuid === x.usuario.uuid);
        const u = await prisma.usuario.findUniqueOrThrow({ where: { uuid: x.usuario.uuid } });
        assert.equal(u.frequenciaRobotica - (antes.get(x.usuario.uuid) ?? 0), tem ? 1 : 0);
      }
    }
  });
});
