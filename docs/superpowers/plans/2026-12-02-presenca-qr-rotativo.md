# Presença por QR rotativo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O QR de presença de aulas e de robótica muda a cada 20 segundos, só vale com a "chamada aberta" pelo admin, e é exibido numa tela de projeção; o aluno confirma ao abrir o link.

**Architecture:** Código derivado e sem estado: `HMAC-SHA256(segredo, "<aulaUuid>:<janela>")`, com janela de 20 s; o servidor aceita a janela atual e a anterior. Um interruptor `chamadaAberta` por aula (migração aditiva). O QR é desenhado no navegador a partir de `{ url, expiraEm }`. Aula e robótica compartilham o mesmo módulo.

**Tech Stack:** Express 4 + TypeScript + Prisma + `node:crypto`; React 18 + Vite + Tailwind + `qrcode` (frontend, novo); testes `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-02-presenca-qr-rotativo-design.md`

## Global Constraints
- Janela do código: **20 s** (`JANELA_SEGUNDOS = 20`); aceita janela atual e a anterior (vale de 20 a 40 s); duas janelas atrás é recusado.
- Código = `HMAC-SHA256(segredo, "<aulaUuid>:<janela>")` em base64url, **22 caracteres** (primeiros 16 bytes); comparação em tempo constante (`crypto.timingSafeEqual`).
- Segredo: `PRESENCA_SECRET` opcional; sem ele, `HMAC-SHA256(JWT_SECRET, "presenca-qr")`. Nunca enviado ao cliente nem logado.
- Chamada: `chamadaAberta` (padrão `false`) em `aula` e `aula_robotica`; só abre em aula não finalizada; finalizar fecha; só admin abre, fecha e lê o código.
- Mensagens (português, exatas): `"A chamada nao esta aberta."` (409), `"QR vencido. Escaneie o QR da tela de novo."` (400), `"QR code invalido para esta aula."` (400, código que nunca foi válido). Demais erros atuais de presença permanecem.
- Limite de tentativas em `POST .../presenca`: **20 por minuto por aluno** (usar `lib/limitador.ts`, 429 com a mensagem padrão dele).
- O campo fixo `qr_code_presenca` **não é removido** nem usado para validar; nada que apague dados.
- Frontend sem emoji; textos em português; a tela de projeção nunca exibe um QR vencido (sem rede: "Sem conexão").
- Testes: `cd backend && npm test` (precisa do ambiente de teste e Postgres `*_test` local) e `npm run typecheck`; frontend `cd frontend && npm run build`.

## Review Focus
- Aluno abre o link depois de 41 s (ou na janela atual+2): recusado com "QR vencido", sem criar presença.
- Código de uma aula usado em outra aula (mesmo horário de janela): recusado.
- Chamada fechada com código ainda "novo" (aluno sobrou com o link): recusa "A chamada nao esta aberta." antes de qualquer outra coisa.
- Duas confirmações simultâneas do mesmo aluno: uma presença só (a regra de presença única continua valendo).
- Admin lê o código de uma aula finalizada ou de chamada fechada: recusa clara, não devolve código.
- Relógio: a página de projeção usa o `agora` do servidor; relógio do computador errado não mostra QR vencido por engano.
- Robótica: mesmas garantias com o horário próprio.

---

### Task 1: Módulo de código rotativo, segredo e migração

**Files:**
- Create: `backend/src/lib/presencaCodigo.ts`, `backend/prisma/migrations/20261206000000_chamada_aberta/migration.sql`
- Modify: `backend/prisma/schema.prisma` (`Aula.chamadaAberta`, `AulaRobotica.chamadaAberta`), `backend/src/config/env.ts` (`presencaSegredo`), `backend/README.md` (variável opcional)
- Test: `backend/tests/presencaCodigo.test.ts`

**Interfaces:**
- Produces: `JANELA_SEGUNDOS = 20`; `janelaDe(agoraMs: number): number` (`Math.floor(agoraMs / 1000 / 20)`); `codigoDaChamada(aulaUuid: string, janela: number): string`; `validarCodigo(aulaUuid: string, codigo: string, agoraMs?: number): "ok" | "vencido" | "invalido"` (aceita janela atual e anterior; `"vencido"` quando o código bate com a 2ª ou 3ª janela atrás, `"invalido"` para o resto); `segundosAteTrocar(agoraMs: number): number`.
- Produces (env): `env.presencaSegredo: string`.

- [ ] **Step 1: Escrever os testes** (relógio sempre injetado via `agoraMs`):
  - `codigo e estavel dentro da janela`: dois instantes da mesma janela → mesmo código; tem 22 caracteres base64url.
  - `muda na janela seguinte`, `muda de aula para aula`, `muda com outro segredo`.
  - `aceita atual e anterior, recusa duas atras`: `validarCodigo` devolve `"ok"` para a janela atual e a anterior e `"vencido"` para a antepenúltima; adulterado (um caractere trocado) → `"invalido"`; vazio → `"invalido"`.
  - `segundosAteTrocar` devolve de 1 a 20 e fecha o ciclo na virada.
  - `segredo derivado`: sem `PRESENCA_SECRET`, `env.presencaSegredo` é diferente de `JWT_SECRET` e estável entre leituras; com `PRESENCA_SECRET` definido, usa esse valor (testar a função de derivação isolada, exportada de `env.ts` ou da lib).
- [ ] **Step 2: Rodar** `npm test`; os novos falham.
- [ ] **Step 3: Implementar** a lib e o campo em `env.ts`; colunas `chamada_aberta BOOLEAN NOT NULL DEFAULT false` nas duas tabelas (SQL aditivo) e no `schema.prisma`; rodar `npx prisma generate`.
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; tudo passa.
- [ ] **Step 5: Commit** `feat: codigo de presenca rotativo e campo chamada_aberta`

---

### Task 2: Chamada nas aulas (abrir, fechar, código, presença)

**Files:**
- Modify: `backend/src/modules/aulas/aulas.{routes,controller,service,schema}.ts`
- Test: `backend/tests/chamada.test.ts` (aulas), ajustar testes existentes de presença que usam o token fixo

**Interfaces:**
- Consumes: `validarCodigo`, `codigoDaChamada`, `janelaDe`, `segundosAteTrocar`, `JANELA_SEGUNDOS` (Task 1).
- Produces (rotas, todas após `autenticar`, antes de `/:uuid` onde houver conflito):
  - `POST /aulas/:uuid/chamada/abrir` e `POST /aulas/:uuid/chamada/fechar` (admin) → aula atualizada. Abrir em aula finalizada → 409 `"Aula ja finalizada nao pode abrir chamada."`.
  - `GET /aulas/:uuid/chamada/codigo` (admin) → `{ url: string; expiraEm: string /* ISO da próxima troca */; janelaSegundos: 20; agora: string /* ISO do servidor */; presentes: number; aberta: true }`; `url = ${env.frontendUrl}/presenca-confirmar?aula=<uuid>&token=<codigo da janela atual>`. Chamada fechada ou aula finalizada → 409 `"A chamada nao esta aberta."`.
  - `POST /aulas/:uuid/presenca` passa a validar: aula finalizada (409 atual) → chamada aberta → código (`"vencido"` → 400 "QR vencido...", `"invalido"` → 400 "QR code invalido...") → regras atuais. Limite de 20 por minuto por aluno.
- `finalizarAula` seta `chamadaAberta = false`. `GET /aulas/:uuid/qrcode` (admin) deixa de existir se nada mais o usa; senão devolve o código rotativo (decidir pela busca de usos no frontend e documentar).
- Resposta de `GET /aulas` e `/aulas/:uuid` já inclui `chamadaAberta` (campo do modelo).

- [ ] **Step 1: Escrever os testes** (`chamada.test.ts`, com `usarServidor`, `criarConta`, helpers; o relógio do servidor não é mockado: use o código devolvido por `GET .../codigo`; para os casos de vencimento chame o serviço com `agoraMs` injetado ou exponha um relógio substituível no serviço, escolha do implementador):
  - `abrir e fechar so admin`: aluno 403; admin abre; abrir de novo é idempotente; fechar.
  - `abrir em aula finalizada` → 409.
  - `codigo so com chamada aberta`: fechada → 409; aberta → 200 com os campos; aluno → 403; sem sessão → 401.
  - `presenca com o codigo da tela`: aluno do dia confirma → 201; repetir → 409 "Presenca ja registrada"; aluno de outro dia 403; conta arquivada 403.
  - `presenca com chamada fechada` → 409 "A chamada nao esta aberta."; `QR vencido`: código de duas janelas atrás → 400 "QR vencido. Escaneie o QR da tela de novo."; código de outra aula → 400 "QR code invalido para esta aula."
  - `finalizar fecha a chamada`.
  - `limite`: 21ª tentativa do mesmo aluno no minuto → 429.
  - `contagem de presentes` no `GET .../codigo` acompanha as presenças criadas.
  - Atualizar os testes antigos que marcavam presença com `qrCodePresenca` fixo para usar abrir chamada + código.
- [ ] **Step 2: Rodar** `npm test`; os novos falham.
- [ ] **Step 3: Implementar** serviço, controller, schema e rotas. `marcarPresenca(aulaUuid, usuarioUuid, token, agoraMs = Date.now())`.
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; tudo passa.
- [ ] **Step 5: Commit** `feat: chamada aberta e QR rotativo nas aulas`

---

### Task 3: Chamada na robótica

**Files:**
- Modify: `backend/src/modules/aulasRobotica/aulasRobotica.{routes,controller,service,schema}.ts`
- Test: `backend/tests/chamada.test.ts` (acrescentar bloco de robótica)

**Interfaces:**
- Consumes: tudo da Task 1; o mesmo contrato de rotas da Task 2 sob `/aulas-robotica/:uuid/chamada/abrir|fechar|codigo` e `POST /aulas-robotica/:uuid/presenca`, com a URL do QR em `…/presenca-confirmar-robotica?aula=<uuid>&token=<codigo>`.
- Produces: as mesmas respostas, mensagens e limites; `finalizarAulaRobotica` fecha a chamada. Evitar duplicação: extrair para `lib/` um helper compartilhado (por exemplo, a regra "chamada aberta + validar código + limite") usado por aulas e robótica, em vez de copiar o código.

- [ ] **Step 1: Escrever os testes** espelhando todos os casos da Task 2 para robótica (horário do aluno em vez do dia), incluindo `finalizar fecha a chamada` e a URL com `presenca-confirmar-robotica`.
- [ ] **Step 2: Rodar** `npm test`; os novos falham.
- [ ] **Step 3: Implementar** reaproveitando o helper compartilhado; refatorar a Task 2 para usá-lo sem mudar o comportamento (os testes da Task 2 continuam passando).
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck`; tudo passa.
- [ ] **Step 5: Commit** `feat: chamada aberta e QR rotativo na robotica`

---

### Task 4: Telão do professor, botões de chamada e página do aluno

**Files:**
- Create: `frontend/src/pages/Chamada.tsx`
- Modify: `frontend/package.json` (+`qrcode`, `@types/qrcode`), `frontend/src/App.tsx` (rota `/chamada/:tipo/:uuid`, só admin, `tipo` = `aula` | `robotica`), `frontend/src/lib/api.ts` e `lib/types.ts` (tipos e chamadas), `frontend/src/pages/admin/AulasTab.tsx` e `AulaRoboticaTab.tsx` (botões e selo; remover o QR estático), `frontend/src/pages/PresencaConfirmar.tsx` (confirmação automática), `README.md`, `backend/README.md`

**Interfaces:**
- Consumes: as rotas das Tasks 2 e 3. Tipo `CodigoChamada = { url: string; expiraEm: string; janelaSegundos: number; agora: string; presentes: number; aberta: boolean }`.
- Produces: `abrirChamada(tipo, uuid)`, `fecharChamada(tipo, uuid)`, `buscarCodigoChamada(tipo, uuid): Promise<CodigoChamada>` em `api.ts`.

- [ ] **Step 1: Telão `Chamada.tsx`:** ao entrar, busca o código; desenha o QR no navegador (`qrcode` → `canvas`/`toDataURL`, nível de correção M, grande, fundo branco com margem); calcula o tempo restante pela diferença entre `expiraEm` e `agora` do servidor (guarda o deslocamento em relação ao relógio local) e mostra um anel/contagem regressiva; busca o código novo 1 s antes de expirar e repete; reconsulta `presentes` a cada 5 s; mostra "N presentes", o nome/data da aula e o botão "Encerrar chamada" (chama `fecharChamada` e volta para a aba); se a chamada foi fechada ou a aula finalizada (409), mostra "Chamada encerrada" e não exibe QR; sem rede, "Sem conexão. Tentando de novo…" e apaga o QR; respeita `prefers-reduced-motion`; tela cheia com fundo escuro e contraste alto; legível a 1080p e a 375 px.
- [ ] **Step 2: Abas do admin:** em cada aula/horário, botão "Abrir chamada" (chama `abrirChamada` e abre `/chamada/<tipo>/<uuid>` numa nova aba) quando fechada, e "Abrir telão" + "Encerrar chamada" quando aberta; selo "Chamada aberta"; desabilitado para finalizada; remover a exibição do QR estático.
- [ ] **Step 3: Página do aluno:** ao abrir o link com `aula` e `token`, chama `POST .../presenca` sozinha (uma vez, sem botão; proteger contra duplo disparo do React StrictMode); mostra estados: confirmando, "Presença confirmada" com o aviso de faltas, e erros com instrução ("QR vencido. Escaneie o QR da tela de novo.", "A chamada não está aberta.", "Faça login e escaneie de novo" quando 401/sem sessão — o fluxo de login atual preserva o destino, mas o link vence: explicar). Nenhum texto técnico.
- [ ] **Step 4: Docs** nos dois READMEs: como funciona o QR rotativo, o fluxo abrir/encerrar chamada, a variável opcional `PRESENCA_SECRET`, o limite conhecido (foto da tela dentro de 20–40 s) e as novas rotas.
- [ ] **Step 5: Verificar** `cd frontend && npm run build` e `git diff --check`. A conferência no navegador (telão renova, aluno com QR vencido, chamada fechada, 375 px) fica a cargo de quem coordena.
- [ ] **Step 6: Commit** `feat: telao da chamada, botoes de abrir e encerrar e confirmacao automatica do aluno`
