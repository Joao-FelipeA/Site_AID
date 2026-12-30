import { FormEvent, useEffect, useRef, useState } from "react";
import { api, ApiError, enviarFotoAntesDepois, urlFotoAntesDepois } from "../../lib/api";
import { acentuar } from "../../lib/erros";
import type { ParAntesDepois } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

const CAMPO = "rounded-[9px] border border-cyan/40 bg-sunken px-3 py-2 text-sm text-ice";

export function AntesDepoisAdmin({ mostrarMensagem }: { mostrarMensagem: MostrarMensagem }) {
  const [itens, setItens] = useState<ParAntesDepois[]>([]);
  const [legenda, setLegenda] = useState("");
  const [antes, setAntes] = useState<File | null>(null);
  const [depois, setDepois] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  const falha = (e: unknown, padrao: string) => mostrarMensagem(e instanceof ApiError ? acentuar(e.message) : padrao);
  const recarregar = () => api.get<{ itens: ParAntesDepois[] }>("/antes-depois").then((r) => setItens(r.itens));

  useEffect(() => {
    recarregar().catch((e) => falha(e, "Falha ao carregar as fotos."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function adicionar(evento: FormEvent) {
    evento.preventDefault();
    if (!antes || !depois) return;
    setOcupado(true);
    try {
      const a = await enviarFotoAntesDepois(antes);
      const d = await enviarFotoAntesDepois(depois);
      await api.post("/antes-depois", { legenda, antes: a.chave, depois: d.chave });
      setLegenda("");
      setAntes(null);
      setDepois(null);
      formulario.current?.reset();
      await recarregar();
      mostrarMensagem("Fotos publicadas.", "sucesso");
    } catch (e) {
      falha(e, "Falha ao enviar as fotos.");
    } finally {
      setOcupado(false);
    }
  }

  async function remover(id: number) {
    if (!confirm("Remover estas fotos da página inicial?")) return;
    try {
      await api.delete(`/antes-depois/${id}`);
      await recarregar();
    } catch (e) {
      falha(e, "Falha ao remover.");
    }
  }

  return (
    <section className="mt-8">
      <h3 className="font-sub text-lg text-ice">Antes e depois</h3>
      <p className="mb-4 max-w-[70ch] text-sm text-gray-500">
        Fotos de como o equipamento chegou e de como foi entregue. Aparecem na página inicial, então não use fotos com
        rosto de quem não autorizou. Até 5 MB cada.
      </p>
      <form ref={formulario} onSubmit={adicionar} className="cartao flex flex-wrap items-end gap-4 p-4">
        {(
          [
            ["Foto de antes", setAntes],
            ["Foto de depois", setDepois],
          ] as const
        ).map(([rotulo, guardar]) => (
          <label key={rotulo} className="flex min-w-0 flex-col gap-1 text-sm text-gray-300">
            {rotulo}
            <input
              type="file"
              required
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => guardar(e.target.files?.[0] ?? null)}
              className={`${CAMPO} max-w-full`}
            />
          </label>
        ))}
        <label className="flex min-w-0 flex-col gap-1 text-sm text-gray-300">
          Legenda (opcional)
          <input value={legenda} maxLength={120} onChange={(e) => setLegenda(e.target.value)} className={CAMPO} />
        </label>
        <button type="submit" disabled={ocupado} className="btn-neon-fill rounded-[10px] px-5 py-2 text-sm font-semibold disabled:opacity-40">
          <span>{ocupado ? "Enviando…" : "Publicar fotos"}</span>
        </button>
      </form>

      {itens.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {itens.map((par) => (
            <li key={par.id} className="cartao flex flex-wrap items-center gap-3 p-3">
              <img src={urlFotoAntesDepois(par.id, "antes")} alt="Antes" className="h-16 w-16 rounded-lg object-cover" />
              <img src={urlFotoAntesDepois(par.id, "depois")} alt="Depois" className="h-16 w-16 rounded-lg object-cover" />
              <span className="min-w-0 flex-1 text-sm text-gray-300 [overflow-wrap:anywhere]">{par.legenda || "Sem legenda"}</span>
              <button onClick={() => remover(par.id)} className="rounded-[9px] border border-red-700 bg-red-900/30 px-3 py-1.5 text-xs text-red-400">
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
