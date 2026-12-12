import { Link } from "react-router-dom";
import { Layout } from "../components/Layout";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";
import { Etapas } from "../components/Etapas";
import { Revelar } from "../components/Revelar";

// A ordem é o caminho de um computador doado, por isso os passos são numerados.
const ETAPAS = [
  { icone: "inventory_2", titulo: "Recebemos", texto: "Doações de eletrônicos usados" },
  { icone: "build", titulo: "Avaliamos", texto: "Triagem e teste dos componentes" },
  { icone: "desktop_windows", titulo: "Montamos", texto: "Computadores funcionais completos" },
  { icone: "volunteer_activism", titulo: "Doamos", texto: "Para quem mais precisa" },
];

const FORMAS = [
  { titulo: "Doe um equipamento", texto: "Computadores, monitores, teclados e outros eletrônicos.", rotulo: "Quero doar", para: "/doacao" },
  { titulo: "Entre nas aulas", texto: "Peça sua vaga. A equipe responde depois de analisar os pedidos.", rotulo: "Quero participar", para: "/quero-participar" },
  { titulo: "Fale com a equipe", texto: "Dúvidas, sugestões ou combinar a entrega de uma doação.", rotulo: "Ver contatos", para: "/fale-conosco" },
];

export function QuemSomos() {
  return (
    <Layout publica largura="max-w-5xl">
      <CabecalhoPagina
        titulo="Quem somos"
        descricao="O AID (Apoio à Inclusão Digital) é um projeto de extensão universitária do UNIPÊ, em João Pessoa."
      />

      <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[3fr_2fr]">
        <img
          src="/assets/galeria/coleta-1600.webp"
          srcSet="/assets/galeria/coleta-800.webp 800w, /assets/galeria/coleta-1600.webp 1600w"
          sizes="(min-width: 768px) 600px, 100vw"
          width={1600}
          height={900}
          alt="Muitos gabinetes e peças no gramado, ao lado de contêineres, com integrantes organizando"
          className="aspect-video h-auto w-full rounded-2xl border border-cyan/35 object-cover"
        />
        <div className="flex flex-col gap-4 leading-relaxed text-gray-300">
          <p className="text-lg">
            Equipamento parado em casa pode virar o primeiro computador de alguém. É esse o trabalho do projeto.
          </p>
          <p className="flex items-center gap-2 text-sm">
            <Icone nome="schedule" className="text-[20px] text-neon" />
            Atendimento de segunda a sexta, das 14h às 18h
          </p>
        </div>
      </div>

      <h2 id="titulo-caminho" className="mb-2 mt-8 font-sub text-xl text-ice">O caminho de um computador doado</h2>
      <Etapas etapas={ETAPAS} rotulo="titulo-caminho" />

      <h2 className="mb-2 mt-8 font-sub text-xl text-ice">Como você pode participar</h2>
      <Revelar className="mb-10">
      <ul className="cartao divide-y divide-cyan/15">
        {FORMAS.map((forma) => (
          <li key={forma.para} className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="min-w-0">
              <h3 className="font-headline text-lg font-semibold text-ice">{forma.titulo}</h3>
              <p className="text-sm text-gray-400">{forma.texto}</p>
            </div>
            <Link to={forma.para} className="btn-outline-cyan rounded-[10px] px-4 py-2 text-sm font-semibold text-ice">
              {forma.rotulo}
            </Link>
          </li>
        ))}
      </ul>
      </Revelar>
    </Layout>
  );
}
