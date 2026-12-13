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
  // A imagem vem do outro site: so e pedida quando a pessoa passa o mouse (ou foca) na manchete.
  const [vistas, setVistas] = useState<ReadonlySet<number>>(new Set());
  const [quebradas, setQuebradas] = useState<ReadonlySet<number>>(new Set());
  // Em tela de toque ou estreita a previa nao aparece, entao a imagem nem e pedida.
  const ver = (id: number) => {
    if (!window.matchMedia("(hover: hover) and (min-width: 768px)").matches) return;
    setVistas((v) => (v.has(id) ? v : new Set(v).add(id)));
  };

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
            <li key={noticia.id} className="relative hover:z-20 focus-within:z-20"
              onMouseEnter={() => ver(noticia.id)} onFocus={() => ver(noticia.id)}>
              <a
                href={noticia.link}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="group flex items-center gap-3 px-4 py-3 transition-[transform,background-color,box-shadow] duration-300 hover:scale-[1.03] hover:rounded-xl hover:bg-panel hover:shadow-2xl [overflow-wrap:anywhere]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug text-ice">{noticia.titulo}</span>
                  <span className="text-xs text-gray-500">
                    {noticia.fonte}, <time dateTime={noticia.publicadaEm}>{data(noticia.publicadaEm)}</time>
                  </span>
                </span>
                {noticia.imagem && vistas.has(noticia.id) && !quebradas.has(noticia.id) && (
                  <img
                    src={noticia.imagem}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setQuebradas((q) => new Set(q).add(noticia.id))}
                    className="pointer-events-none absolute right-12 top-1/2 hidden aspect-video w-60 -translate-y-1/2 scale-90 rounded-xl border border-cyan object-cover opacity-0 shadow-2xl transition-all duration-300 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100 md:block"
                  />
                )}
                <Icone nome="open_in_new" className="shrink-0 text-[18px] text-cyan" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
