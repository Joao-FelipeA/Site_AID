export type DiaSemana = "SEGUNDA" | "TERCA" | "QUARTA" | "QUINTA" | "SEXTA";

export type OrigemDiaAula = "PRIMEIRA_OPCAO" | "SEGUNDA_OPCAO" | "REALOCADO";

export type HorarioRobotica = "H13" | "H14" | "H15" | "H16";

export type OrigemHorarioRobotica = "PEDIDO" | "REALOCADO";

/** Manchete de site externo (so titulo, fonte, data e link). */
export interface NoticiaExterna {
  id: number;
  fonte: string;
  titulo: string;
  link: string;
  publicadaEm: string;
  /** Imagem publicada pelo site de origem (pode nao haver). */
  imagem?: string | null;
}
export interface NoticiaExternaAdmin extends NoticiaExterna {
  oculta: boolean;
}

export type NivelFaltas = "ok" | "atencao" | "limite" | "excedido";

export interface ResumoFaltas {
  aulas: number;
  robotica: number;
  limite: number;
  nivel: NivelFaltas;
  nivelRobotica: NivelFaltas;
}

/** Conta de visitante do forum (login com Google). */
export interface Visitante {
  uuid: string;
  nome: string;
}

/** `GET /visitante/me`: o e-mail so aparece para a propria pessoa. */
export interface ContaVisitante extends Visitante {
  email: string;
  temFotoGoogle: boolean;
  fotoPublica: boolean;
}

export interface Usuario {
  uuid: string;
  nome: string;
  rgm: string;
  senhaAlterada: boolean;
  resetSenhaSolicitado: boolean;
  resetSenhaSolicitadoEm: string | null;
  diaPedido1: DiaSemana | null;
  diaPedido2: DiaSemana | null;
  diaAula: DiaSemana | null;
  origemDiaAula: OrigemDiaAula | null;
  frequencia: number;
  interesseRobotica: boolean;
  horarioRoboticaPedido: HorarioRobotica | null;
  horarioRobotica: HorarioRobotica | null;
  origemHorarioRobotica: OrigemHorarioRobotica | null;
  frequenciaRobotica: number;
  eAdmin: boolean;
  arquivado: boolean;
  telefone: string | null;
  email: string | null;
  curso: string | null;
  periodo: string | null;
  /** Se o usuario tem foto de perfil (a foto em si vem de /usuarios/me/foto). */
  temFoto: boolean;
  /** A pessoa escolheu mostrar a foto no forum e para o publico. */
  fotoPublica?: boolean;
  /** Nome no forum escolhido pelo aluno; null usa "Maria S.". */
  nomeExibicao?: string | null;
  dtaCriacao: string;
  dtaAtualizacao: string;
  /** Vem de /usuarios/me e da lista do admin. */
  faltas?: ResumoFaltas;
}

export interface Aula {
  uuid: string;
  dataAula: string;
  diaAula: DiaSemana;
  chamadaAberta: boolean;
  qtdAluno: number;
  qtdPresenca: number;
  finalizada: boolean;
  dtaCriacao: string;
  dtaAtualizacao: string;
}

export interface AulaRobotica {
  uuid: string;
  dataAula: string;
  horario: HorarioRobotica;
  chamadaAberta: boolean;
  qtdAluno: number;
  qtdPresenca: number;
  finalizada: boolean;
  dtaCriacao: string;
  dtaAtualizacao: string;
}

export interface Presenca {
  uuid: string;
  aulaUuid: string;
  usuarioUuid: string;
  marcadoEm: string;
  usuario: Usuario;
}

export interface AulaComPresencas extends Aula {
  presencas: Presenca[];
}

export interface PresencaRobotica {
  uuid: string;
  aulaRoboticaUuid: string;
  usuarioUuid: string;
  marcadoEm: string;
  usuario: Usuario;
}

export interface AulaRoboticaComPresencas extends AulaRobotica {
  presencas: PresencaRobotica[];
}

export interface MaterialDoado {
  uuid: string;
  doacaoUuid: string;
  materialDoado: string;
  dtaCriacao: string;
}

export interface Doacao {
  uuid: string;
  nome: string;
  /** Legado: doacoes antigas so tem este campo. */
  contato: string;
  telefone: string | null;
  email: string | null;
  situacao: SituacaoDaDoacao;
  dtaCriacao: string;
  materiais: MaterialDoado[];
  fotos: { uuid: string }[];
}

export type SituacaoDaDoacao = "AGUARDANDO" | "RECEBIDA" | "CONSERTO" | "ENTREGUE";

export interface ParAntesDepois {
  id: number;
  legenda: string;
}

// ---------- Selecao de turma ----------

export type ContaDoCandidato = "ativa" | "arquivada" | "admin" | "ambigua" | null;

export interface CandidatoTurma {
  uuid: string;
  ordem: number;
  nome: string;
  rgm: string;
  telefone: string | null;
  email: string | null;
  curso: string | null;
  periodo: string | null;
  presente: boolean;
  soNaReuniao: boolean;
  /** Quando confirmou presenca pelo QR da imersao. */
  checkinEm: string | null;
  diaPedido1: DiaSemana | null;
  diaPedido2: DiaSemana | null;
  diaAula: DiaSemana | null;
  robotica: boolean;
  horarioRobotica: HorarioRobotica | null;
  conta: ContaDoCandidato;
  /** Horario de robotica atual da conta ativa. */
  contaRobotica: HorarioRobotica | null;
}

export interface Vagas {
  usadas: number;
  limite: number;
}

export interface RespostaTurma {
  selecao: {
    id: number | string;
    criadaEm: string;
    reuniaoEnviada: boolean;
    checkinAberto: boolean;
    linkGrupo: string | null;
  } | null;
  candidatos: CandidatoTurma[];
  vagas: { dias: Record<Exclude<DiaSemana, "SEXTA">, Vagas>; robotica: Vagas };
}

export interface ProblemaPlanilha {
  linha: number;
  motivo: string;
}

export interface ResultadoDistribuicao {
  alocados: number;
  aDecidir: { uuid: string; nome: string; motivo: string }[];
  semOpcoes: { uuid: string; nome: string }[];
}

export interface PendenciaTurma {
  uuid: string;
  nome: string;
  falta: string[];
}

export interface PessoaDaTurma {
  nome: string;
  rgm: string;
  telefone: string | null;
  email: string | null;
  tipo: "criada" | "reativada" | "atualizada";
  diaAula: DiaSemana | null;
  horarioRobotica: HorarioRobotica | null;
  senhaTemporaria?: string;
}

export interface ResultadoTurma {
  pessoas: PessoaDaTurma[];
  ignoradas: { rgm: string; motivo: string }[];
}

export interface ResultadoAlocacaoAluno {
  diaPedido1: DiaSemana;
  diaPedido2: DiaSemana;
  diaAula: DiaSemana | null;
  origem: OrigemDiaAula | null;
}

export interface ResultadoAlocacaoRobotica {
  horarioPedido: HorarioRobotica;
  horario: HorarioRobotica | null;
  origem: OrigemHorarioRobotica | null;
}

export interface RelatorioImportacaoUsuario {
  nome: string;
  rgm: string;
  diaPedido1: DiaSemana;
  diaPedido2: DiaSemana;
  diaAula: DiaSemana | null;
  origem: OrigemDiaAula | null;
  interesseRobotica: boolean;
  horarioRobotica: HorarioRobotica | null;
  origemRobotica: OrigemHorarioRobotica | null;
}

export interface LinhaImportacaoInvalida {
  linha: number;
  motivo: string;
}

export interface NoticiaResumo {
  id: number;
  titulo: string;
  resumo: string;
  publicadaEm: string;
  temImagem: boolean;
  imagemDescricao: string;
  /** Comeco do texto, mostrado ao passar o mouse. */
  trecho?: string;
}

export interface NoticiaCompleta extends NoticiaResumo {
  texto: string;
}

/** Como a administração recebe: inclui rascunhos e a chave da imagem. */
export interface NoticiaAdmin {
  id: number;
  titulo: string;
  resumo: string;
  texto: string;
  publicada: boolean;
  publicadaEm: string | null;
  imagemChave: string | null;
  imagemDescricao: string;
  criadaEm: string;
  atualizadaEm: string;
}

export interface PessoaPrevia {
  nome: string;
  rgm: string;
}

export interface PessoaArquivar extends PessoaPrevia {
  uuid: string;
}

export interface PreviaImportacao {
  criar: PessoaPrevia[];
  atualizar: PessoaPrevia[];
  reativar: PessoaPrevia[];
  arquivar: PessoaArquivar[];
  invalidas: LinhaImportacaoInvalida[];
  semRobotica?: (PessoaPrevia & { horario: HorarioRobotica })[];
}

export interface CredencialImportacao {
  nome: string;
  rgm: string;
  senhaTemporaria: string;
}

export interface ResultadoImportacao {
  criados: number;
  atualizados: number;
  reativados: number;
  arquivados: number;
  credenciais: CredencialImportacao[];
  linhasInvalidas: LinhaImportacaoInvalida[];
  relatorio: RelatorioImportacaoUsuario[];
}

/** Resposta de GET .../chamada/codigo (tela de projecao). */
export interface CodigoChamada {
  url: string;
  expiraEm: string;
  janelaSegundos: number;
  agora: string;
  presentes: number;
  aberta: boolean;
}

export type StatusInscricao = "PENDENTE" | "APROVADA" | "RECUSADA";

export interface Inscricao {
  uuid: string;
  nome: string;
  rgm: string;
  telefone: string;
  email: string;
  curso: string;
  periodo: string;
  diaPedido1: DiaSemana;
  diaPedido2: DiaSemana;
  interesseRobotica: boolean;
  horarioRoboticaPedido: HorarioRobotica | null;
  status: StatusInscricao;
  dtaCriacao: string;
  dtaDecisao: string | null;
  contaExistente: "ativa" | "arquivada" | null;
}

export interface InscricaoAprovada {
  uuid: string;
  nome: string;
  rgm: string;
  telefone: string;
  tipo: "criada" | "reativada";
  diaAula: DiaSemana | null;
  horarioRobotica: HorarioRobotica | null;
  avisoRobotica?: string;
  senhaTemporaria?: string;
}

export interface InscricaoIgnorada {
  uuid: string;
  motivo: "conta ativa" | "sem vaga" | "nao encontrada" | "ja decidida";
}

export interface ResultadoAprovacao {
  aprovadas: InscricaoAprovada[];
  ignoradas: InscricaoIgnorada[];
}

export interface ForumAutor {
  nome: string;
  admin: boolean;
  tipo: "ALUNO" | "ADMIN" | "VISITANTE";
}

/** `GET /forum/admin/visitantes` (so administradores veem o e-mail). */
export interface ForumVisitante {
  uuid: string;
  nome: string;
  email: string;
  dtaCriacao: string;
  bloqueado: boolean;
  mensagens: number;
}

export type CategoriaForum = "HARDWARE" | "PROGRAMAS" | "ROBOTICA" | "AVISOS" | "GERAL";

export interface ForumTopicoResumo {
  categoria: CategoriaForum;
  fixado: boolean;
  uuid: string;
  titulo: string;
  status: "ABERTO" | "FECHADO";
  autor: ForumAutor;
  autorUuid: string | null;
  respostas: number;
  dtaCriacao: string;
  dtaUltimaAtividade: string;
}

export interface ForumListaTopicos {
  itens: ForumTopicoResumo[];
  pagina: number;
  totalPaginas: number;
}

export interface ForumMensagem {
  uuid: string;
  autor: ForumAutor;
  autorUuid: string | null;
  texto: string;
  estado: "VISIVEL" | "OCULTA" | "REMOVIDA";
  editada: boolean;
  /** So com sessao: anonimo nao recebe. */
  minha?: boolean;
  dtaCriacao: string;
  /** So para administradores, em mensagens ocultadas. */
  textoOriginal?: string;
}

export interface ForumTopicoDetalhe {
  topico: {
    uuid: string;
    titulo: string;
    status: "ABERTO" | "FECHADO";
    categoria: CategoriaForum;
    fixado: boolean;
    dtaCriacao: string;
  };
  mensagens: ForumMensagem[];
  pagina: number;
  totalPaginas: number;
}

export interface ForumDenuncia {
  mensagemUuid: string;
  topicoUuid: string;
  topicoTitulo: string;
  autor: ForumAutor;
  texto: string;
  estado: "VISIVEL" | "OCULTA" | "REMOVIDA";
  denuncias: number;
  primeiraEm: string;
}

export interface ForumBloqueio {
  rgm: string;
  dtaCriacao: string;
}

export interface NumerosDoProjeto {
  computadores: number | null;
  pessoas: number | null;
  alunos: number | null;
}
