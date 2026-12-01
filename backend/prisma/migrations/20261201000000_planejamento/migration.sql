-- CreateTable
CREATE TABLE "plan_horario" (
    "id" SERIAL NOT NULL,
    "dia_semana" INTEGER NOT NULL,
    "inicio" TEXT,
    "fim" TEXT,
    "rotulo" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "plan_horario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_modulo" (
    "id" SERIAL NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "objetivos" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'planejamento',
    "cor" TEXT NOT NULL DEFAULT '#14bd95',
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "plan_modulo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_conteudo" (
    "id" SERIAL NOT NULL,
    "modulo_id" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "trabalhado" BOOLEAN NOT NULL DEFAULT false,
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "plan_conteudo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_semestre" (
    "id" SERIAL NOT NULL,
    "ano" INTEGER NOT NULL,
    "periodo" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "inicio" TEXT,
    "fim" TEXT,
    "observacoes" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "plan_semestre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_curso" (
    "id" SERIAL NOT NULL,
    "semestre_id" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "horario_ids" INTEGER[],
    "inicio" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "plan_curso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_item" (
    "id" SERIAL NOT NULL,
    "curso_id" INTEGER NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "titulo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'aula',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "modulo_id" INTEGER,
    "tema" TEXT NOT NULL DEFAULT '',
    "objetivos" TEXT NOT NULL DEFAULT '',
    "roteiro" TEXT NOT NULL DEFAULT '',
    "link" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "plan_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_aula" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "inicio" TEXT,
    "fim" TEXT,
    "modulo_id" INTEGER,
    "tema" TEXT NOT NULL DEFAULT '',
    "objetivos" TEXT NOT NULL DEFAULT '',
    "roteiro" TEXT NOT NULL DEFAULT '',
    "observacoes" TEXT NOT NULL DEFAULT '',
    "registro_execucao" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'planejada',
    "serie_id" TEXT,
    "curso_id" INTEGER,
    "item_id" INTEGER,
    "horario_id" INTEGER,
    "fixada" BOOLEAN NOT NULL DEFAULT false,
    "aula_presenca_uuid" TEXT,

    CONSTRAINT "plan_aula_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_atividade" (
    "id" SERIAL NOT NULL,
    "aula_id" INTEGER,
    "modulo_id" INTEGER,
    "nome" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "objetivo" TEXT NOT NULL DEFAULT '',
    "materiais" TEXT NOT NULL DEFAULT '',
    "passos" TEXT NOT NULL DEFAULT '',
    "duracao_min" INTEGER,
    "observacoes" TEXT NOT NULL DEFAULT '',
    "registro_execucao" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'a_planejar',
    "concluida_em" TIMESTAMP(3),

    CONSTRAINT "plan_atividade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_material" (
    "id" SERIAL NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "tipo" TEXT NOT NULL DEFAULT 'outro',
    "modulo_id" INTEGER,
    "aula_id" INTEGER,
    "tags" TEXT NOT NULL DEFAULT '',
    "arquivo_nome" TEXT,
    "arquivo_chave" TEXT,
    "tamanho" INTEGER,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_compromisso" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "inicio" TEXT,
    "fim" TEXT,
    "tipo" TEXT NOT NULL DEFAULT 'outro',
    "descricao" TEXT NOT NULL DEFAULT '',
    "concluido" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "plan_compromisso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_data_bloqueada" (
    "data" TEXT NOT NULL,
    "motivo" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "plan_data_bloqueada_pkey" PRIMARY KEY ("data")
);

-- CreateTable
CREATE TABLE "plan_registro" (
    "id" SERIAL NOT NULL,
    "entidade" TEXT NOT NULL,
    "aula_id" INTEGER,
    "mensagem" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_registro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_PlanAulaToPlanConteudo" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "plan_semestre_ano_periodo_key" ON "plan_semestre"("ano", "periodo");

-- CreateIndex
CREATE INDEX "plan_aula_data_idx" ON "plan_aula"("data");

-- CreateIndex
CREATE INDEX "plan_aula_curso_id_idx" ON "plan_aula"("curso_id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_material_arquivo_chave_key" ON "plan_material"("arquivo_chave");

-- CreateIndex
CREATE UNIQUE INDEX "_PlanAulaToPlanConteudo_AB_unique" ON "_PlanAulaToPlanConteudo"("A", "B");

-- CreateIndex
CREATE INDEX "_PlanAulaToPlanConteudo_B_index" ON "_PlanAulaToPlanConteudo"("B");

-- AddForeignKey
ALTER TABLE "plan_conteudo" ADD CONSTRAINT "plan_conteudo_modulo_id_fkey" FOREIGN KEY ("modulo_id") REFERENCES "plan_modulo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_curso" ADD CONSTRAINT "plan_curso_semestre_id_fkey" FOREIGN KEY ("semestre_id") REFERENCES "plan_semestre"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_item" ADD CONSTRAINT "plan_item_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "plan_curso"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_item" ADD CONSTRAINT "plan_item_modulo_id_fkey" FOREIGN KEY ("modulo_id") REFERENCES "plan_modulo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_aula" ADD CONSTRAINT "plan_aula_modulo_id_fkey" FOREIGN KEY ("modulo_id") REFERENCES "plan_modulo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_aula" ADD CONSTRAINT "plan_aula_curso_id_fkey" FOREIGN KEY ("curso_id") REFERENCES "plan_curso"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_aula" ADD CONSTRAINT "plan_aula_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "plan_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_aula" ADD CONSTRAINT "plan_aula_aula_presenca_uuid_fkey" FOREIGN KEY ("aula_presenca_uuid") REFERENCES "aula"("uuid") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_atividade" ADD CONSTRAINT "plan_atividade_aula_id_fkey" FOREIGN KEY ("aula_id") REFERENCES "plan_aula"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_atividade" ADD CONSTRAINT "plan_atividade_modulo_id_fkey" FOREIGN KEY ("modulo_id") REFERENCES "plan_modulo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_material" ADD CONSTRAINT "plan_material_modulo_id_fkey" FOREIGN KEY ("modulo_id") REFERENCES "plan_modulo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_material" ADD CONSTRAINT "plan_material_aula_id_fkey" FOREIGN KEY ("aula_id") REFERENCES "plan_aula"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PlanAulaToPlanConteudo" ADD CONSTRAINT "_PlanAulaToPlanConteudo_A_fkey" FOREIGN KEY ("A") REFERENCES "plan_aula"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PlanAulaToPlanConteudo" ADD CONSTRAINT "_PlanAulaToPlanConteudo_B_fkey" FOREIGN KEY ("B") REFERENCES "plan_conteudo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

