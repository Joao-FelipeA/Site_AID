import { useEffect, useRef, useState } from "react";
import { Banner } from "./Banner";
import { BOTAO_NEUTRO } from "./ForumPecas";
import { desenharBotaoGoogle } from "../lib/google";

/** Botao oficial do Google: entrega a credencial a tela, sem entrar em conta nenhuma. */
export function BotaoCredencialGoogle({ onCredencial }: { onCredencial: (credential: string) => void }) {
  const alvo = useRef<HTMLDivElement>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const receber = useRef(onCredencial);
  receber.current = onCredencial;

  useEffect(() => {
    let ativo = true;
    setFalhou(false);
    if (!alvo.current) return;
    desenharBotaoGoogle(alvo.current, (c) => ativo && receber.current(c)).catch(() => ativo && setFalhou(true));
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  return (
    <div className="flex flex-col items-start gap-2">
      <div ref={alvo} className="min-h-10" />
      {falhou && (
        <>
          <Banner texto="Não foi possível carregar o login do Google." />
          <button type="button" className={BOTAO_NEUTRO} onClick={() => setTentativa((n) => n + 1)}>
            Tentar novamente
          </button>
        </>
      )}
    </div>
  );
}
