/**
 * Caracteres de controle (Cc, inclui o nulo) e de formatacao (Cf: largura zero, inversao de direcao...).
 * Nomes publicos nao os aceitam: deixariam o nome em branco ou passando por outro.
 */
export const INVISIVEIS = /[\p{Cc}\p{Cf}]/u;
