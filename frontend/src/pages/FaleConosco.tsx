import { Layout } from "../components/Layout";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";

export function FaleConosco() {
  return (
    <Layout publica largura="max-w-3xl">
      <CabecalhoPagina
        titulo="Fale conosco"
        descricao="Fale com a equipe do Projeto AID para tirar dúvidas, dar sugestões ou agendar a entrega de uma doação."
      />
      <ul className="cartao divide-y divide-cyan/15 mb-10">
        <Contato icone="mail" rotulo="E-mail">
          <a href="mailto:aid.unipejp@gmail.com" className="text-cyan hover:underline break-all">aid.unipejp@gmail.com</a>
        </Contato>
        <Contato icone="call" rotulo="Telefone">
          <a href="tel:+5583986559853" className="text-cyan hover:underline">(83) 98655-9853</a>
        </Contato>
        <Contato icone="location_on" rotulo="Endereço">UNIPÊ, João Pessoa - PB</Contato>
        <Contato icone="schedule" rotulo="Horário de atendimento">Segunda a Sexta, 14h às 18h</Contato>
      </ul>
    </Layout>
  );
}

function Contato({ icone, rotulo, children }: { icone: string; rotulo: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4 p-5">
      <span className="grid place-items-center w-12 h-12 shrink-0 rounded-xl border border-cyan/20 bg-cyan/10 text-cyan">
        <Icone nome={icone} className="text-[24px]" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-gray-500">{rotulo}</span>
        <span className="block text-lg text-ice">{children}</span>
      </span>
    </li>
  );
}
