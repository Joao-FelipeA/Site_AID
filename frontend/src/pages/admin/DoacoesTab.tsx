import { useEffect, useState } from "react";
import { CampoBusca } from "../../components/CampoBusca";
import { combinaBusca } from "../../lib/busca";
import { Link } from "react-router-dom";
import { api, ApiError } from "../../lib/api";
import { acentuar } from "../../lib/erros";
import { formatarData } from "../../lib/diasSemana";
import type { Doacao, SituacaoDaDoacao } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";
import { FotoDoada } from "./FotoDoada";

const SITUACOES: [SituacaoDaDoacao, string][] = [
  ["AGUARDANDO", "Aguardando entrega"],
  ["RECEBIDA", "Recebida"],
  ["CONSERTO", "Em conserto"],
  ["ENTREGUE", "Entregue"],
];

interface Props {
  mostrarMensagem: MostrarMensagem;
}

export function DoacoesTab({ mostrarMensagem }: Props) {
  const [doacoes, setDoacoes] = useState<Doacao[]>([]);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<SituacaoDaDoacao | "todas">("todas");
  const visiveis = doacoes.filter(
    (d) =>
      (situacao === "todas" || d.situacao === situacao) &&
      combinaBusca(busca, d.nome, d.telefone, d.contato, d.email, ...d.materiais.map((m) => m.materialDoado)),
  );

  async function recarregar() {
    const dados = await api.get<Doacao[]>("/doacoes");
    setDoacoes(dados);
  }

  useEffect(() => {
    recarregar().catch((e) => mostrarMensagem(e instanceof ApiError ? acentuar(e.message) : "Falha ao carregar doações."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function adicionarMaterial(doacao: Doacao) {
    const materialDoado = prompt("Descreva o material doado:");
    if (!materialDoado || !materialDoado.trim()) return;

    try {
      await api.post(`/doacoes/${doacao.uuid}/materiais`, { materialDoado: materialDoado.trim() });
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? acentuar(e.message) : "Falha ao adicionar material.");
    }
  }

  async function removerMaterial(doacao: Doacao, materialUuid: string) {
    if (!confirm("Remover este material?")) return;
    try {
      await api.delete(`/doacoes/${doacao.uuid}/materiais/${materialUuid}`);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? acentuar(e.message) : "Falha ao remover material.");
    }
  }

  async function removerFoto(doacao: Doacao, fotoUuid: string) {
    if (!confirm("Remover esta foto?")) return;
    try {
      await api.delete(`/doacoes/${doacao.uuid}/fotos/${fotoUuid}`);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? acentuar(e.message) : "Falha ao remover foto.");
    }
  }

  async function mudarSituacao(doacao: Doacao, nova: SituacaoDaDoacao) {
    try {
      await api.put(`/doacoes/${doacao.uuid}`, { situacao: nova });
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? acentuar(e.message) : "Falha ao mudar a situação.");
    }
  }

  async function removerDoacao(doacao: Doacao) {
    if (!confirm("Remover esta doação, com os materiais e as fotos?")) return;
    try {
      await api.delete(`/doacoes/${doacao.uuid}`);
      await recarregar();
    } catch (e) {
      mostrarMensagem(e instanceof ApiError ? acentuar(e.message) : "Falha ao remover doação.");
    }
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-sub text-lg text-ice">Gerenciar Doações</h3>
        <Link
          to="/doacao"
          className="bg-cyan/10 border border-cyan/40 text-ice hover:bg-cyan hover:text-black px-4 py-2 text-xs transition-colors rounded-[9px]"
        >
          Registrar Doação
        </Link>
      </div>

      <div className="mb-4">
        <CampoBusca
          valor={busca}
          onChange={setBusca}
          placeholder="Buscar por nome ou material"
          rotulo="Buscar doação"
          resultados={visiveis.length}
        />
        <label className="mt-2 flex items-center gap-2 text-sm text-gray-400">
          Situação
          <select
            value={situacao}
            onChange={(e) => setSituacao(e.target.value as SituacaoDaDoacao | "todas")}
            className="rounded-[9px] border border-cyan/30 bg-black/35 px-2 py-1.5 text-sm text-ice"
          >
            <option value="todas">Todas</option>
            {SITUACOES.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo} ({doacoes.filter((d) => d.situacao === valor).length})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-4">
        {visiveis.length === 0 ? (
          <div className="p-6 text-center text-gray-500 border border-cyan/10 bg-panel/30 rounded-md">
            {doacoes.length === 0 ? "Nenhuma doação cadastrada." : "Nada encontrado. Confira a busca e a situação escolhida."}
          </div>
        ) : (
          visiveis.map((doacao) => (
            <div key={doacao.uuid} className="p-4 border border-cyan/20 bg-panel/50 rounded-md flex flex-col gap-3">
              <div className="flex justify-between items-start gap-4 flex-wrap">
                <div>
                  <p className="text-white font-bold">{doacao.nome}</p>
                  <p className="text-xs text-gray-400">
                    {[doacao.telefone ?? doacao.contato, doacao.email].filter(Boolean).join(" · ")} ·{" "}
                    {formatarData(doacao.dtaCriacao)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label={`Situação da doação de ${doacao.nome}`}
                    value={doacao.situacao}
                    onChange={(e) => mudarSituacao(doacao, e.target.value as SituacaoDaDoacao)}
                    className="rounded-[9px] border border-cyan/30 bg-black/35 px-2 py-1.5 text-xs text-ice"
                  >
                    {SITUACOES.map(([valor, rotulo]) => (
                      <option key={valor} value={valor}>
                        {rotulo}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => adicionarMaterial(doacao)}
                    className="bg-cyan/10 text-cyan text-xs px-2 py-1.5 border border-cyan/50 hover:bg-cyan hover:text-black transition-colors rounded"
                  >
                    + Material
                  </button>
                  <button
                    onClick={() => removerDoacao(doacao)}
                    className="bg-red-900/30 text-red-400 text-xs px-2 py-1.5 border border-red-700 hover:bg-red-700 hover:text-white transition-colors rounded"
                  >
                    Remover
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {doacao.materiais.length === 0 ? (
                  <span className="text-gray-600 text-xs">Nenhum material.</span>
                ) : (
                  doacao.materiais.map((material) => (
                    <span
                      key={material.uuid}
                      className="inline-flex items-center gap-1 text-xs bg-black/25 border border-cyan/20 rounded-full px-2 py-1"
                    >
                      {material.materialDoado}
                      <button
                        onClick={() => removerMaterial(doacao, material.uuid)}
                        className="text-red-400 hover:text-red-300"
                      >
                        ✕
                      </button>
                    </span>
                  ))
                )}
              </div>
              {doacao.fotos?.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {doacao.fotos.map((foto, indice) => (
                    <FotoDoada
                      key={foto.uuid}
                      doacaoUuid={doacao.uuid}
                      fotoUuid={foto.uuid}
                      rotulo={`foto ${indice + 1} de ${doacao.nome}`}
                      aoRemover={() => removerFoto(doacao, foto.uuid)}
                      aoFalhar={() => mostrarMensagem("Não foi possível abrir a foto.")}
                    />
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
