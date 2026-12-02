import { useEffect, useState } from "react";
import { Icone } from "./Icone";
import { api } from "../lib/api";
import type { NoticiaExterna } from "../lib/types";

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
          Tecnologia e hardware pelo mundo
        </h2>
        <p className="mt-1 text-sm text-gray-500">Manchetes de outros sites, sem relação com o AID. Ao abrir, você sai deste site.</p>
      </div>

      {itens === null ? (
        <div role="status" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <span className="sr-only">Carregando manchetes…</span>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="esqueleto h-20" />
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {itens.map((noticia) => (
            <li key={noticia.id} className="min-w-0">
              <a
                href={noticia.link}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="cartao group flex h-full flex-col gap-2 p-4 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:!border-cyan [overflow-wrap:anywhere]"
              >
                <span className="flex items-center justify-between gap-2 text-xs text-gray-500">
                  <span className="rounded-full border border-cyan/30 px-2 py-0.5 text-gray-300">{noticia.fonte}</span>
                  <time dateTime={noticia.publicadaEm}>{data(noticia.publicadaEm)}</time>
                </span>
                <span className="font-headline font-semibold leading-snug text-ice">{noticia.titulo}</span>
                <span className="mt-auto flex items-center gap-1 text-sm text-cyan">
                  Ler no site
                  <Icone nome="open_in_new" className="text-[16px] transition-transform group-hover:translate-x-0.5" />
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
