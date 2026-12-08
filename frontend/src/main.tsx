import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./lib/auth";
import { App } from "./App";
import "./index.css";

// Depois de uma publicacao, uma aba antiga pede um pedaco que nao existe mais: recarrega (uma vez a cada 10 s).
window.addEventListener("vite:preloadError", (evento) => {
  const ultima = Number(sessionStorage.getItem("aid_recarga") ?? 0);
  if (Date.now() - ultima < 10_000) return;
  sessionStorage.setItem("aid_recarga", String(Date.now()));
  evento.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
