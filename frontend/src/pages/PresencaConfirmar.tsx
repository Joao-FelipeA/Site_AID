import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { HudContainer } from "../components/HudContainer";
import { Banner } from "../components/Banner";
import { api, ApiError } from "../lib/api";
import { acentuar } from "../lib/erros";
import { useAuth } from "../lib/auth";
import { AvisoFaltas } from "../components/AvisoFaltas";
import type { Usuario } from "../lib/types";

interface Props {
  /** Prefixo da rota da API: "/aulas" (normal) ou "/aulas-robotica". */
  caminhoBase?: string;
}

type Estado =
  | { tipo: "confirmando" }
  | { tipo: "confirmada" }
  | { tipo: "jaRegistrada"; texto: string }
  | { tipo: "erro"; texto: string };

function mensagemDeErro(e: unknown): string {
  if (!(e instanceof ApiError)) return "Sem conexão. Escaneie o QR da tela de novo.";
  const texto = e.message.toLowerCase();
  if (texto.includes("vencido")) return "QR vencido. Escaneie o QR da tela de novo.";
  if (e.status === 404) return "QR inválido para esta aula. Escaneie o QR da tela da sala.";
  if (e.status === 429) return "Muitas tentativas seguidas. Aguarde um minuto e escaneie o QR da tela de novo.";
  if (e.status === 409 && texto.includes("chamada")) return "A chamada não está aberta. Fale com o professor.";
  if (texto.includes("invalido")) return "QR inválido para esta aula. Escaneie o QR da tela da sala.";
  if (texto.includes("nao esta matriculado")) {
    return texto.includes("robotica")
      ? "Você não está matriculado neste horário de robótica."
      : "Você não está matriculado neste dia de aula.";
  }
  if (texto.includes("ja foi finalizada")) return "Esta aula já foi finalizada.";
  if (texto.includes("conta arquivada")) return "Sua conta está arquivada e não participa das aulas.";
  return acentuar(e.message);
}

export function PresencaConfirmar({ caminhoBase = "/aulas" }: Props) {
  const { usuario } = useAuth();
  const [params] = useSearchParams();
  const aula = params.get("aula");
  const token = params.get("token");

  const [estado, setEstado] = useState<Estado>({ tipo: "confirmando" });
  const [perfil, setPerfil] = useState<Usuario | null>(null);
  // Uma unica tentativa por link, mesmo com o efeito duplo do StrictMode.
  const enviado = useRef(false);

  // O lembrete de faltas e opcional: se nao carregar, a presenca continua funcionando.
  useEffect(() => {
    api.get<Usuario>("/usuarios/me").then(setPerfil).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!aula || !token || enviado.current) return;
    enviado.current = true;
    api
      .post(`${caminhoBase}/${aula}/presenca`, { token })
      .then(() => setEstado({ tipo: "confirmada" }))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 409 && e.message.toLowerCase().includes("ja registrada")) {
          setEstado({ tipo: "jaRegistrada", texto: "Sua presença já estava registrada nesta aula." });
        } else {
          setEstado({ tipo: "erro", texto: mensagemDeErro(e) });
        }
      })
      .finally(() => {
        // Nao deixa o codigo (que ja venceu) na barra de enderecos.
        try {
          window.history.replaceState(window.history.state, "", window.location.pathname);
        } catch {
          /* sem history: ignora */
        }
      });
  }, [aula, token, caminhoBase]);

  if (!aula || !token) {
    return (
      <Layout>
        <Banner texto="Link de QR code inválido. Escaneie o QR da tela da sala." tipo="erro" />
      </Layout>
    );
  }

  return (
    <Layout>
      <AvisoFaltas faltas={perfil?.faltas} />

      <HudContainer>
        <div className="flex flex-col items-center mb-6 w-full px-2">
          <div className="mb-2 text-cyan ">
            <span className="material-symbols-outlined text-[54px]">qr_code_scanner</span>
          </div>
          <h1 className="font-headline text-2xl font-semibold text-white mb-1 text-center">Presença na aula</h1>
          <p className="font-body text-[0.8rem] text-gray-400 mt-1 mb-5 text-center px-4 leading-relaxed">
            Olá, <strong className="text-white">{usuario?.nome}</strong>!
          </p>

          <div className="w-full bg-sunken/50 border border-cyan/20 p-5 rounded-md flex flex-col items-center text-center">
            {estado.tipo === "confirmando" && (
              <p role="status" className="text-gray-300 text-sm font-medium">
                Confirmando sua presença…
              </p>
            )}
            {estado.tipo === "confirmada" && (
              <div role="status" className="anim-entrar bg-green-500/10 border border-green-500/30 w-full p-4 rounded-md flex flex-col items-center">
                <span className="anim-marcar material-symbols-outlined text-green-400 text-[32px] mb-2">check_circle</span>
                <p className="text-green-400 text-xl font-semibold">Presença confirmada</p>
                <p className="text-gray-300 text-sm mt-1">Pronto, pode fechar esta tela.</p>
              </div>
            )}
            {estado.tipo === "jaRegistrada" && (
              <div role="status" className="anim-entrar bg-cyan/10 border border-cyan/30 w-full p-4 rounded-md flex flex-col items-center">
                <span className="material-symbols-outlined text-cyan text-[32px] mb-2">info</span>
                <p className="text-cyan text-sm font-medium">{estado.texto}</p>
              </div>
            )}
            {estado.tipo === "erro" && (
              <div role="alert" className="anim-entrar bg-red-500/10 border border-red-500/40 w-full p-4 rounded-md flex flex-col items-center">
                <span className="material-symbols-outlined text-red-300 text-[32px] mb-2">error</span>
                <p className="text-red-200 text-sm font-medium">{estado.texto}</p>
              </div>
            )}
            {estado.tipo !== "confirmando" && (
              <Link
                to="/dashboard"
                className="w-full mt-3 border border-cyan/50 text-cyan hover:bg-cyan/10 transition-colors rounded py-3 text-sm font-bold block text-center"
              >
                Ir para meu painel
              </Link>
            )}
          </div>
        </div>
      </HudContainer>
    </Layout>
  );
}
