import { after, before } from "node:test";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { assinarToken } from "../src/lib/jwt";
import { hashSenha } from "../src/lib/senha";

// Os testes APAGAM o banco: so rodam num banco local cujo nome termina em _test.
const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalido/invalido");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || !url.pathname.endsWith("_test")) {
  throw new Error("Testes exigem DATABASE_URL local apontando para um banco *_test.");
}

let servidor: Server;
let base = "";
// A ordem entre os `before` de um arquivo muda conforme a versao do Node: quem
// cria dados espera esta limpeza, para ela nunca apagar o que acabou de criar.
let bancoLimpo: Promise<void> = Promise.resolve();

/** Endereco do servidor de teste, para respostas que nao sao JSON. */
export const enderecoDoServidor = () => base;

export function usarServidor(): void {
  bancoLimpo = limparBanco();
  before(async () => {
    await bancoLimpo;
    servidor = app.listen(0, "127.0.0.1");
    await new Promise((ok) => servidor.once("listening", ok));
    base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  });
  after(async () => {
    servidor.close();
    await prisma.$disconnect();
  });
}

export async function limparBanco(): Promise<void> {
  const tabelas = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename::text FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tabelas.length === 0) return;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tabelas.map((t) => `"${t.tablename}"`).join(",")} CASCADE`);
  // A migracao cria a linha unica de configuracao das inscricoes; o TRUNCATE a apaga.
  await prisma.$executeRawUnsafe(`INSERT INTO "configuracao_inscricao" ("id", "aberta") VALUES (1, false)`);
}

let sequencia = 0;

export async function criarConta(
  dados: { eAdmin?: boolean; senhaAlterada?: boolean; senha?: string; nome?: string } = {},
) {
  await bancoLimpo;
  sequencia += 1;
  const rgm = `${Date.now()}${sequencia}`;
  const usuario = await prisma.usuario.create({
    data: {
      nome: dados.nome ?? "Pessoa Teste",
      rgm,
      senha: await hashSenha(dados.senha ?? "senha-de-teste-1"),
      eAdmin: dados.eAdmin ?? false,
      senhaAlterada: dados.senhaAlterada ?? true,
    },
  });
  return { usuario, rgm, token: assinarToken({ sub: usuario.uuid, eAdmin: usuario.eAdmin }) };
}

export async function chamar(
  metodo: string,
  caminho: string,
  opcoes: { token?: string; corpo?: unknown; headers?: Record<string, string> } = {},
) {
  const resposta = await fetch(base + caminho, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      ...(opcoes.token ? { Authorization: `Bearer ${opcoes.token}` } : {}),
      ...opcoes.headers,
    },
    body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
  });
  const texto = await resposta.text();
  let corpo: any = texto;
  try {
    corpo = JSON.parse(texto);
  } catch {
    /* resposta sem JSON */
  }
  return { status: resposta.status, corpo, headers: resposta.headers };
}

export async function enviarArquivo(nome: string, conteudo: string, token?: string) {
  return requisicaoBruta("POST", "/planejamento/arquivos", conteudo, {
    "Content-Type": "application/octet-stream",
    "X-Filename": encodeURIComponent(nome),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });
}

export async function enviarBytes(caminho: string, bytes: Buffer, token?: string) {
  return requisicaoBruta("POST", caminho, bytes, {
    "Content-Type": "application/octet-stream",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });
}

async function requisicaoBruta(metodo: string, caminho: string, body: string | Buffer, headers: Record<string, string>) {
  const resposta = await fetch(base + caminho, { method: metodo, headers, body });
  const corpo: any = await resposta.json().catch(() => null);
  return { status: resposta.status, corpo };
}

/** Envia bytes como application/octet-stream com qualquer metodo; devolve JSON (se houver) e os bytes. */
export async function chamarBruto(
  metodo: string,
  caminho: string,
  opcoes: { token?: string; corpo?: Buffer } = {},
) {
  const resposta = await fetch(base + caminho, {
    method: metodo,
    headers: {
      "Content-Type": "application/octet-stream",
      ...(opcoes.token ? { Authorization: `Bearer ${opcoes.token}` } : {}),
    },
    body: opcoes.corpo,
  });
  const bytes = Buffer.from(await resposta.arrayBuffer());
  let corpo: any = null;
  try {
    corpo = JSON.parse(bytes.toString("utf8"));
  } catch {
    /* resposta sem JSON */
  }
  return { status: resposta.status, corpo, headers: resposta.headers, bytes };
}

/** GET que devolve o corpo como bytes (para baixar arquivos). */
export async function baixarBytes(caminho: string, token?: string) {
  const resposta = await fetch(base + caminho, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: resposta.status, headers: resposta.headers, bytes: Buffer.from(await resposta.arrayBuffer()) };
}
