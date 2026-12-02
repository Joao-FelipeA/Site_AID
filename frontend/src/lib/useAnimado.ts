import { useEffect, useState } from "react";

/**
 * Devolve 0 na primeira pintura e depois o valor, para a transicao do CSS
 * ter de onde partir (barras e aneis de progresso "enchem" ao aparecer).
 */
export function useAnimado(valor: number): number {
  const [atual, setAtual] = useState(0);
  useEffect(() => {
    const quadro = requestAnimationFrame(() => setAtual(valor));
    return () => cancelAnimationFrame(quadro);
  }, [valor]);
  return atual;
}
