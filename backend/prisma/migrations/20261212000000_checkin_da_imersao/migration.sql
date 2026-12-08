-- Aditiva: check-in da imersao na selecao de turma.
ALTER TABLE "turma_selecao" ADD COLUMN "checkin_aberto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "turma_selecao" ADD COLUMN "link_grupo" TEXT;
ALTER TABLE "turma_candidato" ADD COLUMN "checkin_em" TIMESTAMP(3);
