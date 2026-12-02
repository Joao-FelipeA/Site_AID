# Inscrições "Quero participar" e doadores Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Página pública de inscrição, lista de espera e aprovação em lote pelo admin (com mensagem pronta para o WhatsApp), e formulário de doadores com telefone e e-mail.

**Architecture:** Tabela nova `inscricao` separada de `usuario`; módulo `modules/inscricoes` (público + admin); aprovação cria ou reativa contas reaproveitando a senha temporária, a alocação de dias e de robótica e o arquivamento já existentes em `usuarios.service.ts`; frontend com página pública, aba "Inscrições" no admin e botões de WhatsApp.

**Tech Stack:** Express 4 + TypeScript + Prisma + Zod; React 18 + Vite + Tailwind; testes `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-02-inscricoes-e-doadores-design.md` (e o aprovado `2026-12-01-dados-e-inscricoes-design.md`).

## Global Constraints
- Migrações **só aditivas**; nome da próxima: `20261207000000_inscricoes_e_doadores`.
- Status da inscrição: `PENDENTE` | `APROVADA` | `RECUSADA`. Uma `PENDENTE` por RGM (índice único parcial no SQL da migração). Lista de admin ordenada por `dta_criacao` crescente.
- `POST /inscricoes` válido e aberto responde **sempre** `201 { "recebida": true }` (inclusive duplicata pendente, conta ativa ou arquivada do mesmo RGM, e isca preenchida): nada é criado nesses casos e nada é revelado. Fechado → `409 "As inscricoes estao fechadas."`; teto de **500 pendentes** → `503 "Inscricoes temporariamente indisponiveis."`; limite de **30 envios por hora por IP** (`lib/limitador.ts`, chave = `req.ip`).
- Campo de isca do formulário: `site` (deve vir vazio); preenchido → finge sucesso sem gravar.
- Validação: `nome` até 120, `rgm` até 40 (aparado, zeros à esquerda mantidos), telefone/e-mail/curso/período com os mesmos validadores de contato do projeto (`camposContato` em `usuarios.schema.ts`; telefone **obrigatório** aqui), `diaPedido1 !== diaPedido2` (dias úteis regulares como no cadastro de alunos), robótica exige horário.
- Aprovação: até **200** uuids por chamada; processa por ordem de chegada numa transação (hash da senha antes dela, `timeout: 30_000`); conta **ativa** → ignorada (`"conta ativa"`, continua `PENDENTE`); conta **arquivada** → reativada sem trocar a senha (`tipo: "reativada"`); sem conta → cria com `gerarSenhaTemporaria()` e `senhaAlterada = false` (`tipo: "criada"`); sem vaga em nenhum dia → continua `PENDENTE` (`"sem vaga"`); sem vaga de robótica → aprova sem robótica e avisa. Resposta com `Cache-Control: no-store`; a senha existe só nela.
- Decididas (`APROVADA`/`RECUSADA`) há mais de **90 dias** são apagadas ao iniciar o servidor, a cada 24 h, ao listar e ao aprovar (pendentes não são apagadas).
- Telefone, e-mail, curso e período de inscrições e doações **só** em rotas de admin.
- Doação: `POST /doacoes` aceita `{ nome, telefone, email?, materiais }` (telefone obrigatório); a forma antiga com `contato` continua aceita; `contato` é preenchido com o telefone nas novas doações.
- Frontend: textos em português, sem emoji; WhatsApp = `https://wa.me/55<dígitos do telefone>?text=<mensagem>` (acrescentar `55` se o número tem 10 ou 11 dígitos) e botão "Copiar mensagem"; a senha nunca vai para `localStorage`.
- Testes: `cd backend && npm test` (ambiente de teste e Postgres `*_test`) e `npm run typecheck`; frontend `cd frontend && npm run build`. Nunca `git add` a pasta `.superpowers`; restaurar `tsconfig*.tsbuildinfo` se o build alterar.

## Review Focus
- RGM de conta existente, duplicata pendente e isca: resposta idêntica à de sucesso, sem diferença de corpo, status ou tempo evidente.
- Aprovação em lote que falha no meio (ex.: RGM duplicado numa corrida): nada fica pela metade.
- Duas aprovações simultâneas da mesma inscrição: uma conta só.
- Aprovar RGM de aluno ativo nunca altera a conta; aprovar arquivada não troca a senha.
- Capacidade: lote maior que as vagas → quem não couber continua pendente, sem estourar `CAPACIDADE_MAXIMA_POR_DIA`.
- Telefone com formatação ("(83) 9 8655-9853") vira link do WhatsApp correto; telefone sem dígitos suficientes não gera link quebrado.

---

### Task 1: Banco e formulário de doadores

**Files:**
- Create: `backend/prisma/migrations/20261207000000_inscricoes_e_doadores/migration.sql`
- Modify: `backend/prisma/schema.prisma` (models `Inscricao`, `ConfiguracaoInscricao`, enum `StatusInscricao`; `Doacao.telefone`, `Doacao.email`), `backend/src/modules/doacoes/doacoes.{schema,service,controller}.ts`, `backend/README.md`
- Test: `backend/tests/doacoes.test.ts`

**Interfaces:**
- Produces (banco): tabelas `inscricao` e `configuracao_inscricao` (uma linha `id = 1`, criada pela própria migração com `aberta = false`); colunas `doacao.telefone` e `doacao.email` (texto, nulos); índice único parcial `inscricao_rgm_pendente_uidx ON inscricao (rgm) WHERE status = 'PENDENTE'`.
- Produces (API): `POST /doacoes` com `{ nome, telefone, email?, materiais? }`.

- [ ] **Step 1: Escrever os testes** (`usarServidor`, `criarConta`): doação nova com telefone grava `telefone`, `email` e `contato === telefone`; sem telefone nem `contato` → 400; e-mail inválido → 400; a forma antiga `{ nome, contato }` ainda cria; doações antigas (sem telefone) ainda listam para admin; aluno comum 403 e sem sessão 401 em `GET /doacoes`; a resposta pública de `POST /doacoes` não devolve telefone nem e-mail de ninguém.
- [ ] **Step 2: Rodar** `npm test`; novos falham.
- [ ] **Step 3: Implementar** a migração (SQL aditivo; `INSERT` da linha única da configuração; índice parcial), os models, `prisma generate`, o schema Zod (telefone obrigatório quando não vem `contato`) e a lógica do serviço.
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; passam. Documentar no `backend/README.md`.
- [ ] **Step 5: Commit** `feat: tabelas de inscricao e telefone/e-mail nas doacoes`

---

### Task 2: Inscrições públicas e administração básica

**Files:**
- Create: `backend/src/modules/inscricoes/inscricoes.{routes,controller,service,schema}.ts`
- Modify: `backend/src/app.ts` (montar `/inscricoes` e `/admin-inscricoes`)
- Test: `backend/tests/inscricoes.test.ts`

**Interfaces:**
- Consumes: `criarLimitador` (`lib/limitador.ts`), validadores de contato de `usuarios.schema.ts` (exportar `camposContato` se preciso), `autenticar`/`exigirAdmin`.
- Produces (rotas):
  - Públicas: `GET /inscricoes/status` → `{ aberta: boolean }`; `POST /inscricoes` (regras nas Global Constraints).
  - Admin (`/admin-inscricoes`): `GET /?status=PENDENTE|APROVADA|RECUSADA` → `Array<{ uuid, nome, rgm, telefone, email, curso, periodo, diaPedido1, diaPedido2, interesseRobotica, horarioRoboticaPedido, status, dtaCriacao, dtaDecisao, contaExistente: "ativa" | "arquivada" | null }>`; `GET /config` e `PUT /config` com `{ aberta: boolean }`; `POST /recusar` `{ uuids: string[] }` (só pendentes; grava `RECUSADA` e `dta_decisao`); `DELETE /:uuid`.
- Produces (serviço): `limparDecididasAntigas(agora?: Date): Promise<number>` (apaga decididas com mais de 90 dias), chamada ao listar.

- [ ] **Step 1: Escrever os testes:** status aberto/fechado; `POST` fechado → 409; aberto → 201 e linha `PENDENTE` criada com RGM aparado e zeros preservados; duplicata pendente → 201 e continua 1 linha; RGM de conta ativa e de arquivada → 201 sem linha nova e com **corpo e status iguais** ao sucesso normal; isca preenchida → 201 sem linha; 31º envio na hora do mesmo IP → 429; teto de 500 pendentes → 503 (reduzir o teto por injeção/constante exportada para o teste); validações (e-mail, telefone ausente, dias iguais, robótica sem horário, nome/rgm longos) → 400 sem gravar; admin: lista ordenada por chegada com `contaExistente` correto (ativa, arquivada, nula); aluno 403 e sem sessão 401 em todas as rotas admin; `PUT /config` abre e fecha; recusar muda status e `dta_decisao`; excluir remove; limpeza apaga decididas > 90 dias e mantém as recentes e as pendentes; aluno comum nunca vê dados de inscrição (nenhuma rota pública os devolve).
- [ ] **Step 2: Rodar** `npm test`; novos falham.
- [ ] **Step 3: Implementar** módulo e montagem em `app.ts`. `contaExistente` calculado em uma consulta por lote (sem N+1).
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; passam.
- [ ] **Step 5: Commit** `feat: inscricoes publicas e administracao da lista de espera`

---

### Task 3: Aprovação em lote

**Files:**
- Modify: `backend/src/modules/inscricoes/inscricoes.{routes,controller,service,schema}.ts`, `backend/src/modules/usuarios/usuarios.service.ts` (extrair e exportar os helpers de criação/reativação/alocação que a aprovação reutiliza, sem mudar o comportamento atual)
- Test: `backend/tests/inscricoes.test.ts` (acrescentar), regressões de `tests/dados.test.ts`, `importacao.test.ts`, `arquivamento.test.ts`

**Interfaces:**
- Consumes: `gerarSenhaTemporaria` (`lib/senha.ts`), `hashSenha`, `alocarDias`, `alocarHorariosRobotica`, `obterOcupacaoAtual`, `obterOcupacaoRoboticaAtual`, `reativarUsuario` e dados de alocação (`dadosDoResultadoAlocacao`, `dadosDoResultadoRobotica`) de `usuarios.service.ts`.
- Produces: `POST /admin-inscricoes/aprovar` `{ uuids: string[] (1..200) }` → `200 { aprovadas: Array<{ uuid, nome, rgm, telefone, tipo: "criada" | "reativada", diaAula: DiaSemana | null, horarioRobotica: HorarioRobotica | null, avisoRobotica?: string, senhaTemporaria?: string }>, ignoradas: Array<{ uuid: string, motivo: "conta ativa" | "sem vaga" | "nao encontrada" | "ja decidida" }> }` com `Cache-Control: no-store`.

- [ ] **Step 1: Escrever os testes:** cria conta (login com a senha devolvida funciona, `senhaAlterada false`, dados da inscrição copiados, `usuarioUuid` na inscrição, `APROVADA`, `dta_decisao`); distribui dia/robótica pela ocupação atual (preencher um dia até a capacidade → vai para a 2ª opção ou é realocado); lote maior que as vagas → o excedente fica `PENDENTE` com `"sem vaga"` e a capacidade nunca é ultrapassada; conta ativa → ignorada e a conta não muda; conta arquivada → reativada, senha anterior continua valendo, sem `senhaTemporaria`; robótica sem vaga → aprovada sem robótica com `avisoRobotica`; uuid inexistente ou já decidido → ignorada; mais de 200 → 400; ordem de chegada respeitada; transação: forçar falha no meio (ex.: RGM que colide numa corrida simulada) e provar que nada ficou pela metade; duas aprovações simultâneas da mesma inscrição → uma conta só; só admin; `Cache-Control: no-store`; a senha não aparece em nenhuma outra resposta (a lista seguinte não a traz).
- [ ] **Step 2: Rodar** `npm test`; novos falham.
- [ ] **Step 3: Implementar** a aprovação e as extrações em `usuarios.service.ts`; as 222+ suítes existentes continuam verdes sem alterar mensagens nem comportamento.
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; passam.
- [ ] **Step 5: Commit** `feat: aprovacao em lote das inscricoes com senha temporaria`

---

### Task 4: Telas (formulário público, aba Inscrições com WhatsApp, doadores) e documentação

**Files:**
- Create: `frontend/src/pages/QueroParticipar.tsx`, `frontend/src/pages/admin/InscricoesTab.tsx`, `frontend/src/lib/whatsapp.ts`
- Modify: `frontend/src/App.tsx` (rota pública `/quero-participar`), `frontend/src/pages/Inicio.tsx` (botão "Quero participar"), `frontend/src/pages/admin/AdminDashboard.tsx` (aba), `frontend/src/pages/Doacao.tsx` e `frontend/src/pages/admin/DoacoesTab.tsx`, `frontend/src/lib/{api,types}.ts`, `README.md`, `backend/README.md`

**Interfaces:**
- Consumes: as rotas das Tasks 1 a 3; `baixarCredenciais` de `lib/credenciais.ts`.
- Produces: `linkWhatsApp(telefone: string, mensagem: string): string | null` (retorna `null` quando o telefone tem menos de 10 dígitos; prefixa `55` quando tem 10 ou 11) e `mensagemDeBoasVindas(p: { nome, rgm, tipo, senhaTemporaria? }, urlDoSite: string): string` (para `criada`: saudação, RGM, senha temporária, endereço do site e "troque a senha no primeiro acesso"; para `reativada`: avisa que a conta foi reativada e que vale a senha de antes), em `lib/whatsapp.ts`.

- [ ] **Step 1: Página pública** `/quero-participar` (topo público): texto do que será feito com os dados e quem os vê (provisório), formulário (campo `site` escondido para humanos, com `tabindex="-1"` e `autocomplete="off"`), duas opções de dia, robótica opcional com horário, estados de carregando/erro/sucesso neutro ("Recebemos sua inscrição. O AID entrará em contato."), aviso de "inscrições fechadas" (consulta `/inscricoes/status`), 375 px sem rolagem horizontal; botão "Quero participar" na página inicial.
- [ ] **Step 2: Aba Inscrições** no admin: interruptor Abrir/Fechar; lista com caixas, aviso `contaExistente` por linha, seleção de todos, Aprovar selecionadas, Recusar e Excluir (com confirmação em `Modal`); janela de resultado ao aprovar: por pessoa "Abrir WhatsApp" (nova aba, `rel="noopener noreferrer"`, desabilitado com explicação quando o telefone é inválido) e "Copiar mensagem" (área de transferência, com aviso de sucesso), lista de ignoradas com o motivo, "Baixar lista de senhas" (CSV) e o aviso "A senha aparece só agora"; erros dentro da janela; botões desabilitados enquanto ocupado; a senha nunca em `localStorage`.
- [ ] **Step 3: Doadores:** telefone obrigatório e e-mail opcional na página de Doação (mensagens de erro por campo) e os dois campos na aba de doações do admin; textos de privacidade.
- [ ] **Step 4: Docs** nos dois READMEs: fluxo de inscrição e aprovação, WhatsApp, limites (30/h por IP, 500 pendentes), retenção de 90 dias, nova aba, novas rotas, `TRUST_PROXY` necessário para o limite por IP, o texto de privacidade provisório e a necessidade de confirmá-lo com a instituição.
- [ ] **Step 5: Verificar** `cd frontend && npm run build` e `git diff --check`. A conferência no navegador (inscrever, aprovar, WhatsApp e copiar, 375 px) fica a cargo de quem coordena.
- [ ] **Step 6: Commit** `feat: pagina Quero participar, aba Inscricoes com WhatsApp e formulario de doadores`
