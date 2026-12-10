import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";

const SALT_ROUNDS = 10;

/**
 * Senha padrao dos usuarios importados da planilha: 3 primeiras letras do
 * nome + "@" + 4 ultimos digitos do RGM. Ex: nome "Joao Silva", rgm
 * "2021001234" -> "joa@1234".
 */
export function gerarSenhaPadrao(nome: string, rgm: string): string {
  const letras = nome.trim().slice(0, 3).toLowerCase();
  const digitos = rgm.trim().slice(-4);
  return `${letras}@${digitos}`;
}

export function hashSenha(senhaPlana: string): Promise<string> {
  return bcrypt.hash(senhaPlana, SALT_ROUNDS);
}

export function compararSenha(senhaPlana: string, hash: string): Promise<boolean> {
  return bcrypt.compare(senhaPlana, hash);
}

// Sem 0 O 1 l I: a senha e lida/ditada pelo admin e digitada pela pessoa.
const ALFABETO_TEMPORARIA = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/**
 * Senha de conta nova ou redefinida. Aluno recebe a padrao, facil de lembrar (e,
 * por ser previsivel, o primeiro acesso pede a confirmacao do contato: ver
 * login). Administrador recebe uma aleatoria.
 */
export const senhaInicial = (nome: string, rgm: string, eAdmin = false) =>
  eAdmin ? gerarSenhaTemporaria() : gerarSenhaPadrao(nome, rgm);

/** Senha aleatoria (10 caracteres), para contas de administrador. */
export function gerarSenhaTemporaria(): string {
  let senha = "";
  for (let i = 0; i < 10; i++) senha += ALFABETO_TEMPORARIA[randomInt(ALFABETO_TEMPORARIA.length)];
  return senha;
}
