import { useEffect, useState } from "react";
import { Revelar } from "./Revelar";
import { api } from "../lib/api";
import type { NumerosDoProjeto as Numeros } from "../lib/types";

const ITENS: [campo: keyof Numeros, um: string, varios: string][] = [
  ["computadores", "computador doado", "computadores doados"],
  ["pessoas", "pessoa atendida", "pessoas atendidas"],
  ["alunos", "aluno participando", "alunos participando"],
];

/** Numeros preenchidos pelo admin. Sem nenhum (ou se nao carregar), a secao nao aparece. */
export function NumerosDoProjeto() {
  const [numeros, setNumeros] = useState<Numeros | null>(null);

  useEffect(() => {
    let atual = true;
    api
      .get<Numeros>("/numeros")
      .then((r) => atual && setNumeros(r))
      .catch(() => {});
    return () => {
      atual = false;
    };
  }, []);

  const preenchidos = ITENS.filter(([campo]) => (numeros?.[campo] ?? 0) > 0);
  if (!numeros || preenchidos.length === 0) return null;

  return (
    <Revelar className="mb-8">
      <section aria-labelledby="titulo-numeros">
        <h2 id="titulo-numeros" className="mb-4 font-sub text-xl text-ice">
          O projeto em números
        </h2>
        <ul className="flex flex-col gap-4 sm:flex-row">
          {preenchidos.map(([campo, um, varios]) => (
            <li key={campo} className="cartao flex-1 px-4 py-5 text-center">
              <span className="block font-headline text-4xl font-bold text-neon">{numeros[campo]!.toLocaleString("pt-BR")}</span>
              <span className="mt-1 block text-sm text-gray-300">{numeros[campo] === 1 ? um : varios}</span>
            </li>
          ))}
        </ul>
      </section>
    </Revelar>
  );
}
