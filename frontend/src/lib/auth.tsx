import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  assumirVisitante,
  CHAVES_DE_SESSAO,
  encerrarSessaoVisitante,
  EVENTO_VISITANTE_SAIU,
  getToken,
  getTokenVisitante,
  getUsuarioArmazenado,
  getVisitanteArmazenado,
  limparSessao,
  limparSessaoVisitante,
  setSessao,
  setSessaoVisitante,
} from "./api";
import { limparCacheFotos } from "./fotos";
import { tokenExpirado } from "./token";
import type { Usuario, Visitante } from "./types";

interface AuthContextValue {
  usuario: Usuario | null;
  token: string | null;
  login: (token: string, usuario: Usuario) => void;
  logout: () => void;
  atualizarUsuario: (usuario: Usuario) => void;
  /** Conta de visitante do forum; nunca preenchida junto com `usuario`. */
  visitante: Visitante | null;
  loginVisitante: (token: string, visitante: Visitante) => void;
  logoutVisitante: () => void;
  atualizarVisitante: (visitante: Visitante) => void;
  /** A sessao do visitante venceu ou foi recusada: mostrar o aviso. */
  visitanteExpirou: boolean;
  dispensarAvisoVisitante: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Sessao guardada no navegador; se o token ja venceu, apaga e comeca deslogado. */
function lerSessao(): { token: string | null; usuario: Usuario | null } {
  const token = getToken();
  if (token && tokenExpirado(token)) limparSessao();
  return { token: getToken(), usuario: getUsuarioArmazenado() };
}

/**
 * Mesma regra para o visitante. Se houver sessao de aluno, ela vale e a do
 * visitante e apagada. O token vencido e apagado depois, num efeito: assim o
 * React pode repetir esta leitura sem perder o aviso.
 */
function lerSessaoVisitante(): { visitante: Visitante | null; expirou: boolean } {
  const token = getTokenVisitante();
  const visitante = getVisitanteArmazenado();
  if (!getToken() && token && visitante) {
    if (tokenExpirado(token)) return { visitante: null, expirou: true };
    // Antes dos efeitos das paginas, que ja fazem requisicoes.
    assumirVisitante(visitante.uuid);
    return { visitante, expirou: false };
  }
  limparSessaoVisitante();
  return { visitante: null, expirou: false };
}

/** Quem esta conectado segundo o armazenamento (comum a todas as abas). So le. */
function identidadeGuardada(): string {
  if (getToken()) return `aluno:${getUsuarioArmazenado()?.uuid ?? ""}`;
  const token = getTokenVisitante();
  const visitante = getVisitanteArmazenado();
  return token && visitante && !tokenExpirado(token) ? `visitante:${visitante.uuid}` : "";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessaoInicial] = useState(lerSessao);
  const [usuario, setUsuario] = useState<Usuario | null>(sessaoInicial.usuario);
  const [token, setToken] = useState<string | null>(sessaoInicial.token);
  // Lida depois da sessao do aluno: um token de aluno vencido ja foi apagado acima.
  const [visitanteInicial] = useState(lerSessaoVisitante);
  const [visitante, setVisitante] = useState<Visitante | null>(visitanteInicial.visitante);
  const [visitanteExpirou, setVisitanteExpirou] = useState(visitanteInicial.expirou);
  const dispensarAvisoVisitante = useCallback(() => setVisitanteExpirou(false), []);

  useEffect(() => {
    if (visitanteInicial.expirou) limparSessaoVisitante();
  }, [visitanteInicial]);

  useEffect(() => {
    function saiu() {
      limparCacheFotos();
      setVisitante(null);
      setVisitanteExpirou(true);
    }
    window.addEventListener(EVENTO_VISITANTE_SAIU, saiu);
    return () => window.removeEventListener(EVENTO_VISITANTE_SAIU, saiu);
  }, []);

  // O token pode vencer com a aba aberta e sem nenhuma requisicao.
  useEffect(() => {
    if (!visitante) return;
    const conferir = () => {
      const atual = getTokenVisitante();
      if (atual && tokenExpirado(atual)) encerrarSessaoVisitante();
    };
    const intervalo = setInterval(conferir, 30_000);
    return () => clearInterval(intervalo);
  }, [visitante]);

  // Outra aba entrou, saiu ou trocou de conta: esta precisa concordar.
  const identidadeDaAba = useRef("");
  identidadeDaAba.current = usuario ? `aluno:${usuario.uuid}` : visitante ? `visitante:${visitante.uuid}` : "";
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    function sincronizar() {
      try {
        // Mudou quem esta conectado: recarrega, para nenhuma tela guardar dados da conta anterior.
        if (identidadeGuardada() !== identidadeDaAba.current) return window.location.reload();
        setToken(getToken());
        setUsuario(getUsuarioArmazenado());
        if (!getToken()) setVisitante((v) => (v ? getVisitanteArmazenado() : v));
      } catch {
        window.location.reload();
      }
    }
    function mudou(e: StorageEvent) {
      if (e.key !== null && !CHAVES_DE_SESSAO.includes(e.key)) return;
      // A outra aba grava uma chave de cada vez: espera terminar.
      clearTimeout(espera);
      espera = setTimeout(sincronizar, 100);
    }
    window.addEventListener("storage", mudou);
    return () => {
      clearTimeout(espera);
      window.removeEventListener("storage", mudou);
    };
  }, []);

  const loginVisitante = useCallback((novoToken: string, novoVisitante: Visitante) => {
    limparCacheFotos();
    setSessaoVisitante(novoToken, novoVisitante);
    setVisitanteExpirou(false);
    setToken(null);
    setUsuario(null);
    setVisitante(novoVisitante);
  }, []);

  const logoutVisitante = useCallback(() => {
    limparSessaoVisitante();
    limparCacheFotos();
    setVisitante(null);
    setVisitanteExpirou(false);
  }, []);

  const atualizarVisitante = useCallback((novo: Visitante) => {
    const atual = getTokenVisitante();
    if (!atual || getVisitanteArmazenado()?.uuid !== novo.uuid) return;
    try {
      setSessaoVisitante(atual, novo);
    } catch {
      return encerrarSessaoVisitante();
    }
    setVisitante({ uuid: novo.uuid, nome: novo.nome });
  }, []);

  const login = useCallback((novoToken: string, novoUsuario: Usuario) => {
    limparCacheFotos();
    setSessao(novoToken, novoUsuario);
    setVisitante(null);
    setVisitanteExpirou(false);
    setToken(novoToken);
    setUsuario(novoUsuario);
  }, []);

  const logout = useCallback(() => {
    limparSessao();
    limparCacheFotos();
    setToken(null);
    setUsuario(null);
  }, []);

  const atualizarUsuario = useCallback(
    (novoUsuario: Usuario) => {
      setUsuario(novoUsuario);
      // Aba desatualizada nao regrava uma sessao que outra aba ja trocou.
      if (token && getToken() === token) setSessao(token, novoUsuario);
    },
    [token],
  );

  return (
    <AuthContext.Provider
      value={{
        usuario,
        token,
        login,
        logout,
        atualizarUsuario,
        visitante,
        loginVisitante,
        logoutVisitante,
        atualizarVisitante,
        visitanteExpirou,
        dispensarAvisoVisitante,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const contexto = useContext(AuthContext);
  if (!contexto) {
    throw new Error("useAuth deve ser usado dentro de <AuthProvider>.");
  }
  return contexto;
}

export function paginaInicialParaUsuario(usuario: Usuario | null): string {
  return usuario?.eAdmin ? "/admin" : "/dashboard";
}
