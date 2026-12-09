import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";
import { useState, type FormEvent } from "react";
import { Layout } from "../components/Layout";
import { Banner } from "../components/Banner";
import { api, ApiError, enviarFotoDeDoacao } from "../lib/api";
import { FotosDaDoacao, type FotoEscolhida } from "../components/FotosDaDoacao";
import { acentuar, errosPorCampo, type ErrosPorCampo } from "../lib/erros";

const CAMPO = "w-full rounded-[10px] border border-cyan/30 bg-black/35 px-3.5 py-2.5 text-ice placeholder:text-gray-600 focus:border-cyan focus:outline-none";

const ACEITOS = ["Computadores", "Notebooks", "Monitores", "Teclados", "Mouses", "Placas e componentes", "Outros eletrônicos"];

export function Doacao() {
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [erros, setErros] = useState<ErrosPorCampo>({});
  const [materiais, setMateriais] = useState<string[]>([""]);
  const [fotos, setFotos] = useState<FotoEscolhida[]>([]);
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
    setErros({});

    const materiaisPreenchidos = materiais.map((m) => m.trim()).filter((m) => m.length > 0);
    if (materiaisPreenchidos.length === 0) {
      setMensagem({ texto: "Adicione ao menos um material doado.", tipo: "erro" });
      return;
    }

    setCarregando(true);
    try {
      const { doacao, passeDeFotos } = await api.post<{ doacao: { uuid: string }; passeDeFotos: string }>("/doacoes", {
        nome: nome.trim(),
        telefone: telefone.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        materiais: materiaisPreenchidos,
      });
      // A doacao ja esta registrada: foto que falhar nao desfaz nem repete o registro.
      let falharam = 0;
      for (const foto of fotos) {
        await enviarFotoDeDoacao(doacao.uuid, passeDeFotos, foto.arquivo).catch(() => (falharam += 1));
      }
      const aviso = falharam
        ? ` ${falharam === 1 ? "Uma foto não foi enviada" : `${falharam} fotos não foram enviadas`}; você pode mostrá-las à equipe na entrega.`
        : "";
      setMensagem({
        texto: `Doação registrada. A equipe vai usar seu telefone para combinar a entrega. Obrigado!${aviso}`,
        tipo: "sucesso",
      });
      fotos.forEach((f) => URL.revokeObjectURL(f.previa));
      setFotos([]);
      setNome("");
      setTelefone("");
      setEmail("");
      setMateriais([""]);
    } catch (erro) {
      const campos = errosPorCampo(erro);
      setErros(campos);
      const texto = Object.keys(campos).length
        ? "Confira os campos destacados."
        : erro instanceof ApiError
          ? acentuar(erro.message)
          : "Falha ao registrar doação.";
      setMensagem({ texto, tipo: "erro" });
    } finally {
      setCarregando(false);
    }
  }

  return (
    <Layout publica largura="max-w-5xl">
      <CabecalhoPagina
        titulo="Doar um equipamento"
        descricao={
          <>
            Aceitamos eletrônicos em <strong className="text-ice">qualquer estado de conservação</strong>, funcionando
            ou não.
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 mb-10 lg:grid-cols-[1fr_1.6fr]">
      <aside className="flex flex-col gap-5">
        <section aria-labelledby="titulo-aceitamos">
          <h2 id="titulo-aceitamos" className="mb-2 font-sub text-lg text-ice">O que aceitamos</h2>
          <ul className="flex flex-wrap gap-2 text-sm text-gray-300">
            {ACEITOS.map((item) => (
              <li key={item} className="rounded-full border border-cyan/30 px-3 py-1">{item}</li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="titulo-depois">
          <h2 id="titulo-depois" className="mb-2 font-sub text-lg text-ice">Depois de registrar</h2>
          <p className="text-sm leading-relaxed text-gray-400">
            A equipe usa o seu telefone para combinar a entrega. O atendimento é de segunda a sexta, das 14h às 18h, no
            UNIPÊ.
          </p>
        </section>
      </aside>

      <div className="flex min-w-0 flex-col gap-4">
      <Banner texto={mensagem?.texto ?? null} tipo={mensagem?.tipo} />

      <form onSubmit={registrar} className="cartao p-5 md:p-6 flex flex-col gap-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-gray-300">Nome completo *</span>
            <input type="text" required maxLength={100} placeholder="Nome do doador" value={nome}
              onChange={(e) => setNome(e.target.value)} className={CAMPO}
              aria-invalid={erros.nome ? true : undefined} aria-describedby={erros.nome ? "doacao-nome-erro" : undefined} />
            {erros.nome && <span id="doacao-nome-erro" className="text-sm text-red-300">{erros.nome}</span>}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-gray-300">Telefone ou WhatsApp *</span>
            <input type="tel" required maxLength={20} placeholder="(83) 9 XXXX-XXXX" value={telefone}
              onChange={(e) => setTelefone(e.target.value)} className={CAMPO}
              aria-invalid={erros.telefone ? true : undefined} aria-describedby={erros.telefone ? "doacao-telefone-erro" : undefined} />
            {erros.telefone && <span id="doacao-telefone-erro" className="text-sm text-red-300">{erros.telefone}</span>}
          </label>
          <label className="flex flex-col gap-1.5 md:col-span-2">
            <span className="text-sm font-semibold text-gray-300">E-mail (opcional)</span>
            <input type="email" maxLength={120} placeholder="nome@exemplo.com" value={email}
              onChange={(e) => setEmail(e.target.value)} className={CAMPO}
              aria-invalid={erros.email ? true : undefined} aria-describedby={erros.email ? "doacao-email-erro" : undefined} />
            {erros.email && <span id="doacao-email-erro" className="text-sm text-red-300">{erros.email}</span>}
          </label>
        </div>

        <p className="text-sm text-gray-400">
          Usamos seu telefone e e-mail só para combinar a entrega da doação. Eles são vistos apenas pelos
          administradores do projeto.
        </p>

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

        <FotosDaDoacao fotos={fotos} onChange={setFotos} />

        <button type="submit" disabled={carregando} className="btn-neon-fill w-full rounded-[10px] py-3 font-semibold">
          <span>{carregando ? "Registrando…" : "Registrar doação"}</span>
        </button>
      </form>
      </div>
      </div>
    </Layout>
  );
}
