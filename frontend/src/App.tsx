import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute, AdminRoute } from "./components/RouteGuards";
import { Inicio } from "./pages/Inicio";
import { Noticia } from "./pages/Noticia";
import { Login } from "./pages/Login";
import { TrocarSenha } from "./pages/TrocarSenha";
import { Dashboard } from "./pages/Dashboard";
import { Imersao } from "./pages/Imersao";
import { Materiais } from "./pages/Materiais";
import { Perfil } from "./pages/Perfil";
import { PresencaConfirmar } from "./pages/PresencaConfirmar";
import { PresencaConfirmarRobotica } from "./pages/PresencaConfirmarRobotica";
import { Doacao } from "./pages/Doacao";
import { QuemSomos } from "./pages/QuemSomos";
import { QueroParticipar } from "./pages/QueroParticipar";
import { FaleConosco } from "./pages/FaleConosco";
import { Forum } from "./pages/Forum";
import { ForumTopico } from "./pages/ForumTopico";
import { MinhaConta } from "./pages/MinhaConta";
import { Privacidade } from "./pages/Privacidade";

// Telas so de administrador: baixadas apenas quando abertas, para o resto carregar mais rapido.
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard").then((m) => ({ default: m.AdminDashboard })));
const PlanejamentoPage = lazy(() => import("./pages/planejamento/PlanejamentoPage").then((m) => ({ default: m.PlanejamentoPage })));
const Chamada = lazy(() => import("./pages/Chamada").then((m) => ({ default: m.Chamada })));

export function App() {
  return (
    <Suspense fallback={<p className="p-8 text-center text-gray-400">Carregando…</p>}>
      <Routes>
        <Route path="/" element={<Inicio />} />
        <Route path="/noticias/:id" element={<Noticia />} />
        <Route path="/login" element={<Login />} />
        <Route path="/doacao" element={<Doacao />} />
        <Route path="/quem-somos" element={<QuemSomos />} />
        <Route path="/fale-conosco" element={<FaleConosco />} />
        <Route path="/quero-participar" element={<QueroParticipar />} />
        <Route path="/imersao" element={<Imersao />} />
        <Route path="/forum" element={<Forum />} />
        <Route path="/forum/:uuid" element={<ForumTopico />} />
        <Route path="/minha-conta" element={<MinhaConta />} />
        <Route path="/privacidade" element={<Privacidade />} />

        <Route element={<ProtectedRoute ignorarSenhaAlterada />}>
          <Route path="/trocar-senha" element={<TrocarSenha />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/materiais" element={<Materiais />} />
          <Route path="/presenca-confirmar" element={<PresencaConfirmar />} />
          <Route path="/presenca-confirmar-robotica" element={<PresencaConfirmarRobotica />} />

          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/chamada/:tipo/:uuid" element={<Chamada />} />
            <Route path="/planejamento" element={<PlanejamentoPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </Suspense>
  );
}
