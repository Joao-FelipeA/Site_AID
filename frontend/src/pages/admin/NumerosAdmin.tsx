import { FormEvent, useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import type { NumerosDoProjeto } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

const CAMPOS: [keyof NumerosDoProjeto, string][] = [
  ["computadores", "Computadores doados"],
  ["pessoas", "Pessoas atendidas"],
  ["alunos", "Alunos participando"],
];

const emTexto = (n: NumerosDoProjeto) => ({
  computadores: n.computadores?.toString() ?? "",
  pessoas: n.pessoas?.toString() ?? "",
  alunos: n.alunos?.toString() ?? "",
});

/** Numeros mostrados na pagina inicial. Campo vazio ou zero nao aparece. */
export function NumerosAdmin({ mostrarMensagem }: { mostrarMensagem: MostrarMensagem }) {
  const [valores, setValores] = useState<ReturnType<typeof emTexto> | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api
      .get<NumerosDoProjeto>("/numeros")
      .then((n) => setValores(emTexto(n)))
      .catch((e) => mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao carregar os números."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (!valores) return;
    setOcupado(true);
    const numero = (t: string) => (t === "" ? null : Number(t));
    try {
      const salvo = await api.put<NumerosDoProjeto>("/numeros", {
        computadores: numero(valores.computadores),
        pessoas: numero(valores.pessoas),
        alunos: numero(valores.alunos),
      });
      setValores(emTexto(salvo));
      mostrarMensagem("Números salvos.", "sucesso");
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? e.message : "Falha ao salvar os números.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="mt-8">
      <h3 className="font-sub text-lg text-ice">O projeto em números</h3>
      <p className="mb-4 max-w-[70ch] text-sm text-gray-500">
        Aparece na página inicial. Deixe em branco o que não quiser mostrar; com tudo em branco, o bloco some.
      </p>
      {valores && (
        <form onSubmit={salvar} className="cartao flex flex-wrap items-end gap-4 p-4">
          {CAMPOS.map(([campo, rotulo]) => (
            <label key={campo} className="flex flex-col gap-1 text-sm text-gray-300">
              {rotulo}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1000000}
                step={1}
                value={valores[campo]}
                onChange={(e) => setValores({ ...valores, [campo]: e.target.value })}
                className="w-44 rounded-[9px] border border-cyan/40 bg-sunken px-3 py-2 text-ice"
              />
            </label>
          ))}
          <button type="submit" disabled={ocupado} className="btn-neon-fill rounded-[10px] px-5 py-2 text-sm font-semibold disabled:opacity-40">
            <span>Salvar números</span>
          </button>
        </form>
      )}
    </section>
  );
}
