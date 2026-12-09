-- Foto do Google do visitante: guardado o endereco; so aparece se a pessoa marcar.
ALTER TABLE "visitante" ADD COLUMN "foto_google" TEXT;
ALTER TABLE "visitante" ADD COLUMN "foto_publica" BOOLEAN NOT NULL DEFAULT false;
