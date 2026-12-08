import { useEffect } from "react";

/**
 * Titulo e `<meta name="description">` da pagina atual; ao sair, volta o que havia.
 * Use so textos ja publicos: nada de nomes, e-mails ou mensagens.
 */
export function useMetadados(titulo: string, descricao: string): void {
  useEffect(() => {
    const tituloAnterior = document.title;
    const existente = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
    const meta = existente ?? document.head.appendChild(Object.assign(document.createElement("meta"), { name: "description" }));
    const descricaoAnterior = meta.content;
    document.title = titulo;
    meta.content = descricao;
    return () => {
      document.title = tituloAnterior;
      if (existente) meta.content = descricaoAnterior;
      else meta.remove();
    };
  }, [titulo, descricao]);
}
