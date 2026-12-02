import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import type { NoticiaExternaAdmin } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

const BOTAO =
  "bg-cyan/10 border border-cyan/40 text-ice hover:bg-cyan/25 px-3 py-1.5 text-xs transition-colors rounded-[9px] disabled:opacity-40 disabled:pointer-events-none";

const mensagemDe = (e: unknown, padrao: string) => (e instanceof ApiError ? e.message : padrao);

/** Manchetes coletadas de sites externos: o admin pode ocultar as que não servem ou mandar buscar de novo. */
export function NoticiasDeForaAdmin({ mostrarMensagem }: { mostrarMensagem: MostrarMensagem }) {
  const [itens, setItens] = useState<NoticiaExternaAdmin[] | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function recarregar() {
    try {
      setItens(await api.get<NoticiaExternaAdmin[]>("/admin-noticias-externas"));
    } catch (e) {
      mostrarMensagem(mensagemDe(e, "Falha ao carregar as notícias de fora."));
    }
  }

  useEffect(() => {
    recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function alternar(item: NoticiaExternaAdmin) {
    setOcupado(true);
    try {
      await api.put(`/admin-noticias-externas/${item.id}`, { oculta: !item.oculta });
      await recarregar();
    } catch (e) {
      mostrarMensagem(mensagemDe(e, "Falha ao atualizar a notícia."));
    } finally {
      setOcupado(false);
    }
  }

  async function buscarAgora() {
    setOcupado(true);
    try {
      const r = await api.post<{ novas: number; erros: string[] }>("/admin-noticias-externas/coletar");
      await recarregar();
      mostrarMensagem(
        r.erros.length ? `${r.novas} novas. Não deu para ler: ${r.erros.join("; ")}` : `${r.novas} novas manchetes.`,
        r.erros.length ? "erro" : "sucesso",
      );
    } catch (e) {
      mostrarMensagem(mensagemDe(e, "Falha ao buscar novidades."));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h3 className="font-sub text-lg text-ice">Notícias de fora</h3>
        <button onClick={buscarAgora} disabled={ocupado} className={BOTAO}>
          Buscar agora
        </button>
      </div>
      <p className="mb-4 max-w-[70ch] text-sm text-gray-500">
        Aparecem sozinhas na página inicial (tecnologia e hardware, só título e link). Oculte as que não combinam com o projeto.
        Uma notícia oculta não volta, mesmo numa nova busca.
      </p>

      <div className="cartao overflow-x-auto">
        <table className="w-full text-left text-sm text-gray-300">
          <thead className="bg-black/25 text-cyan text-xs">
            <tr>
              <th className="px-4 py-3">Manchete</th>
              <th className="px-4 py-3">Fonte</th>
              <th className="px-4 py-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyan/10">
            {!itens?.length ? (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-gray-500">
                  {itens ? "Nenhuma manchete ainda. Use “Buscar agora”." : "Carregando…"}
                </td>
              </tr>
            ) : (
              itens.map((item) => (
                <tr key={item.id} className={item.oculta ? "opacity-50" : ""}>
                  <td className="px-4 py-3 min-w-[16rem] [overflow-wrap:anywhere]">
                    <a href={item.link} target="_blank" rel="noopener noreferrer nofollow" className="text-ice hover:underline">
                      {item.titulo}
                    </a>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-gray-400">{item.fonte}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button onClick={() => alternar(item)} disabled={ocupado} className={BOTAO}>
                      {item.oculta ? "Mostrar" : "Ocultar"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
