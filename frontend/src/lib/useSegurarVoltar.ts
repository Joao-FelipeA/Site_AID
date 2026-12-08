import { useEffect, useState } from "react";

const MARCA = "aidSegurarVoltar";
let soltura: number | undefined;

/** Entrada repetida do mesmo endereco: o Voltar cai nela e a tela continua aberta. */
function guardar() {
  if (!window.history.state?.[MARCA]) window.history.pushState({ ...window.history.state, [MARCA]: true }, "");
}

/**
 * Enquanto `ativo`, o Voltar do navegador (ou do celular) nao sai da tela: usado
 * enquanto ha senhas temporarias que so existem na memoria.
 * Devolve true depois que a pessoa tentou voltar.
 */
export function useSegurarVoltar(ativo: boolean): boolean {
  const [tentou, setTentou] = useState(false);

  useEffect(() => {
    if (!ativo) return;
    window.clearTimeout(soltura);
    guardar();
    const aoVoltar = () => {
      guardar();
      setTentou(true);
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      setTentou(false);
      // Adiado: se a protecao for religada em seguida, a entrada continua valendo.
      soltura = window.setTimeout(() => {
        if (window.history.state?.[MARCA]) window.history.back();
      }, 0);
    };
  }, [ativo]);

  return tentou;
}
