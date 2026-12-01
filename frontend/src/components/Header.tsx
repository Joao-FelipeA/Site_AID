import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Marca } from "./Marca";

interface ItemNav {
  chave: string;
  label: string;
  href: string;
}

function itensNav(logado: boolean, eAdmin: boolean): ItemNav[] {
  const primeiro: ItemNav = logado
    ? eAdmin
      ? { chave: "admin", label: "Painel Admin", href: "/admin" }
      : { chave: "dashboard", label: "Dashboard", href: "/dashboard" }
    : { chave: "login", label: "Entrar", href: "/login" };

  return [
    { chave: "inicio", label: "Início", href: "/" },
    primeiro,
    { chave: "quem-somos", label: "Quem Nós Somos", href: "/quem-somos" },
    { chave: "doacao", label: "Doação", href: "/doacao" },
    { chave: "fale-conosco", label: "Fale Conosco", href: "/fale-conosco" },
  ];
}

export function Header() {
  const { usuario, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuAberto, setMenuAberto] = useState(false);

  const links = itensNav(!!usuario, !!usuario?.eAdmin);

  function sair() {
    logout();
    setMenuAberto(false);
    navigate("/login");
  }

  return (
    <>
      <header className="print:hidden w-full flex justify-between items-center px-6 md:px-12 py-3 border-b border-[rgba(0,212,255,0.15)] bg-background/50 backdrop-blur-xl z-50">
        <Marca />

        <nav className="hidden md:flex gap-4 lg:gap-8 text-[0.8rem] font-headline font-semibold items-center">
          {links.map((link) => {
            const ativo = location.pathname === link.href;
            return (
              <Link
                key={link.chave}
                to={link.href}
                className={`relative flex flex-col group transition-colors ${ativo ? "text-white" : "text-gray-400 hover:text-white"}`}
              >
                <span>{link.label}</span>
                {ativo && (
                  <div className="absolute -bottom-[23px] left-0 w-full h-[2px] bg-cyan " />
                )}
              </Link>
            );
          })}
          {usuario && (
            <button
              onClick={sair}
              className="text-red-400 hover:text-red-300 transition-colors ml-4 border border-red-500/30 px-3 py-1 rounded text-[0.8rem]"
            >
              Sair ({usuario.nome})
            </button>
          )}
        </nav>

        <button
          className="md:hidden flex flex-col justify-center items-center gap-[6px] p-3 z-50 border border-cyan/30 rounded"
          onClick={() => setMenuAberto((a) => !a)}
        >
          <span
            className={`block w-7 h-[3px] bg-cyan rounded transition-all duration-300 shadow-[0_0_6px_#00d4ff] ${menuAberto ? "rotate-45 translate-y-[7px]" : ""}`}
          />
          <span className={`block w-7 h-[3px] bg-cyan rounded transition-all duration-300 shadow-[0_0_6px_#00d4ff] ${menuAberto ? "opacity-0" : ""}`} />
          <span
            className={`block w-7 h-[3px] bg-cyan rounded transition-all duration-300 shadow-[0_0_6px_#00d4ff] ${menuAberto ? "-rotate-45 -translate-y-[7px]" : ""}`}
          />
        </button>
      </header>

      <div
        className={`fixed inset-0 bg-background/95 backdrop-blur-xl z-40 flex flex-col items-center justify-center gap-6 transition-all duration-300 md:hidden ${
          menuAberto ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      >
        {links.map((link) => {
          const ativo = location.pathname === link.href;
          return (
            <Link
              key={link.chave}
              to={link.href}
              onClick={() => setMenuAberto(false)}
              className={`text-lg font-headline font-semibold transition-colors hover:text-cyan ${ativo ? "text-cyan" : "text-gray-400"}`}
            >
              {link.label}
            </Link>
          );
        })}
        {usuario && (
          <button
            onClick={sair}
            className="text-red-400 hover:text-red-300 transition-colors border border-red-500/30 px-6 py-2 rounded mt-4 text-sm font-headline"
          >
            Sair ({usuario.nome})
          </button>
        )}
      </div>
    </>
  );
}
