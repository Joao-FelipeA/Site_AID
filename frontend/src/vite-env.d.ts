/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** ID do cliente OAuth do Google; sem ele o botao "Entrar com Google" nao aparece. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
