-- CreateEnum
CREATE TYPE "StatusInscricao" AS ENUM ('PENDENTE', 'APROVADA', 'RECUSADA');

-- AlterTable
ALTER TABLE "doacao" ADD COLUMN     "telefone" TEXT,
ADD COLUMN     "email" TEXT;

-- CreateTable
CREATE TABLE "inscricao" (
    "uuid" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "rgm" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "curso" TEXT NOT NULL,
    "periodo" TEXT NOT NULL,
    "dia_pedido_1" "DiaSemana" NOT NULL,
    "dia_pedido_2" "DiaSemana" NOT NULL,
    "interesse_robotica" BOOLEAN NOT NULL DEFAULT false,
    "horario_robotica_pedido" "HorarioRobotica",
    "status" "StatusInscricao" NOT NULL DEFAULT 'PENDENTE',
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dta_decisao" TIMESTAMP(3),
    "usuario_uuid" TEXT,

    CONSTRAINT "inscricao_pkey" PRIMARY KEY ("uuid")
);

-- CreateTable
CREATE TABLE "configuracao_inscricao" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "aberta" BOOLEAN NOT NULL DEFAULT false,
    "dta_atualizacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "configuracao_inscricao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inscricao_status_dta_criacao_idx" ON "inscricao"("status", "dta_criacao");

-- Indice unico parcial (o Prisma nao expressa): uma inscricao PENDENTE por RGM.
CREATE UNIQUE INDEX "inscricao_rgm_pendente_uidx" ON "inscricao"("rgm") WHERE "status" = 'PENDENTE';

-- Linha unica de configuracao: inscricoes comecam fechadas.
INSERT INTO "configuracao_inscricao" ("id", "aberta") VALUES (1, false);
