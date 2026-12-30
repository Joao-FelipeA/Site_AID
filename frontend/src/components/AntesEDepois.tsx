import { useEffect, useState } from "react";
import { Revelar } from "./Revelar";
import { api, urlFotoAntesDepois } from "../lib/api";
import type { ParAntesDepois } from "../lib/types";

/** Fotos de antes e depois cadastradas pelo admin. Sem nenhuma, a secao nao aparece. */
export function AntesEDepois() {
  const [itens, setItens] = useState<ParAntesDepois[]>([]);

  useEffect(() => {
    let atual = true;
    api
      .get<{ itens: ParAntesDepois[] }>("/antes-depois")
      .then((r) => atual && setItens(r.itens))
      .catch(() => {});
    return () => {
      atual = false;
    };
  }, []);

  if (itens.length === 0) return null;

  return (
    <Revelar className="mb-8">
      <section aria-labelledby="titulo-antes-depois">
        <h2 id="titulo-antes-depois" className="mb-4 font-sub text-xl text-ice">
          Antes e depois
        </h2>
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {itens.map((par) => (
            <li key={par.id} className="cartao p-3">
              <div className="grid grid-cols-2 gap-2">
                {(["antes", "depois"] as const).map((lado) => (
                  <figure key={lado}>
                    <img
                      src={urlFotoAntesDepois(par.id, lado)}
                      alt={`${lado === "antes" ? "Antes" : "Depois"}: ${par.legenda || "equipamento recuperado"}`}
                      loading="lazy"
                      className="aspect-square w-full rounded-xl object-cover"
                    />
                    <figcaption className="mt-1 text-center text-sm font-semibold text-neon">
                      {lado === "antes" ? "Antes" : "Depois"}
                    </figcaption>
                  </figure>
                ))}
              </div>
              {par.legenda && <p className="mt-2 text-center text-sm text-gray-300 [overflow-wrap:anywhere]">{par.legenda}</p>}
            </li>
          ))}
        </ul>
      </section>
    </Revelar>
  );
}
