import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Banner } from "./Banner";
import { Modal } from "./Modal";
import { BOTAO_CIANO, BOTAO_NEUTRO, CAMPO } from "./ForumPecas";
import { getToken } from "../lib/api";
import { useAuth } from "../lib/auth";
import { errosPorCampo } from "../lib/erros";
import { REGRAS_DO_FORUM } from "../lib/forum";
import { desenharBotaoGoogle, GOOGLE_CLIENT_ID } from "../lib/google";
import type { Visitante } from "../lib/types";
import { entrarComGoogle, erroDoApelido, mensagemDoLogin, pedeAceiteDasRegras, renomearVisitante } from "../lib/visitante";

/**
 * Botao "Entrar com Google" do visitante. Sem VITE_GOOGLE_CLIENT_ID nao
 * renderiza nada (e o script do Google nao e carregado); com alguem ja
 * conectado, tambem nao.
 */
export function EntrarComGoogle({ onEntrou }: { onEntrou?: () => void }) {
  const { usuario, visitante } = useAuth();
  if (!GOOGLE_CLIENT_ID || usuario || visitante) return null;
  return <BotaoGoogle onEntrou={onEntrou} />;
}

/** Primeiro acesso: aceitar as regras e depois conferir o apelido. */
type Etapa = { tipo: "regras" } | { tipo: "apelido"; token: string; visitante: Visitante } | null;

function BotaoGoogle({ onEntrou }: { onEntrou?: () => void }) {
  const { loginVisitante } = useAuth();
  const alvo = useRef<HTMLDivElement>(null);
  // O ID token fica so em memoria, ate o aceite das regras.
  const credencial = useRef<string | null>(null);
  const ocupado = useRef(false);
  const [carga, setCarga] = useState<"carregando" | "pronto" | "falhou">("carregando");
  const [tentativa, setTentativa] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [etapa, setEtapa] = useState<Etapa>(null);
  const [aceito, setAceito] = useState(false);
  const [apelido, setApelido] = useState("");
  const [erroApelido, setErroApelido] = useState<string | null>(null);

  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  /** Depois de uma espera: a tela saiu, ou um aluno entrou (aqui ou em outra aba)? Entao o resultado nao vale. */
  function descartar(): boolean {
    if (montado.current && !getToken()) return false;
    credencial.current = null;
    setEtapa(null);
    return true;
  }

  function concluir(token: string, novo: Visitante) {
    if (descartar()) return;
    try {
      loginVisitante(token, novo);
    } catch {
      setEtapa(null);
      setErro("Não foi possível guardar a sessão neste navegador. Libere o armazenamento do site e tente de novo.");
      return;
    }
    onEntrou?.();
  }

  async function entrar(credential: string, aceitoRegras?: boolean) {
    if (ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    setErro(null);
    try {
      const r = await entrarComGoogle(credential, aceitoRegras);
      if (descartar()) return;
      credencial.current = null;
      if (aceitoRegras) {
        setApelido(r.visitante.nome);
        setErroApelido(null);
        setEtapa({ tipo: "apelido", ...r });
      } else concluir(r.token, r.visitante);
    } catch (e) {
      if (descartar()) return;
      if (!aceitoRegras && pedeAceiteDasRegras(e)) {
        credencial.current = credential;
        setAceito(false);
        setEtapa({ tipo: "regras" });
      } else {
        credencial.current = null;
        setEtapa(null);
        setErro(mensagemDoLogin(e));
      }
    } finally {
      ocupado.current = false;
      setEnviando(false);
    }
  }

  const aoReceber = useRef(entrar);
  aoReceber.current = entrar;

  useEffect(() => {
    let ativo = true;
    setCarga("carregando");
    if (!alvo.current) return;
    desenharBotaoGoogle(alvo.current, (c) => ativo && void aoReceber.current(c))
      .then(() => ativo && setCarga("pronto"))
      .catch(() => ativo && setCarga("falhou"));
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  function cancelarRegras() {
    if (ocupado.current) return;
    credencial.current = null;
    setEtapa(null);
  }

  /** Fecha a etapa do apelido sem mudar nada: a conta ja existe, entao entra. */
  function manterApelido() {
    if (etapa?.tipo === "apelido" && !ocupado.current) concluir(etapa.token, etapa.visitante);
  }

  async function salvarApelido(e: FormEvent) {
    e.preventDefault();
    if (etapa?.tipo !== "apelido" || ocupado.current) return;
    const nome = apelido.trim();
    const invalido = erroDoApelido(nome);
    setErroApelido(invalido);
    if (invalido) return;
    if (nome === etapa.visitante.nome) return manterApelido();
    ocupado.current = true;
    setEnviando(true);
    try {
      const conta = await renomearVisitante(nome, etapa.token);
      concluir(etapa.token, { uuid: conta.uuid, nome: conta.nome });
    } catch (err) {
      if (descartar()) return;
      setErroApelido(errosPorCampo(err).nome ?? "Não foi possível salvar o apelido. Tente de novo ou mantenha o atual.");
    } finally {
      ocupado.current = false;
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 items-start">
      <p className="text-sm text-gray-400">Não é aluno? Entre como visitante:</p>
      <div ref={alvo} className={`min-h-10 ${enviando ? "pointer-events-none opacity-60" : ""}`} aria-busy={enviando} />
      {(carga === "carregando" || enviando) && !etapa && (
        <p className="text-sm text-gray-400" role="status">
          {enviando ? "Entrando..." : "Carregando o botão do Google..."}
        </p>
      )}
      {carga === "falhou" && (
        <>
          <Banner texto="Não foi possível carregar o login do Google." />
          <button type="button" className={BOTAO_NEUTRO} onClick={() => setTentativa((n) => n + 1)}>
            Tentar novamente
          </button>
        </>
      )}
      <Banner texto={erro} />

      {/* No body: um ancestral com blur ou transformacao prenderia o modal dentro do cartao. */}
      {createPortal(
        <>
          <Modal aberto={etapa?.tipo === "regras"} onFechar={cancelarRegras} titulo="Primeiro acesso" fecharAoClicarFora={false}>
            <p className="text-gray-300 mb-2">Para participar do fórum, combine com a gente:</p>
            <ul className="list-disc pl-5 text-gray-300 flex flex-col gap-1.5 mb-3">
              {REGRAS_DO_FORUM.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p className="text-sm text-gray-400 mb-3">
              Guardamos o identificador da sua conta Google, o e-mail e o apelido. Veja o{" "}
              <Link to="/privacidade" target="_blank" rel="noreferrer" className="text-cyan underline">
                aviso de privacidade (abre em outra aba)
              </Link>
              .
            </p>
            <label className="flex items-center gap-2 text-ice mb-4">
              <input type="checkbox" checked={aceito} disabled={enviando} onChange={(e) => setAceito(e.target.checked)} />
              Li e aceito
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={BOTAO_NEUTRO} onClick={cancelarRegras} disabled={enviando}>
                Cancelar
              </button>
              <button
                type="button"
                className={BOTAO_CIANO}
                disabled={!aceito || enviando}
                onClick={() => credencial.current && void entrar(credencial.current, true)}
              >
                {enviando ? "Entrando..." : "Entrar"}
              </button>
            </div>
          </Modal>

          <Modal aberto={etapa?.tipo === "apelido"} onFechar={manterApelido} titulo="Seu apelido no fórum" fecharAoClicarFora={false}>
            <form onSubmit={salvarApelido} className="flex flex-col gap-3">
              <label className="text-sm text-gray-400">
                Apelido (aparece para todas as pessoas)
                <input
                  autoFocus
                  value={apelido}
                  onChange={(e) => setApelido(e.target.value)}
                  aria-invalid={Boolean(erroApelido)}
                  className={CAMPO}
                />
              </label>
              <Banner texto={erroApelido} />
              <div className="flex justify-end gap-2">
                <button type="button" className={BOTAO_NEUTRO} disabled={enviando} onClick={manterApelido}>
                  Manter o atual
                </button>
                <button type="submit" className={BOTAO_CIANO} disabled={enviando}>
                  {enviando ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </Modal>
        </>,
        document.body,
      )}
    </div>
  );
}
