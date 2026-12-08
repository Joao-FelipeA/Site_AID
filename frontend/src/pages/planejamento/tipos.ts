export interface Horario { id: number; diaSemana: number; inicio: string | null; fim: string | null; rotulo: string }
export interface Modulo { id: number; nome: string; descricao: string; objetivos: string; status: string; cor: string; ordem: number }
export interface Conteudo { id: number; moduloId: number; titulo: string; trabalhado: boolean; ordem: number }
export interface Semestre { id: number; ano: number; periodo: number; nome: string; inicio: string | null; fim: string | null; observacoes: string }
export interface Curso { id: number; semestreId: number; nome: string; horarioIds: number[]; inicio: string | null }
export interface Item {
  id: number; cursoId: number; titulo: string; tipo: string; ativo: boolean; moduloId: number | null;
  tema: string; objetivos: string; roteiro: string; link: string;
}
export interface Aula {
  id: number; titulo: string; data: string; inicio: string | null; fim: string | null; moduloId: number | null;
  tema: string; objetivos: string; roteiro: string; observacoes: string; registroExecucao: string; status: string;
  serieId: string | null; cursoId: number | null; itemId: number | null; fixada: boolean; conteudoIds: number[];
  aulaPresencaUuid: string | null;
  aulaPresenca: { finalizada: boolean; qtdAluno: number; qtdPresenca: number } | null;
}
export interface Atividade {
  id: number; aulaId: number | null; moduloId: number | null; nome: string; descricao: string; objetivo: string;
  materiais: string; passos: string; duracaoMin: number | null; observacoes: string; registroExecucao: string;
  status: string; concluidaEm: string | null;
}
export interface Material {
  id: number; nome: string; descricao: string; tipo: string; moduloId: number | null; aulaId: number | null;
  tags: string; arquivoNome: string | null; arquivoChave: string | null; tamanho: number | null; criadoEm: string; visivelAluno: boolean;
}
export interface Compromisso {
  id: number; titulo: string; data: string; inicio: string | null; fim: string | null; tipo: string;
  descricao: string; concluido: boolean;
}
export interface Registro { id: number; entidade: string; aulaId: number | null; mensagem: string; criadoEm: string }

export interface Estado {
  horarios: Horario[];
  modulos: Modulo[];
  conteudos: Conteudo[];
  semestres: Semestre[];
  cursos: Curso[];
  itens: Item[];
  aulas: Aula[];
  atividades: Atividade[];
  materiais: Material[];
  compromissos: Compromisso[];
  datasSemAula: { data: string; motivo: string }[];
  registros: Registro[];
  arquivos: { limiteMb: number; permanente: boolean };
}
