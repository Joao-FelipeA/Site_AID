import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import * as usuariosService from "../src/modules/usuarios/usuarios.service";

usarServidor();

describe("acesso restrito a admin", () => {
  it("aluno nao gerencia doacoes", async () => {
    const { token } = await criarConta();
    const doacao = await prisma.doacao.create({ data: { nome: "D", contato: "c" } });
    for (const [m, c] of [
      ["GET", "/doacoes"],
      ["GET", `/doacoes/${doacao.uuid}`],
      ["PUT", `/doacoes/${doacao.uuid}`],
      ["DELETE", `/doacoes/${doacao.uuid}`],
      ["POST", `/doacoes/${doacao.uuid}/materiais`],
    ]) {
      const r = await chamar(m, c, { token, corpo: m === "GET" ? undefined : { materialDoado: "x", nome: "y" } });
      assert.equal(r.status, 403, `${m} ${c}`);
    }
  });

  it("doacao publica continua funcionando sem login", async () => {
    const r = await chamar("POST", "/doacoes", { corpo: { nome: "A", contato: "b", materiais: ["mouse"] } });
    assert.equal(r.status, 201);
  });

  for (const rota of ["/aulas", "/aulas-robotica"]) {
    it(`aluno nao le ${rota} (token do QR e dados de colegas)`, async () => {
      const { token } = await criarConta();
      assert.equal((await chamar("GET", rota, { token })).status, 403);
      assert.equal((await chamar("GET", `${rota}/qualquer`, { token })).status, 403);
    });
  }

  it("admin continua lendo aulas", async () => {
    const { token } = await criarConta({ eAdmin: true });
    assert.equal((await chamar("GET", "/aulas", { token })).status, 200);
  });
});

describe("sessao conferida no banco", () => {
  it("admin rebaixado perde o acesso na hora", async () => {
    const { token, usuario } = await criarConta({ eAdmin: true });
    await prisma.usuario.update({ where: { uuid: usuario.uuid }, data: { eAdmin: false } });
    assert.equal((await chamar("GET", "/usuarios", { token })).status, 403);
  });

  it("conta removida nao usa mais o token", async () => {
    const { token, usuario } = await criarConta();
    await prisma.usuario.delete({ where: { uuid: usuario.uuid } });
    assert.equal((await chamar("GET", "/usuarios/me", { token })).status, 401);
  });
});

describe("senha padrao", () => {
  it("a API bloqueia quem nao trocou a senha, exceto perfil e troca", async () => {
    const { token } = await criarConta({ senhaAlterada: false, eAdmin: true });
    assert.equal((await chamar("GET", "/usuarios", { token })).status, 403);
    assert.equal((await chamar("GET", "/aulas", { token })).status, 403);
    assert.equal((await chamar("GET", "/usuarios/me", { token })).status, 200);
  });

  it("recusa nova senha curta, igual a atual ou igual a padrao", async () => {
    const { token, rgm } = await criarConta({ senhaAlterada: false, senha: "atual-12345", nome: "Joana Silva" });
    for (const novaSenha of ["1234567", "atual-12345", `joa@${rgm.slice(-4)}`]) {
      const r = await chamar("PUT", "/usuarios/me/senha", { token, corpo: { senhaAtual: "atual-12345", novaSenha } });
      assert.equal(r.status, 400, novaSenha);
    }
    const ok = await chamar("PUT", "/usuarios/me/senha", {
      token,
      corpo: { senhaAtual: "atual-12345", novaSenha: "outra-senha-9" },
    });
    assert.equal(ok.status, 200);
  });
});

describe("limite de tentativas", () => {
  it("bloqueia o login apos 5 erros, ate com a senha certa", async () => {
    const { rgm } = await criarConta();
    for (let i = 0; i < 5; i++) {
      assert.equal((await chamar("POST", "/auth/login", { corpo: { rgm, senha: "errada" } })).status, 401);
    }
    assert.equal((await chamar("POST", "/auth/login", { corpo: { rgm, senha: "senha-de-teste-1" } })).status, 429);
  });

  it("o bloqueio de um RGM nao afeta outro", async () => {
    const { rgm } = await criarConta();
    assert.equal((await chamar("POST", "/auth/login", { corpo: { rgm, senha: "senha-de-teste-1" } })).status, 200);
  });

  it("limita pedidos de redefinicao de senha", async () => {
    const status: number[] = [];
    for (let i = 0; i < 6; i++) {
      status.push((await chamar("POST", "/auth/esqueci-senha", { corpo: { rgm: "999" } })).status);
    }
    assert.equal(status.at(-1), 429);
  });

  // Passa do limite por IP (40 no reset, 100 no login) insistindo numa conta ja
  // bloqueada. O 429 sai antes do banco e do bcrypt, entao o loop e rapido.
  for (const { rota, limiteIp, esperado, corpo } of [
    { rota: "/auth/esqueci-senha", limiteIp: 40, esperado: 200, corpo: (rgm: string) => ({ rgm }) },
    {
      rota: "/auth/login",
      limiteIp: 100,
      esperado: 200,
      corpo: (rgm: string) => ({ rgm, senha: "senha-de-teste-1" }),
    },
  ]) {
    it(`pedido bloqueado por conta nao gasta o limite por IP em ${rota}`, async () => {
      const bloqueada = await criarConta();
      const outra = await criarConta();
      for (let i = 0; i < 5; i++) {
        await chamar("POST", rota, { corpo: { rgm: bloqueada.rgm, senha: "errada" } });
      }
      for (let i = 0; i < limiteIp; i++) {
        const r = await chamar("POST", rota, { corpo: corpo(bloqueada.rgm) });
        assert.equal(r.status, 429);
      }
      assert.equal((await chamar("POST", rota, { corpo: corpo(outra.rgm) })).status, esperado);
    });
  }
});

describe("origem e cabecalhos", () => {
  it("CORS so libera o frontend configurado", async () => {
    const bom = await chamar("GET", "/health", { headers: { Origin: "http://localhost:5500" } });
    assert.equal(bom.headers.get("access-control-allow-origin"), "http://localhost:5500");
    const ruim = await chamar("GET", "/health", { headers: { Origin: "https://site-estranho.example" } });
    assert.equal(ruim.headers.get("access-control-allow-origin"), null);
  });

  it("envia nosniff e nao anuncia o Express", async () => {
    const r = await chamar("GET", "/health");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("x-powered-by"), null);
  });
});

describe("protecao de dados e erros", () => {
  it("importacao sem nenhuma linha valida nao arquiva os alunos", async () => {
    const { usuario } = await criarConta();
    const linhas = [
      ["Nome", "RGM", "Dia1", "Dia2"],
      ["Fulano", "1", "xx", "yy"],
    ];
    await assert.rejects(() => usuariosService.analisarImportacao(linhas), /nenhum aluno/i);
    await assert.rejects(() => usuariosService.aplicarImportacao(linhas, {}), /nenhum aluno/i);
    const u = await prisma.usuario.findUniqueOrThrow({ where: { uuid: usuario.uuid } });
    assert.equal(u.arquivado, false);
  });

  it("aula no fim de semana responde 400, nao 500", async () => {
    const { token } = await criarConta({ eAdmin: true });
    const r = await chamar("POST", "/aulas", { token, corpo: { dataAula: "2026-12-05T12:00:00.000Z" } });
    assert.equal(r.status, 400);
  });
});
