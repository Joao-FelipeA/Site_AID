import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Layout } from "../components/Layout";

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-headline text-lg text-ice">{titulo}</h2>
      {children}
    </section>
  );
}

/** Texto provisorio: precisa da aprovacao da instituicao. */
export function Privacidade() {
  return (
    <Layout publica largura="max-w-3xl">
      <CabecalhoPagina titulo="Privacidade" descricao="Dados de quem participa do fórum como visitante." />
      <div className="cartao p-5 flex flex-col gap-5 text-gray-300 mb-10">
        <p role="note" className="text-sm text-gray-400">
          Texto provisório, ainda sujeito à confirmação da instituição responsável pelo Projeto AID.
        </p>

        <Secao titulo="O que guardamos">
          <p>Quando você entra com o Google, guardamos:</p>
          <ul className="list-disc pl-5">
            <li>o identificador da sua conta Google;</li>
            <li>o seu e-mail;</li>
            <li>o seu apelido (no começo, o primeiro nome da conta Google; você pode trocar).</li>
          </ul>
          <p>
            Também ficam registradas as datas de aceite das regras, de criação da conta e do último acesso, a situação de
            bloqueio e o que você publica no fórum. Não recebemos nem guardamos a sua senha do Google.
          </p>
        </Secao>

        <Secao titulo="Para que servem">
          <p>
            Para reconhecer você quando voltar, identificar as suas mensagens no fórum, moderar o que é publicado e evitar
            abusos. O endereço de rede (IP) é usado para limitar o número de tentativas.
          </p>
        </Secao>

        <Secao titulo="Quem vê">
          <ul className="list-disc pl-5">
            <li>o apelido e as mensagens são públicos e podem aparecer em buscadores como o Google;</li>
            <li>o e-mail só é visto pelos administradores (e por você, em "Minha conta");</li>
            <li>o identificador do Google não é mostrado no site.</li>
          </ul>
        </Secao>

        <Secao titulo="No seu navegador">
          <p>
            A sessão fica guardada no armazenamento do navegador e vale por até 8 horas. O botão de entrada é fornecido
            pelo Google, que trata os dados do login conforme a política de privacidade dele.
          </p>
        </Secao>

        <Secao titulo="Como apagar">
          <p>
            Em{" "}
            <Link to="/minha-conta" className="text-cyan underline">
              Minha conta
            </Link>
            , use "Apagar minha conta e minhas mensagens". A conta e o texto das mensagens são apagados; tópicos em que
            outras pessoas escreveram continuam, com o título, e a sua mensagem aparece como removida. Se não conseguir
            entrar, peça pela página{" "}
            <Link to="/fale-conosco" className="text-cyan underline">
              Fale conosco
            </Link>
            .
          </p>
        </Secao>

        <Secao titulo="Por quanto tempo">
          <p>
            O prazo de guarda ainda será confirmado pela instituição. Até lá, os dados ficam guardados até você apagar a
            conta ou a moderação excluí-la. A idade mínima para participar também será confirmada.
          </p>
        </Secao>
      </div>
    </Layout>
  );
}
