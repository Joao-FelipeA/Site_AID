import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { destinoSeguro } from "../lib/redirecionar";
import { tokenExpirado } from "../lib/token";

/**
 * Exige login. Por padrao tambem exige que a senha padrao ja tenha sido
 * trocada (redireciona pra /trocar-senha); use `ignorarSenhaAlterada` na
 * propria rota de troca de senha pra evitar loop.
 */
export function ProtectedRoute({ ignorarSenhaAlterada = false }: { ignorarSenhaAlterada?: boolean }) {
  const { usuario, token, logout } = useAuth();
  const location = useLocation();
  const destino = encodeURIComponent(location.pathname + location.search);

  // O token pode vencer com a aba aberta. Sai antes de ir pro login: se o
  // contexto ainda tivesse o usuario, o Login devolveria pra ca em loop.
  const expirado = Boolean(token && tokenExpirado(token));
  useEffect(() => {
    if (expirado) logout();
  }, [expirado, logout]);
  if (expirado) return null;

  if (!token || !usuario) {
    // Saindo da troca de senha, guarda so o destino que ela ja tinha: o Login
    // volta pra troca se precisar, sem aninhar um redirect dentro do outro.
    const volta =
      location.pathname === "/trocar-senha"
        ? destinoSeguro(new URLSearchParams(location.search).get("redirect"), "")
        : null;
    const alvo = location.pathname !== "/trocar-senha" ? destino : volta && encodeURIComponent(volta);
    return <Navigate to={alvo ? `/login?redirect=${alvo}` : "/login"} replace />;
  }

  if (!ignorarSenhaAlterada && !usuario.senhaAlterada) {
    return <Navigate to={`/trocar-senha?redirect=${destino}`} replace />;
  }

  return <Outlet />;
}

/** Use aninhado dentro de <ProtectedRoute>: so verifica e_admin. */
export function AdminRoute() {
  const { usuario } = useAuth();
  if (!usuario?.eAdmin) {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}
