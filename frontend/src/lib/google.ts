/** Google Identity Services: o script so e carregado quando ha ID de cliente configurado. */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? "";

const SCRIPT = "https://accounts.google.com/gsi/client";
const ESPERA_MAXIMA_MS = 15_000;

interface GoogleId {
  initialize: (opcoes: { client_id: string; callback: (resposta: { credential?: string }) => void }) => void;
  renderButton: (elemento: HTMLElement, opcoes: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}

type AoReceber = (credential: string) => void;

let carregando: Promise<GoogleId> | null = null;
// O Google so aceita um callback por pagina: ele repassa ao botao usado por ultimo.
let destino: AoReceber | null = null;

function carregar(): Promise<GoogleId> {
  carregando ??= new Promise<GoogleId>((resolver, rejeitar) => {
    const script = document.createElement("script");
    const falhar = () => {
      clearTimeout(limite);
      script.onload = script.onerror = null;
      // Falha nao fica guardada: a proxima tentativa carrega de novo.
      carregando = null;
      script.remove();
      rejeitar(new Error("Falha ao carregar o login do Google."));
    };
    const limite = setTimeout(falhar, ESPERA_MAXIMA_MS);
    script.src = SCRIPT;
    script.async = true;
    script.onerror = falhar;
    script.onload = () => {
      try {
        const id = window.google?.accounts?.id;
        if (!id) return falhar();
        id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: ({ credential }) => {
            if (credential) destino?.(credential);
          },
        });
        clearTimeout(limite);
        resolver(id);
      } catch {
        falhar();
      }
    };
    document.head.appendChild(script);
  });
  return carregando;
}

/** Desenha o botao oficial em `elemento`; `aoReceber` recebe o ID token (nunca guardado). */
export async function desenharBotaoGoogle(elemento: HTMLElement, aoReceber: AoReceber): Promise<void> {
  const id = await carregar();
  destino = aoReceber;
  elemento.replaceChildren();
  id.renderButton(elemento, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "signin_with",
    locale: "pt-BR",
    click_listener: () => {
      destino = aoReceber;
    },
  });
}
