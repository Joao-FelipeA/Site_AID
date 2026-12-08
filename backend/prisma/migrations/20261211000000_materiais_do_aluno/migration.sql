-- Aditiva: o que ja existe continua escondido dos alunos.
ALTER TABLE "plan_material" ADD COLUMN "visivel_aluno" BOOLEAN NOT NULL DEFAULT false;
