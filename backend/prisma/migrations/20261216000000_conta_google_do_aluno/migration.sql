-- Conta Google que o aluno vinculou para poder redefinir a propria senha.
CREATE TABLE "conta_google" (
    "usuario_id" TEXT NOT NULL,
    "google_sub" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "dta_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conta_google_pkey" PRIMARY KEY ("usuario_id")
);
CREATE UNIQUE INDEX "conta_google_google_sub_key" ON "conta_google"("google_sub");
ALTER TABLE "conta_google" ADD CONSTRAINT "conta_google_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("uuid") ON DELETE CASCADE ON UPDATE CASCADE;
