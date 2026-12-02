import { Layout } from "../components/Layout";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";

// A ordem é o caminho de um computador doado, por isso os passos são numerados.
const ETAPAS = [
  { icone: "inventory_2", titulo: "Recebemos", texto: "Doações de eletrônicos usados" },
  { icone: "build", titulo: "Avaliamos", texto: "Triagem e teste dos componentes" },
  { icone: "desktop_windows", titulo: "Montamos", texto: "Computadores funcionais completos" },
  { icone: "volunteer_activism", titulo: "Doamos", texto: "Para quem mais precisa" },
];

export function QuemSomos() {
  return (
    <Layout publica largura="max-w-4xl">
      <CabecalhoPagina titulo="Quem nós somos" />

      <section className="relative overflow-hidden rounded-2xl border border-cyan/35 p-7 md:p-9 bg-[radial-gradient(520px_240px_at_100%_0%,rgba(12,94,206,0.38),transparent_70%),linear-gradient(135deg,rgba(18,77,62,0.95),rgba(1,39,30,0.96))]">
        <h2 className="font-headline text-3xl md:text-4xl font-semibold max-w-[20ch]">Tecnologia para quem mais precisa</h2>
        <p className="mt-4 max-w-[62ch] leading-relaxed text-gray-300">
          O <strong className="text-ice">Projeto AID</strong> é uma iniciativa de extensão que recebe doações de
          eletrônicos, monta computadores funcionais e os doa gratuitamente para pessoas e famílias sem acesso ao
          mundo digital.
        </p>
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-300">
          <span className="flex items-center gap-2"><Icone nome="schedule" className="text-[18px] text-cyan" />Segunda a sexta</span>
          <span className="flex items-center gap-2"><Icone nome="school" className="text-[18px] text-cyan" />Extensão universitária</span>
        </p>
      </section>

      <h2 className="mt-4 font-sub text-xl text-ice">Como funciona</h2>
      <ol className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 mb-10">
        {ETAPAS.map((etapa, i) => (
          <li key={etapa.titulo} className="cartao p-4 flex flex-col gap-2">
            <span className="flex items-center justify-between">
              <Icone nome={etapa.icone} className="text-[28px] text-cyan" />
              <span className="font-headline text-2xl font-bold text-gray-600">{i + 1}</span>
            </span>
            <span className="font-headline font-semibold text-ice">{etapa.titulo}</span>
            <span className="text-sm text-gray-400">{etapa.texto}</span>
          </li>
        ))}
      </ol>
    </Layout>
  );
}
