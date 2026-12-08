# Check-in da imersão — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** candidato confirma presença e dias pelo celular na imersão.
**Architecture:** campos novos na seleção de turma; rotas públicas `/imersao`; telão reaproveitado da chamada.
**Spec:** `docs/superpowers/specs/2026-12-08-checkin-da-imersao-design.md`

## Global Constraints

- Nada sobre candidatos sai sem QR válido; só o nome abreviado. Migração aditiva.
- Passe do candidato é HMAC próprio, nunca um JWT de login.

## Review Focus

- QR vencido ou de outra seleção; check-in encerrado com passe ainda no prazo.
- Dois envios simultâneos do mesmo RGM: só um vale.
- RGM com zeros à esquerda perdidos no Excel.
- Passe adulterado, vencido ou usado como token de login.
- Abrir o check-in libera o passo "Presença e dias" sem planilha da reunião.

### Task 1: servidor (`turma/checkin.service.ts`, `turma/imersao.routes.ts`, migração, `tests/checkin.test.ts`)

- Admin: `POST /admin-turma/checkin/abrir {linkGrupo}`, `POST /admin-turma/checkin/encerrar`, `GET /admin-turma/checkin/codigo`.
- Público: `POST /imersao/entrar {codigo}` → `{passe}` (5 min); `/buscar {passe,rgm}` → `{nome,pedirTelefone}`;
  `/confirmar {passe,rgm,diaPedido1,diaPedido2,robotica,telefone?}` → `{nome,linkGrupo,recibo}`; `/recibo {recibo}` → `{nome,linkGrupo}`.
- [ ] Testes primeiro, depois código; `npm test` e `typecheck`; commit.

### Task 2: telas

- [ ] `/imersao` público; telão `/chamada/imersao/:id`; quadro na aba Turma; marca "Check-in" no candidato.
- [ ] Build, navegador, documentação, commit.
