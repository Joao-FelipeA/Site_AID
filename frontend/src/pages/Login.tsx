import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { HudContainer } from "../components/HudContainer";
import { Banner } from "../components/Banner";
import { Dica } from "../components/Dica";
import { RedefinirComGoogle } from "../components/RedefinirComGoogle";
import { GOOGLE_CLIENT_ID } from "../lib/google";
import { api, ApiError } from "../lib/api";
import { useAuth, paginaInicialParaUsuario } from "../lib/auth";
import { acentuar } from "../lib/erros";
import { destinoSeguro } from "../lib/redirecionar";
import type { Usuario } from "../lib/types";
import { soNumeros } from "../lib/rgm";

export function Login() {
  const { usuario, login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [rgm, setRgm] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  // Primeiro acesso: o servidor pede tambem o telefone (ou e-mail) cadastrado.
  const [pedir, setPedir] = useState<"telefone" | "email" | null>(null);
  const [confirmacao, setConfirmacao] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [mensagem, setMensagem] = useState<{ texto: string; tipo: "erro" | "sucesso" } | null>(null);

  const [rgmReset, setRgmReset] = useState("");
  const [carregandoReset, setCarregandoReset] = useState(false);
  const [ajudaAberta, setAjudaAberta] = useState(false);

  useEffect(() => {
    if (usuario) {
      const destino = destinoSeguro(params.get("redirect"), paginaInicialParaUsuario(usuario));
      navigate(!usuario.senhaAlterada ? `/trocar-senha?redirect=${encodeURIComponent(destino)}` : destino, {
        replace: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function entrar(evento: FormEvent) {
    evento.preventDefault();
    setMensagem(null);
    setCarregando(true);

    try {
      const { token, usuario: usuarioLogado } = await api.post<{ token: string; usuario: Usuario }>(
        "/auth/login",
        { rgm, senha, ...(pedir ? { confirmacao } : {}) },
      );
      login(token, usuarioLogado);

      const destino = destinoSeguro(params.get("redirect"), paginaInicialParaUsuario(usuarioLogado));
      navigate(
        !usuarioLogado.senhaAlterada ? `/trocar-senha?redirect=${encodeURIComponent(destino)}` : destino,
      );
    } catch (erro) {
      const campo = erro instanceof ApiError ? (erro.corpo as { pedirConfirmacao?: "telefone" | "email" } | null)?.pedirConfirmacao : undefined;
      if (campo) setPedir(campo);
      setMensagem({ texto: erro instanceof ApiError ? acentuar(erro.message) : "Falha ao entrar.", tipo: "erro" });
      setCarregando(false);
    }
  }

  async function solicitarReset(evento: FormEvent) {
    evento.preventDefault();
    setMensagem(null);
    setCarregandoReset(true);

    try {
      const resposta = await api.post<{ mensagem: string }>("/auth/esqueci-senha", { rgm: rgmReset });
      setMensagem({ texto: resposta.mensagem, tipo: "sucesso" });
      setRgmReset("");
    } catch (erro) {
      setMensagem({ texto: erro instanceof ApiError ? erro.message : "Falha ao enviar a solicitação.", tipo: "erro" });
    } finally {
      setCarregandoReset(false);
    }
  }

  const paraPresenca = (params.get("redirect") ?? "").startsWith("/presenca-confirmar");

  return (
    <Layout>
      {paraPresenca && (
        <p role="note" className="text-sm text-gray-300 text-center">
          Entre na sua conta. Depois de entrar, escaneie de novo o QR da tela da sala: o código muda a cada poucos segundos.
        </p>
      )}

      <HudContainer>
        <div className="flex flex-col items-center mb-4">
          <div aria-hidden="true" className="mb-1.5 text-neon ">
            <span aria-hidden="true" className="material-symbols-outlined text-[36px]">{paraPresenca ? "assignment" : "login"}</span>
          </div>
          <h1 className="font-headline text-2xl font-semibold text-white mb-1">{paraPresenca ? "Confirme sua presença" : "Entrar"}</h1>
          <p className="font-body text-sm text-gray-400 max-w-[85%] leading-relaxed text-center">
            {paraPresenca
              ? "Entre com seu RGM e senha para registrar a presença."
              : "Área dos alunos e da equipe do AID. Use seu RGM e senha."}
          </p>
        </div>

        <form id="entrar" onSubmit={entrar} className="w-full flex flex-col gap-4">
          <div className="flex flex-col gap-4 w-full">
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center px-1">
                <span className="font-body text-xs text-gray-300 font-semibold">
                  RGM
                </span>
                <Dica rotulo="RGM" texto="Seu número de RGM, o mesmo da matrícula." />
              </div>
              <div className="relative w-full rounded-md input-glow-border bg-sunken flex items-center px-3 py-2.5">
                <input
                  type="text"
                  placeholder="RGM"
                  aria-label="RGM"
                  autoComplete="username"
                  required
                  value={rgm}
                  inputMode="numeric"
                  onChange={(e) => {
                    setRgm(soNumeros(e.target.value));
                    setPedir(null);
                    setConfirmacao("");
                  }}
                  className="w-full bg-transparent border-none text-gray-400 text-base focus:outline-none focus:ring-0 p-0"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center px-1">
                <span className="font-body text-xs text-gray-300 font-semibold">
                  Senha
                </span>
                <Dica rotulo="senha" texto="No primeiro acesso: as 3 primeiras letras do seu nome, o símbolo @ e os 4 últimos dígitos do RGM. Depois, o sistema pede que você crie uma senha nova." />
              </div>
              <div className="relative w-full rounded-md input-glow-border bg-sunken flex items-center px-3 py-2.5">
                <input
                  type={mostrarSenha ? "text" : "password"}
                  placeholder="********"
                  aria-label="Senha"
                  autoComplete="current-password"
                  required
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className={`w-full bg-transparent border-none text-gray-400 text-base focus:outline-none focus:ring-0 p-0 ${mostrarSenha ? "" : ""}`}
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((v) => !v)}
                  aria-label={mostrarSenha ? "Esconder a senha" : "Mostrar a senha"}
                  className={`ml-2 transition-colors flex items-center ${mostrarSenha ? "text-cyan" : "text-gray-400 hover:text-cyan"}`}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    {mostrarSenha ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>
            {pedir && (
              <label className="flex flex-col gap-1.5">
                <span className="px-1 font-body text-xs text-gray-300 font-semibold">
                  {pedir === "telefone" ? "Telefone cadastrado, com DDD" : "E-mail cadastrado"}
                </span>
                <input
                  type={pedir === "telefone" ? "tel" : "email"}
                  autoComplete={pedir === "telefone" ? "tel" : "email"}
                  required
                  autoFocus
                  maxLength={120}
                  value={confirmacao}
                  onChange={(e) => setConfirmacao(e.target.value)}
                  className="w-full rounded-md input-glow-border bg-sunken px-3 py-2.5 text-base text-gray-400 focus:outline-none"
                />
              </label>
            )}
          </div>
        </form>

        <button
          type="submit"
          form="entrar"
          disabled={carregando}
          className="w-full mt-4 btn-neon-fill rounded-md py-[8px] flex justify-center items-center"
        >
          <span className="font-headline font-bold text-[0.95rem] text-white">
            Entrar
          </span>
        </button>

        <details onToggle={(e) => setAjudaAberta(e.currentTarget.open)} className="mt-4 w-full bg-sunken/50 border border-cyan/20 rounded-sm group overflow-hidden [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex items-center gap-2 p-2.5 cursor-pointer select-none list-none relative hover:bg-cyan/5 transition-colors">
            <span aria-hidden="true" className="material-symbols-outlined text-gray-400 text-[18px] transition-transform duration-200 group-open:rotate-90">
              expand_more
            </span>
            <span aria-hidden="true" className="material-symbols-outlined text-cyan text-[16px]">autorenew</span>
            <span className="text-gray-200 text-[0.8rem] font-medium group-hover:text-white transition-colors">
              Esqueci minha senha
            </span>
          </summary>
          <div className="p-4 pt-2 flex flex-col gap-3 border-t border-cyan/10">
            {/* So com a ajuda aberta: a tela de entrada nao carrega o script do Google a toa. */}
            {GOOGLE_CLIENT_ID && ajudaAberta && (
              <div className="border-b border-cyan/10 pb-3">
                <RedefinirComGoogle
                  onPronto={(r) => {
                    setRgm(r);
                    setSenha("");
                    setMensagem({ texto: `Senha trocada. Entre com o RGM ${r} e a senha nova.`, tipo: "sucesso" });
                  }}
                />
              </div>
            )}
            <p className="text-gray-400 text-[0.8rem] font-light leading-relaxed">
              Digite seu RGM. Um administrador vai receber sua solicitação e redefinir sua senha
              manualmente.
            </p>
            <form onSubmit={solicitarReset} className="flex flex-col gap-3">
              <div className="relative w-full rounded border border-cyan/20 bg-sunken flex items-center px-3 py-1.5 focus-within:border-cyan focus-within:transition-all">
                <input
                  type="text"
                  placeholder="RGM"
                  aria-label="RGM para redefinir a senha"
                  required
                  value={rgmReset}
                  inputMode="numeric"
                  onChange={(e) => setRgmReset(soNumeros(e.target.value))}
                  className="w-full bg-transparent border-none text-gray-400 text-sm focus:outline-none focus:ring-0 p-0"
                />
              </div>
              <button
                type="submit"
                disabled={carregandoReset}
                className="w-full border border-cyan/50 bg-cyan/10 hover:bg-cyan/20 transition-colors rounded-sm py-2 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-cyan text-[16px]">forward_to_inbox</span>
                <span className="font-headline font-bold text-[0.8rem] text-cyan">
                  Solicitar Redefinição
                </span>
              </button>
            </form>
          </div>
        </details>

      </HudContainer>

      <Banner texto={mensagem?.texto ?? null} tipo={mensagem?.tipo} />

      <p className="text-center text-sm text-gray-400">
        Ainda não participa?{" "}
        <Link to="/quero-participar" className="font-semibold text-neon underline">
          Peça sua vaga
        </Link>
      </p>
    </Layout>
  );
}
