# Seleção de turma Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aba "Turma" no admin: dois Excel (candidatos e reunião), dias marcados pela equipe, distribuição com limites, criação/reativação de contas e entrega do acesso por WhatsApp e e-mail.

**Architecture:** Módulo `modules/turma` com uma seleção aberta por vez (`turma_selecao` + `turma_candidato`), separada de `usuario`; contas só nascem na confirmação, reaproveitando senha temporária, reativação e alocação existentes. Leitura de `.xlsx` com `exceljs` (já instalado).

**Tech Stack:** Express 4 + TypeScript + Prisma + Zod + exceljs; React 18 + Vite + Tailwind; `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-08-selecao-de-turma-design.md`

## Global Constraints
- Migração **só aditiva**: `20261210000000_selecao_de_turma`.
- Todas as rotas em `/admin-turma`, com `autenticar` + `exigirAdmin`; respostas com `Cache-Control: no-store`.
- Excel: corpo `application/octet-stream`, até **5 MB** e **1.000 linhas**; só `.xlsx` válido (senão `400 "Envie um arquivo Excel (.xlsx) valido."`); cabeçalho na primeira linha, comparado sem acentos e sem diferenciar maiúsculas; sinônimos: nome = `nome`, `nome completo`, `aluno`; rgm = `rgm`, `matricula`; telefone = `telefone`, `celular`, `whatsapp`, `contato`; email = `email`, `e-mail`; curso = `curso`; periodo = `periodo`. Nome e RGM obrigatórios; fórmulas pelo valor; RGM aparado, zeros à esquerda mantidos (célula numérica vira texto sem `.0`); contatos validados com os mesmos validadores do projeto (inválido vira vazio); sem NUL.
- Dias regulares: segunda a quinta; capacidade por dia `env.capacidadeMaximaPorDia` (15), contando os alunos **ativos** que não estão na seleção.
- Robótica: só `H15`; capacidade padrão **8** (`CAPACIDADE_MAXIMA_ROBOTICA`, padrão passa a 8). Cadastro de aluno, inscrições e telas passam a oferecer só 15h; dados antigos de outros horários continuam válidos.
- Distribuição na ordem da planilha: 1ª opção se houver vaga, senão 2ª, senão **a decidir** (`diaAula = null`); **nunca** realoca para dia não pedido. Escolha manual do admin pode passar do limite.
- Confirmação: tudo numa transação (`timeout: 30_000`, hashes antes); sem conta → cria com `gerarSenhaTemporaria()`, `senhaAlterada=false`; arquivada → reativa mantendo senha; ativa → mantém senha e nome, recebe os dias novos; conta de administrador → ignorada. Ao concluir ou descartar, apagar todos os candidatos da seleção. A senha só existe na resposta da confirmação.
- Candidato presente sem as duas opções de dia (ou iguais) impede a confirmação; "a decidir" também impede.
- Frontend: português, sem emoji, sem `dangerouslySetInnerHTML`; senha nunca em `localStorage`.
- Testes: `cd backend && npm test` + `npm run typecheck`; `cd frontend && npm run build`. Nunca `git add` `.superpowers`; sem bytes NUL; LF no índice; restaurar `tsconfig*.tsbuildinfo`.

## Review Focus
- RGM numérico no Excel (perde zeros ou vira notação científica) e células com fórmula, data ou texto rico.
- Arquivo que não é Excel, zip gigante ou planilha enorme: 400/413, sem derrubar o servidor.
- Reenviar a planilha da reunião não apaga os dias já preenchidos.
- Confirmar duas vezes ou dois admins ao mesmo tempo: uma conta por RGM, sem 500.
- Conta ativa ou de admin na planilha nunca perde senha nem permissão.

---

### Task 1: Leitura do Excel, seleção e candidatos

**Files:** Create `backend/prisma/migrations/20261210000000_selecao_de_turma/migration.sql`, `backend/src/modules/turma/{turma.routes,turma.controller,turma.service,turma.schema,excel}.ts`; Modify `backend/prisma/schema.prisma`, `backend/src/app.ts`, `backend/README.md`; Test `backend/tests/turma.test.ts`.

**Interfaces — Produces:**
- `lerPlanilha(bytes: Buffer): Promise<{ linhas: Array<{ linha, nome, rgm, telefone, email, curso, periodo }>, problemas: Array<{ linha, motivo }> }>`.
- `GET /admin-turma` → `{ selecao: null | { id, criadaEm, reuniaoEnviada: boolean }, candidatos: Array<{ uuid, ordem, nome, rgm, telefone, email, curso, periodo, presente, soNaReuniao, diaPedido1, diaPedido2, robotica, diaAula, horarioRobotica, conta: "ativa"|"arquivada"|"admin"|null }>, vagas: { dias: Record<DiaSemana, { usadas, limite }>, robotica: { usadas, limite } } }`.
- `POST /admin-turma/candidatos` (xlsx) → cria a seleção (409 se já houver uma aberta) → `{ lidos, problemas }`.
- `POST /admin-turma/reuniao` (xlsx) → marca `presente` pelo RGM; quem só está nesta lista entra com `soNaReuniao: true`; preserva dias já preenchidos → `{ presentes, faltaram, novos, problemas }`.
- `PUT /admin-turma/candidatos/:uuid` `{ presente?, diaPedido1?, diaPedido2?, robotica?, diaAula?, horarioRobotica? }`.
- `DELETE /admin-turma` → descarta a seleção e os candidatos.

- [ ] Testes primeiro (planilhas geradas com `exceljs`): cabeçalhos com acento e sinônimos; RGM numérico e texto com zeros; linha sem nome/RGM e RGM repetido viram problema; não-Excel e > 5 MB recusados; >1.000 linhas recusadas; segunda planilha cruza pelo RGM e preserva dias; só admin (401/403); descartar apaga tudo; aluno comum nunca vê candidatos.
- [ ] Implementar; `npm test` e `npm run typecheck`; documentar; commit `feat: selecao de turma - leitura das planilhas e candidatos`.

---

### Task 2: Distribuição, confirmação e robótica às 15h

**Files:** Modify `backend/src/modules/turma/*`, `backend/src/config/env.ts` (robótica padrão 8), schemas de usuários e inscrições que aceitam horário de robótica (só `H15` para novos pedidos); Test `backend/tests/turma.test.ts` (acrescentar) e ajustar testes existentes.

**Interfaces — Produces:**
- `POST /admin-turma/distribuir` → preenche `diaAula`/`horarioRobotica` dos presentes → `{ alocados, aDecidir: Array<{ uuid, nome, motivo }>, semOpcoes: Array<{ uuid, nome }> }`.
- `POST /admin-turma/confirmar` → `{ pessoas: Array<{ nome, rgm, telefone, email, tipo: "criada"|"reativada"|"atualizada", diaAula, horarioRobotica, senhaTemporaria? }>, ignoradas: Array<{ rgm, motivo }> }`; `409` com a lista do que falta quando há presentes sem dias ou "a decidir".
- [ ] Testes primeiro: 16 pessoas no mesmo dia → 15 e a 16ª vai para a 2ª; as duas cheias → a decidir; escolha manual passa do limite; ocupação conta ativos fora da seleção; robótica 8 e o 9º a decidir; confirmação cria (login com a senha), reativa, atualiza, ignora admin; falha no meio não deixa metade; confirmar duas vezes; candidatos apagados no fim; H13/H14/H16 recusados em novos pedidos e dados antigos continuam listando.
- [ ] Implementar reaproveitando os helpers de `usuarios.service.ts`; `npm test` e `typecheck`; commit `feat: selecao de turma - distribuicao, confirmacao e robotica as 15h`.

---

### Task 3: Aba "Turma", entrega do acesso e documentação

**Files:** Create `frontend/src/pages/admin/TurmaTab.tsx`; Modify `AdminDashboard.tsx`, `Sidebar.tsx`, `lib/{api,types,whatsapp,credenciais}.ts`, seletores de horário de robótica (só 15h), `README.md`, `docs/checklist-do-responsavel.md`.

**Interfaces — Consumes:** rotas das Tasks 1 e 2; `linkWhatsApp`, `mensagemDeBoasVindas`, `baixarCredenciais`. Produces `linkEmail(email: string, assunto: string, corpo: string): string | null` (`mailto:` com codificação).

- [ ] Passos numerados na tela (1 Candidatos, 2 Reunião, 3 Dias, 4 Distribuir, 5 Confirmar), cada um habilitado quando o anterior está pronto; tabela com presença, duas opções de dia, robótica, dia final (com "a decidir" e escolha manual com aviso de quanto passa) e vagas ao vivo; salvar cada mudança sem perder o foco; descartar com confirmação; resultado com WhatsApp, E-mail, Copiar e lista de senhas, protegido contra fechar sem salvar (como nas inscrições); 375 px sem rolagem horizontal da página.
- [ ] `npm run build`; docs; commit `feat: aba Turma com entrega do acesso por WhatsApp e e-mail`.
