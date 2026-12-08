-- CreateTable
CREATE TABLE "turma_selecao" (
    "id" TEXT NOT NULL,
    "unica" BOOLEAN NOT NULL DEFAULT true,
    "reuniao_enviada" BOOLEAN NOT NULL DEFAULT false,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "turma_selecao_pkey" PRIMARY KEY ("id"),
    -- Com o indice unico abaixo, so cabe uma selecao aberta.
    CONSTRAINT "turma_selecao_unica_check" CHECK ("unica")
);

-- CreateTable
CREATE TABLE "turma_candidato" (
    "uuid" TEXT NOT NULL,
    "selecao_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "rgm" TEXT NOT NULL,
    "telefone" TEXT,
    "email" TEXT,
    "curso" TEXT,
    "periodo" TEXT,
    "presente" BOOLEAN NOT NULL DEFAULT false,
    "so_na_reuniao" BOOLEAN NOT NULL DEFAULT false,
    "dia_pedido_1" "DiaSemana",
    "dia_pedido_2" "DiaSemana",
    "robotica" BOOLEAN NOT NULL DEFAULT false,
    "dia_aula" "DiaSemana",
    "horario_robotica" "HorarioRobotica",

    CONSTRAINT "turma_candidato_pkey" PRIMARY KEY ("uuid")
);

-- CreateIndex
CREATE UNIQUE INDEX "turma_selecao_unica_key" ON "turma_selecao"("unica");

-- CreateIndex
CREATE UNIQUE INDEX "turma_candidato_selecao_id_rgm_key" ON "turma_candidato"("selecao_id", "rgm");

-- AddForeignKey
ALTER TABLE "turma_candidato" ADD CONSTRAINT "turma_candidato_selecao_id_fkey" FOREIGN KEY ("selecao_id") REFERENCES "turma_selecao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
