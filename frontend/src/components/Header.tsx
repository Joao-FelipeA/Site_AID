import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import Avatar from "./Avatar";
import { Icone } from "./Icone";
import { Marca } from "./Marca";

interface ItemNav {
  chave: string;
  label: string;
  href: string;
  icone: string;
}

const FOCO = "focus-visible:outline-2 focus-visible:outline-cyan focus-visible:outline-offset-2";

export function Header() {
  const { usuario, logout, visitante, logoutVisitante, visitanteExpirou, dispensarAvisoVisitante } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuAberto, setMenuAberto] = useState(false);
  const [contaAberta, setContaAberta] = useState(false);
  const gatilhoRef = useRef<HTMLButtonElement>(null);
  const contaRef = useRef<HTMLDivElement>(null);

  const logado = !!usuario;
  const comPaineis = !!usuario?.senhaAlterada;
  const hrefPainel = usuario?.eAdmin ? "/admin" : "/dashboard";
  const comConta = logado || !!visitante;
  const primeiroNome = usuario ? (usuario.nome.trim().split(/\s+/)[0] ?? "") : (visitante?.nome ?? "");

  const inicio: ItemNav = { chave: "inicio", label: "Início", href: "/", icone: "home" };
  const noticias: ItemNav = { chave: "noticias", label: "Notícias", href: "/#noticias", icone: "newspaper" };
  const painel: ItemNav = { chave: "painel", label: "Meu painel", href: hrefPainel, icone: "dashboard" };
  const quemSomos: ItemNav = { chave: "quem-somos", label: "Quem somos", href: "/quem-somos", icone: "group" };
  const forum: ItemNav = { chave: "forum", label: "Fórum", href: "/forum", icone: "forum" };
  const fale: ItemNav = { chave: "fale-conosco", label: "Fale conosco", href: "/fale-conosco", icone: "chat" };
  const perfil: ItemNav = { chave: "perfil", label: "Meu perfil", href: "/perfil", icone: "person" };

  const minhaConta: ItemNav = { chave: "minha-conta", label: "Minha conta", href: "/minha-conta", icone: "person" };

  const linksDesktop = logado ? (comPaineis ? [inicio, noticias, forum, painel] : [inicio, noticias, forum]) : [inicio, noticias, forum, quemSomos, fale];
  const linksMobile = logado
    ? comPaineis
      ? [inicio, noticias, forum, painel, perfil, quemSomos, fale]
      : [inicio, noticias, forum, quemSomos, fale]
    : visitante
      ? [inicio, noticias, forum, minhaConta, quemSomos, fale]
      : [inicio, noticias, forum, quemSomos, fale];
  const itensConta = visitante ? [minhaConta, forum] : comPaineis ? [painel, perfil, quemSomos, fale] : [quemSomos, fale];

  function ativoItem(item: ItemNav) {
    if (item.chave === "inicio") return location.pathname === "/" && location.hash !== "#noticias";
    if (item.chave === "noticias") return location.pathname === "/" && location.hash === "#noticias";
    if (item.chave === "forum") return location.pathname === "/forum" || location.pathname.startsWith("/forum/");
    return location.pathname === item.href;
  }

  // Fecha menus ao trocar de rota ou âncora.
  useEffect(() => {
    setMenuAberto(false);
    setContaAberta(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!contaAberta) return;
    function fora(e: MouseEvent | TouchEvent) {
      if (contaRef.current && !contaRef.current.contains(e.target as Node)) setContaAberta(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setContaAberta(false);
        gatilhoRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", fora);
    document.addEventListener("touchstart", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("touchstart", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [contaAberta]);

  // Ao abrir o menu da conta, o foco vai para o primeiro item (teclado).
  useEffect(() => {
    if (contaAberta) contaRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [contaAberta]);

  // Overlay mobile: Escape fecha.
  useEffect(() => {
    if (!menuAberto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setMenuAberto(false);
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [menuAberto]);

  function aoTeclarNoMenu(e: React.KeyboardEvent<HTMLDivElement>) {
    const itens = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const atual = itens.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Tab") {
      // Tab é livre; só fecha o menu quando o foco está saindo dele.
      const saindo = e.shiftKey ? atual <= 0 : atual === itens.length - 1;
      if (saindo) setContaAberta(false);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const proximo = e.key === "ArrowDown" ? (atual + 1) % itens.length : (atual - 1 + itens.length) % itens.length;
    e.preventDefault();
    itens[proximo]?.focus();
  }

  function sair() {
    setMenuAberto(false);
    setContaAberta(false);
    if (visitante) {
      logoutVisitante();
      navigate("/forum");
      return;
    }
    logout();
    navigate("/login");
  }

  // Visitante nao tem foto: circulo com a inicial do apelido.
  const avatar = visitante ? (
    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan/20 font-headline text-neon">
      {(Array.from(visitante.nome)[0] ?? "").toUpperCase()}
    </span>
  ) : (
    <Avatar tamanho="mini" />
  );

  const noDoar = location.pathname === "/doacao";
  const noLogin = location.pathname === "/login";
  const classeDoar = (tamanho: string) =>
    `inline-flex items-center gap-1.5 rounded-lg font-headline font-semibold text-sunken transition-colors ${tamanho} ${FOCO} ${
      noDoar ? "bg-neon ring-2 ring-neon ring-offset-2 ring-offset-background" : "bg-cyan hover:bg-neon"
    }`;

  function classeLink(ativo: boolean) {
    return `inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 transition-colors ${FOCO} ${
      ativo ? "bg-cyan/15 font-semibold text-white" : "font-medium text-gray-400 hover:bg-cyan/10 hover:text-white"
    }`;
  }

  return (
    <>
      <header className="print:hidden w-full flex justify-between items-center gap-3 px-6 lg:px-8 xl:px-12 py-3 border-b border-[rgba(0,212,255,0.15)] bg-background/50 backdrop-blur-xl z-50">
        <Marca />

        <nav
          aria-label="Principal"
          className="hidden lg:flex gap-1 xl:gap-2 text-[0.8rem] font-headline items-center whitespace-nowrap"
        >
          {linksDesktop.map((item) => {
            const ativo = ativoItem(item);
            return (
              <Link key={item.chave} to={item.href} aria-current={ativo ? "page" : undefined} className={classeLink(ativo)}>
                <span className="hidden xl:inline-flex"><Icone nome={item.icone} className="text-[18px]" /></span>
                <span>{item.label}</span>
              </Link>
            );
          })}

          <Link to="/doacao" aria-current={noDoar ? "page" : undefined} className={`${classeDoar("h-9 px-3 text-[0.8rem]")} ml-1 xl:ml-2`}>
            <span className="hidden xl:inline-flex"><Icone nome="favorite" className="text-[18px]" /></span>
            <span>Doar</span>
          </Link>

          {!comConta && (
            <Link
              to="/login"
              aria-current={noLogin ? "page" : undefined}
              className={`ml-1 inline-flex h-9 items-center rounded-lg border border-cyan px-3 text-[0.8rem] font-semibold text-neon transition-colors hover:bg-cyan/10 ${FOCO} ${
                noLogin ? "bg-cyan/15" : ""
              }`}
            >
              Entrar
            </Link>
          )}

          {comConta && (
            <div ref={contaRef} className="relative ml-1 xl:ml-3">
              <button
                ref={gatilhoRef}
                type="button"
                aria-haspopup="menu"
                aria-label={`Minha conta, ${primeiroNome}`}
                aria-expanded={contaAberta}
                onClick={() => setContaAberta((a) => !a)}
                className={`flex items-center gap-2 rounded-full border border-[var(--linha)] bg-panel py-1 pl-1 pr-3 text-ice transition-colors hover:border-cyan/50 ${FOCO}`}
              >
                {avatar}
                <span className="max-w-[8rem] truncate">{primeiroNome}</span>
                <Icone nome="expand_more" className={`text-[18px] transition-transform ${contaAberta ? "rotate-180" : ""}`} />
              </button>
              {contaAberta && (
                <div
                  role="menu"
                  aria-label="Minha conta"
                  onKeyDown={aoTeclarNoMenu}
                  className="anim-menu absolute right-0 top-full z-50 mt-2 flex w-56 flex-col gap-0.5 rounded-xl border border-cyan/35 bg-panel p-1.5 shadow-xl"
                >
                  {itensConta.map((item) => (
                    <Link
                      key={item.chave}
                      to={item.href}
                      role="menuitem"
                      aria-current={location.pathname === item.href ? "page" : undefined}
                      onClick={() => setContaAberta(false)}
                      className={`flex items-center gap-2 rounded-lg px-3 py-2 text-ice transition-colors hover:bg-cyan/15 ${FOCO}`}
                    >
                      <Icone nome={item.icone} className="text-[18px] text-neon" />
                      {item.label}
                    </Link>
                  ))}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={sair}
                    className={`mt-1 flex items-center gap-2 rounded-lg border-t border-[var(--linha)] px-3 py-2 text-left text-red-300 transition-colors hover:bg-red-500/10 ${FOCO}`}
                  >
                    <Icone nome="logout" className="text-[18px]" />
                    Sair
                  </button>
                </div>
              )}
            </div>
          )}
        </nav>

        <button
          type="button"
          aria-label={menuAberto ? "Fechar menu" : "Abrir menu"}
          aria-expanded={menuAberto}
          aria-controls="menu-mobile"
          className={`lg:hidden flex flex-col justify-center items-center gap-[6px] p-3 z-50 border border-cyan/30 rounded ${FOCO}`}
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

      {visitanteExpirou && (
        <div
          role="status"
          className="print:hidden flex items-center justify-center gap-3 border-b border-cyan/20 bg-panel px-4 py-2 text-sm text-ice"
        >
          <span>Sua sessão de visitante terminou. Para escrever, entre de novo com o Google.</span>
          <button type="button" onClick={dispensarAvisoVisitante} className={`rounded px-2 text-neon underline ${FOCO}`}>
            Fechar aviso
          </button>
        </div>
      )}

      <div
        id="menu-mobile"
        className={`print:hidden fixed inset-0 bg-background/95 backdrop-blur-xl z-40 flex flex-col items-center justify-center gap-5 overflow-y-auto py-20 transition-all duration-300 lg:hidden ${
          menuAberto ? "opacity-100 pointer-events-auto" : "invisible opacity-0 pointer-events-none"
        }`}
      >
        {comConta && (
          <div className="flex items-center gap-3 rounded-full border border-[var(--linha)] bg-panel py-1 pl-1 pr-4 text-ice">
            {avatar}
            <span className="max-w-[12rem] truncate font-headline">{usuario?.nome ?? visitante?.nome}</span>
          </div>
        )}
        {linksMobile.map((item) => {
          const ativo = ativoItem(item);
          return (
            <Link
              key={item.chave}
              to={item.href}
              aria-current={ativo ? "page" : undefined}
              onClick={() => setMenuAberto(false)}
              className={`flex items-center gap-2 rounded-lg px-4 py-1.5 font-headline text-lg transition-colors hover:text-white ${FOCO} ${
                ativo ? "bg-cyan/15 font-semibold text-white" : "font-medium text-gray-400"
              }`}
            >
              <Icone nome={item.icone} className="text-[22px]" />
              {item.label}
            </Link>
          );
        })}
        <Link
          to="/doacao"
          aria-current={noDoar ? "page" : undefined}
          onClick={() => setMenuAberto(false)}
          className={classeDoar("px-6 py-2 text-base")}
        >
          <Icone nome="favorite" className="text-[22px]" />
          Doar
        </Link>
        {comConta ? (
          <button
            type="button"
            onClick={sair}
            className={`flex items-center gap-2 rounded-lg px-4 py-1.5 font-headline text-lg font-medium text-red-300 transition-colors hover:text-red-200 ${FOCO}`}
          >
            <Icone nome="logout" className="text-[22px]" />
            Sair
          </button>
        ) : (
          <Link
            to="/login"
            aria-current={noLogin ? "page" : undefined}
            onClick={() => setMenuAberto(false)}
            className={`rounded-lg border border-cyan px-8 py-2 font-headline font-semibold text-neon transition-colors hover:bg-cyan/10 ${FOCO} ${
              noLogin ? "bg-cyan/15" : ""
            }`}
          >
            Entrar
          </Link>
        )}
      </div>
    </>
  );
}
