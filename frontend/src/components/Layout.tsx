import { useState, type ReactNode } from "react";
import { useAuth } from "../lib/auth";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

/**
 * Quem está logado navega pelo menu lateral; visitantes (e quem ainda
 * precisa trocar a senha) veem o cabeçalho simples.
 * `publica`: páginas abertas ao público (início, notícia, quem somos, doação, fale conosco)
 * sempre usam o cabeçalho do site, mesmo com o usuário logado, sem menu lateral.
 */
export function Layout({ children, largura = "max-w-[440px]", publica = false }: { children: ReactNode; largura?: string; publica?: boolean }) {
  const { usuario } = useAuth();
  const [menuAberto, setMenuAberto] = useState(false);
  const comMenu = !publica && Boolean(usuario?.senhaAlterada);

  const conteudo = (
    <main className="flex-grow flex flex-col items-center px-4 md:px-7 py-6 w-full">
      <div className={`w-full ${largura} flex flex-col gap-4`}>{children}</div>
    </main>
  );

  if (!comMenu) {
    return (
      <div className="flex flex-col min-h-screen">
        <Header />
        {conteudo}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Sidebar aberto={menuAberto} onFechar={() => setMenuAberto(false)} />
      <div className="flex flex-col min-h-screen min-w-0 lg:ml-64 print:ml-0">
        <Topbar onAbrirMenu={() => setMenuAberto(true)} />
        {conteudo}
      </div>
    </div>
  );
}
