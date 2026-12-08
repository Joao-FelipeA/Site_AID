import { useState } from "react";
import { Banner } from "../../components/Banner";
import { api, ApiError } from "../../lib/api";
import { BOTAO_CIANO, BOTAO_NEUTRO } from "./turmaEstilos";

interface Props {
  selecao: { id: number | string; checkinAberto: boolean; linkGrupo: string | null };
  confirmados: number;
  desabilitado: boolean;
  onMudou: () => Promise<void> | void;
}

/** Quadro do check-in da imersao: link do grupo, telao e encerramento. */
export function CheckinImersao({ selecao, confirmados, desabilitado, onMudou }: Props) {
  const [link, setLink] = useState(selecao.linkGrupo ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const telao = `/chamada/imersao/${selecao.id}`;

  async function executar(acao: () => Promise<unknown>) {
    setErro(null);
    setOcupado(true);
    try {
      await acao();
      await onMudou();
    } catch (e) {
      const campo = e instanceof ApiError ? e.detalhes : undefined;
      setErro(
        e instanceof ApiError
          ? JSON.stringify(campo ?? "").includes("WhatsApp") || e.message.includes("WhatsApp")
            ? "Cole o link de convite do grupo do WhatsApp (começa com https://chat.whatsapp.com/)."
            : "Não foi possível concluir. Tente de novo."
          : "Sem conexão. Tente de novo.",
      );
    } finally {
      setOcupado(false);
    }
  }

  function abrir() {
    // A aba precisa abrir ainda no clique, senao o navegador bloqueia como pop-up.
    const aba = window.open("", "_blank");
    void executar(async () => {
      try {
        await api.post("/admin-turma/checkin/abrir", { linkGrupo: link.trim() });
      } catch (e) {
        aba?.close();
        throw e;
      }
      if (aba) aba.location.href = telao;
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-cyan/30 p-3">
      <h3 className="font-sub text-ice">Check-in pelo QR code</h3>
      <p className="text-sm text-gray-400">
        Cada candidato escaneia o telão, informa o RGM, escolhe os dias e recebe o link do grupo.
      </p>
      <label className="flex flex-col gap-1 text-sm text-gray-300">
        Link do grupo do WhatsApp
        <input
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://chat.whatsapp.com/..."
          className="w-full rounded border border-cyan/40 bg-sunken p-2 text-sm text-ice"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={desabilitado || ocupado || !link.trim()} onClick={abrir} className={BOTAO_CIANO}>
          {selecao.checkinAberto ? "Abrir o telão de novo" : "Abrir check-in"}
        </button>
        {selecao.checkinAberto && (
          <>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void executar(() => api.post("/admin-turma/checkin/encerrar"))}
              className={BOTAO_NEUTRO}
            >
              Encerrar check-in
            </button>
            <a href={telao} target="_blank" rel="noreferrer" className="text-sm text-cyan underline">
              Telão
            </a>
          </>
        )}
        <button type="button" disabled={desabilitado || ocupado} onClick={() => void executar(async () => {})} className={BOTAO_NEUTRO}>
          Atualizar lista
        </button>
      </div>
      <p role="status" className="text-sm text-gray-300">
        {selecao.checkinAberto ? "Check-in aberto. " : ""}
        {confirmados} {confirmados === 1 ? "confirmado" : "confirmados"} pelo QR.
      </p>
      <Banner texto={erro} />
    </div>
  );
}
