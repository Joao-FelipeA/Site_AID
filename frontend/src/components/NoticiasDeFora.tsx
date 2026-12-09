import { useEffect, useState } from "react";
import { Icone } from "./Icone";
import { api } from "../lib/api";
import type { NoticiaExterna } from "../lib/types";

// A lista é curta para não competir com as notícias do AID.
const NA_LISTA = 6;

const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/**
 * Manchetes de tecnologia e hardware de sites externos: só título e link para a
 * matéria original. Se não carregar ou não houver nada, a seção simplesmente não aparece.
 */
export function NoticiasDeFora() {
  const [itens, setItens] = useState<NoticiaExterna[] | null>(null);

  useEffect(() => {
    let atual = true;
    api
      .get<{ itens: NoticiaExterna[] }>("/noticias-externas")
      .then((r) => atual && setItens(r.itens))
      .catch(() => atual && setItens([]));
    return () => {
      atual = false;
    };
  }, []);

  if (itens !== null && itens.length === 0) return null;

  return (
    <section aria-labelledby="titulo-fora" className="flex flex-col gap-3 mb-10">
      <div>
        <h2 id="titulo-fora" className="font-sub text-xl text-ice">
          Tecnologia pelo mundo
        </h2>
        <p className="mt-1 text-sm text-gray-500">Manchetes de outros sites, sem relação com o AID. Ao abrir, você sai deste site.</p>
      </div>

      {itens === null ? (
        <div role="status">
          <span className="sr-only">Carregando manchetes…</span>
          <div className="esqueleto h-40" />
        </div>
      ) : (
        <ul className="cartao divide-y divide-cyan/15">
          {itens.slice(0, NA_LISTA).map((noticia) => (
            <li key={noticia.id}>
              <a
                href={noticia.link}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-cyan/10 [overflow-wrap:anywhere]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug text-ice">{noticia.titulo}</span>
                  <span className="text-xs text-gray-500">
                    {noticia.fonte}, <time dateTime={noticia.publicadaEm}>{data(noticia.publicadaEm)}</time>
                  </span>
                </span>
                <Icone nome="open_in_new" className="shrink-0 text-[18px] text-cyan" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
