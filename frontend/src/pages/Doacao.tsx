import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";
import { useState, type FormEvent } from "react";
import { Layout } from "../components/Layout";
import { Banner } from "../components/Banner";
import { api, ApiError } from "../lib/api";

const CAMPO = "w-full rounded-[10px] border border-cyan/30 bg-black/35 px-3.5 py-2.5 text-ice placeholder:text-gray-600 focus:border-cyan focus:outline-none";

export function Doacao() {
  const [nome, setNome] = useState("");
  const [contato, setContato] = useState("");
  const [materiais, setMateriais] = useState<string[]>([""]);
  const [carregando, setCarregando] = useState(false);
  const [mensagem, setMensagem] = useState<{ texto: string; tipo: "erro" | "sucesso" } | null>(null);

  function alterarMaterial(indice: number, valor: string) {
    setMateriais((atual) => atual.map((m, i) => (i === indice ? valor : m)));
  }

  function removerMaterial(indice: number) {
    setMateriais((atual) => (atual.length > 1 ? atual.filter((_, i) => i !== indice) : atual));
  }

  async function registrar(evento: FormEvent) {
    evento.preventDefault();
    setMensagem(null);

    const materiaisPreenchidos = materiais.map((m) => m.trim()).filter((m) => m.length > 0);
    if (materiaisPreenchidos.length === 0) {
      setMensagem({ texto: "Adicione ao menos um material doado.", tipo: "erro" });
      return;
    }

    setCarregando(true);
    try {
      await api.post("/doacoes", { nome, contato, materiais: materiaisPreenchidos });
      setMensagem({ texto: "Doação registrada com sucesso! Obrigado.", tipo: "sucesso" });
      setNome("");
      setContato("");
      setMateriais([""]);
    } catch (erro) {
      setMensagem({ texto: erro instanceof ApiError ? erro.message : "Falha ao registrar doação.", tipo: "erro" });
    } finally {
      setCarregando(false);
    }
  }

  return (
    <Layout publica largura="max-w-3xl">
      <CabecalhoPagina
        titulo="Registrar doação"
        descricao={
          <>
            Aceitamos computadores, notebooks, monitores, teclados, mouses e outros eletrônicos em{" "}
            <strong className="text-ice">qualquer estado de conservação</strong>.
          </>
        }
      />
      <Banner texto={mensagem?.texto ?? null} tipo={mensagem?.tipo} />

      <form onSubmit={registrar} className="cartao p-6 flex flex-col gap-5 mb-10">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-gray-300">Nome completo *</span>
            <input type="text" required maxLength={100} placeholder="Nome do doador" value={nome}
              onChange={(e) => setNome(e.target.value)} className={CAMPO} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-gray-300">Telefone ou WhatsApp *</span>
            <input type="text" required maxLength={20} placeholder="(83) 9 XXXX-XXXX" value={contato}
              onChange={(e) => setContato(e.target.value)} className={CAMPO} />
          </label>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-gray-300">Materiais doados *</legend>
          {materiais.map((material, indice) => (
            <div key={indice} className="flex gap-2 items-center">
              <input type="text" maxLength={200} aria-label={`Material ${indice + 1}`} placeholder="Ex: Notebook Dell Inspiron"
                value={material} onChange={(e) => alterarMaterial(indice, e.target.value)} className={CAMPO} />
              <button type="button" aria-label={`Remover material ${indice + 1}`} onClick={() => removerMaterial(indice)}
                className="rounded-[10px] border border-red-500/30 px-3 py-2.5 text-red-300 hover:bg-red-500/15">
                ✕
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setMateriais((atual) => [...atual, ""])}
            className="btn-outline-cyan self-start flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-sm font-semibold">
            <Icone nome="add" className="text-[18px]" />
            Adicionar material
          </button>
        </fieldset>

        <button type="submit" disabled={carregando} className="btn-neon-fill w-full rounded-[10px] py-3 font-semibold">
          <span>{carregando ? "Registrando…" : "Registrar doação"}</span>
        </button>
      </form>
    </Layout>
  );
}
