import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { env, derivarSegredoPresenca } from "../src/config/env";
import { JANELA_SEGUNDOS, janelaDe, codigoDaChamada, validarCodigo, segundosAteTrocar } from "../src/lib/presencaCodigo";

const AULA = "aula-uuid-1";
const T0 = 1_800_000_000_000; // instante fixo; o relogio real nunca e usado
const J = JANELA_SEGUNDOS * 1000;
const inicioJanela = Math.floor(T0 / J) * J;

describe("codigo de presenca rotativo", () => {
  it("janela e de 20 segundos", () => {
    assert.equal(JANELA_SEGUNDOS, 20);
    assert.equal(janelaDe(T0), Math.floor(T0 / 1000 / 20));
  });

  it("codigo e estavel dentro da janela", () => {
    const a = codigoDaChamada(AULA, janelaDe(inicioJanela));
    const b = codigoDaChamada(AULA, janelaDe(inicioJanela + J - 1));
    assert.equal(a, b);
    assert.match(a, /^[A-Za-z0-9_-]{22}$/);
  });

  it("muda na janela seguinte", () => {
    const j = janelaDe(T0);
    assert.notEqual(codigoDaChamada(AULA, j), codigoDaChamada(AULA, j + 1));
  });

  it("muda de aula para aula", () => {
    const j = janelaDe(T0);
    assert.notEqual(codigoDaChamada("aula-a", j), codigoDaChamada("aula-b", j));
  });

  it("muda com outro segredo", () => {
    const j = janelaDe(T0);
    assert.notEqual(codigoDaChamada(AULA, j, "segredo-a"), codigoDaChamada(AULA, j, "segredo-b"));
    const c = codigoDaChamada(AULA, j, "segredo-a");
    assert.equal(validarCodigo(AULA, c, T0, "segredo-a"), "ok");
    assert.equal(validarCodigo(AULA, c, T0, "segredo-b"), "invalido");
  });

  it("relogio nao finito e invalido", () => {
    const c = codigoDaChamada(AULA, janelaDe(T0));
    for (const t of [NaN, Infinity, -Infinity]) assert.equal(validarCodigo(AULA, c, t), "invalido");
  });

  it("aceita atual e anterior, recusa duas atras", () => {
    const j = janelaDe(T0);
    assert.equal(validarCodigo(AULA, codigoDaChamada(AULA, j), T0), "ok");
    assert.equal(validarCodigo(AULA, codigoDaChamada(AULA, j - 1), T0), "ok");
    assert.equal(validarCodigo(AULA, codigoDaChamada(AULA, j - 2), T0), "vencido");
    assert.equal(validarCodigo(AULA, codigoDaChamada(AULA, j - 3), T0), "vencido");
    assert.equal(validarCodigo(AULA, codigoDaChamada(AULA, j - 4), T0), "invalido");
    assert.equal(validarCodigo(AULA, codigoDaChamada(AULA, j + 1), T0), "invalido");
  });

  it("adulterado, vazio, de outra aula ou de tamanho errado e invalido", () => {
    const j = janelaDe(T0);
    const c = codigoDaChamada(AULA, j);
    const adulterado = (c[0] === "A" ? "B" : "A") + c.slice(1);
    assert.equal(validarCodigo(AULA, adulterado, T0), "invalido");
    assert.equal(validarCodigo(AULA, "", T0), "invalido");
    assert.equal(validarCodigo(AULA, c.slice(0, 5), T0), "invalido");
    assert.equal(validarCodigo(AULA, c + "xx", T0), "invalido");
    assert.equal(validarCodigo("outra-aula", c, T0), "invalido");
  });

  it("segundosAteTrocar devolve de 1 a 20 e fecha o ciclo na virada", () => {
    assert.equal(segundosAteTrocar(inicioJanela), 20);
    assert.equal(segundosAteTrocar(inicioJanela + 1), 20);
    assert.equal(segundosAteTrocar(inicioJanela + J - 1), 1);
    assert.equal(segundosAteTrocar(inicioJanela + J), 20);
    for (let ms = inicioJanela; ms < inicioJanela + 3 * J; ms += 137) {
      const s = segundosAteTrocar(ms);
      assert.ok(s >= 1 && s <= 20, String(s));
    }
  });
});

describe("segredo de presenca", () => {
  it("derivado quando PRESENCA_SECRET nao existe: difere do JWT_SECRET e e estavel", () => {
    const d1 = derivarSegredoPresenca("meu-jwt");
    assert.notEqual(d1, "meu-jwt");
    assert.equal(d1, derivarSegredoPresenca("meu-jwt"));
    assert.equal(d1, derivarSegredoPresenca("meu-jwt", undefined));
    assert.equal(d1, derivarSegredoPresenca("meu-jwt", "   "));
  });

  it("usa PRESENCA_SECRET quando definido (aparado)", () => {
    const seg = "x".repeat(32);
    assert.equal(derivarSegredoPresenca("meu-jwt", `  ${seg} `), seg);
  });

  it("recusa PRESENCA_SECRET curto ou igual ao JWT_SECRET", () => {
    assert.throws(() => derivarSegredoPresenca("meu-jwt", "x".repeat(31)), /PRESENCA_SECRET.*32/);
    assert.throws(() => derivarSegredoPresenca("y".repeat(40), "y".repeat(40)), /PRESENCA_SECRET.*JWT_SECRET/);
  });

  it("env.presencaSegredo e diferente do JWT_SECRET e nao vazio", () => {
    assert.notEqual(env.presencaSegredo, env.jwtSecret);
    assert.ok(env.presencaSegredo.length > 0);
  });
});
