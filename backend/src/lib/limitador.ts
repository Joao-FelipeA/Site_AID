import { AppError } from "./appError";

/**
 * Contador de tentativas em memoria (janela fixa). Vale por processo: some
 * quando o servidor reinicia e nao e compartilhado entre instancias.
 */
export function criarLimitador(maximo: number, janelaMs = 15 * 60 * 1000) {
  const contadores = new Map<string, { total: number; expiraEm: number }>();

  return {
    /** Conta a tentativa ANTES de processar, pra requisicoes em paralelo nao furarem o limite. */
    consumir(chave: string): void {
      const agora = Date.now();
      if (contadores.size > 10_000) {
        for (const [k, v] of contadores) if (v.expiraEm <= agora) contadores.delete(k);
      }
      let atual = contadores.get(chave);
      if (!atual || atual.expiraEm <= agora) {
        atual = { total: 0, expiraEm: agora + janelaMs };
        contadores.set(chave, atual);
      }
      if (atual.total >= maximo) {
        throw new AppError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
      }
      atual.total += 1;
    },
    devolver(chave: string): void {
      const atual = contadores.get(chave);
      if (atual && atual.total > 0) atual.total -= 1;
    },
    zerar(chave: string): void {
      contadores.delete(chave);
    },
  };
}
