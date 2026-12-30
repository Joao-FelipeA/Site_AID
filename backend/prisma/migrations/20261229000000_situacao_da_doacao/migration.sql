-- Em que ponto esta cada doacao. As ja registradas comecam como "aguardando".
ALTER TABLE "doacao" ADD COLUMN "situacao" TEXT NOT NULL DEFAULT 'AGUARDANDO';
