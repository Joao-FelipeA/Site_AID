import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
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
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Sessao guardada no navegador; se o token ja venceu, apaga e comeca deslogado. */
function lerSessao(): { token: string | null; usuario: Usuario | null } {
  const token = getToken();
  if (token && tokenExpirado(token)) limparSessao();
  return { token: getToken(), usuario: getUsuarioArmazenado() };
}

/** Mesma regra para o visitante. Se houver sessao de aluno, ela vale e a do visitante e apagada. */
function lerSessaoVisitante(): Visitante | null {
  const token = getTokenVisitante();
  const visitante = getVisitanteArmazenado();
  if (getToken() || !token || tokenExpirado(token) || !visitante) {
    limparSessaoVisitante();
    return null;
  }
  return visitante;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessaoInicial] = useState(lerSessao);
  const [usuario, setUsuario] = useState<Usuario | null>(sessaoInicial.usuario);
  const [token, setToken] = useState<string | null>(sessaoInicial.token);
  // Lida depois da sessao do aluno: um token de aluno vencido ja foi apagado acima.
  const [visitante, setVisitante] = useState<Visitante | null>(lerSessaoVisitante);

  useEffect(() => {
    function saiu() {
      limparCacheFotos();
      setVisitante(null);
    }
    window.addEventListener(EVENTO_VISITANTE_SAIU, saiu);
    return () => window.removeEventListener(EVENTO_VISITANTE_SAIU, saiu);
  }, []);

  const loginVisitante = useCallback((novoToken: string, novoVisitante: Visitante) => {
    limparCacheFotos();
    setSessaoVisitante(novoToken, novoVisitante);
    setToken(null);
    setUsuario(null);
    setVisitante(novoVisitante);
  }, []);

  const logoutVisitante = useCallback(() => {
    limparSessaoVisitante();
    limparCacheFotos();
    setVisitante(null);
  }, []);

  const atualizarVisitante = useCallback((novo: Visitante) => {
    const atual = getTokenVisitante();
    if (!atual) return;
    setSessaoVisitante(atual, novo);
    setVisitante({ uuid: novo.uuid, nome: novo.nome });
  }, []);

  const login = useCallback((novoToken: string, novoUsuario: Usuario) => {
    limparCacheFotos();
    setSessao(novoToken, novoUsuario);
    setVisitante(null);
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
      if (token) setSessao(token, novoUsuario);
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
