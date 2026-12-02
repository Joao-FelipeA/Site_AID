# Inscrições "Quero participar" e formulário de doadores — desenho

Detalha as seções **Interessados** e **Doadores** do desenho já aprovado
(`2026-12-01-dados-e-inscricoes-design.md`). O que está lá não é reaberto aqui.

## Intenção
Quem quer participar do AID se inscreve numa página pública; o admin vê a
lista de espera, aprova várias pessoas de uma vez e entrega a senha temporária
**pelo WhatsApp**, com um clique. Doadores passam a deixar telefone e e-mail.

## Decidido com o usuário (02/12/2026)
- Aviso da aprovação: **pelo admin, no WhatsApp**. Na lista de aprovados, cada
  pessoa ganha um botão que abre o WhatsApp com uma mensagem pronta (RGM e
  senha temporária); o admin só envia. Sem e-mail automático (não há
  infraestrutura de e-mail).
- Tudo o mais vem do desenho aprovado: formulário com nome, RGM, telefone,
  e-mail, curso, período, duas opções de dia e robótica opcional com horário;
  admin abre e fecha as inscrições; lista por ordem de chegada; aprovação em
  lote que cria ou reativa contas e distribui dias pelas regras atuais; quem não
  couber fica na espera; uma inscrição pendente por RGM; limite de envios;
  recusadas apagadas depois de 90 dias; dados só para admins.

## Objetivos
- A pessoa se inscreve sem conta e sem login.
- O admin aprova em lote e entrega as credenciais sem digitar nada.
- Nenhum telefone, e-mail, curso ou período aparece para outro aluno ou para
  quem consulta a API sem ser admin.

## Fora do escopo
- E-mail automático, status público da inscrição, foto de interessado ou
  doador, conta para visitante, aprovação totalmente automática.

## Antiobjetivos (fracasso mesmo funcionando)
- A API pública revelar se um RGM tem conta (enumeração de RGMs).
- Inscrição de uma pessoa sobrescrever os dados de uma conta existente.
- Senha temporária guardada ou registrada em log.

## Abordagem (a única que serve)
Nova tabela de inscrições, separada de `usuario`, com a aprovação criando ou
reativando a conta pelos serviços que já existem (senha temporária, alocação de
dias e de horários de robótica, arquivamento). Descartado: gravar o interessado
direto em `usuario` (misturaria gente não aprovada com contas e com a
contagem de vagas).

## Desenho

### Banco (migração só aditiva)
- `inscricao`: `uuid` (PK), `nome`, `rgm`, `telefone`, `email`, `curso`,
  `periodo`, `dia_pedido_1`, `dia_pedido_2` (enum `DiaSemana` existente),
  `interesse_robotica` (bool), `horario_robotica_pedido` (enum existente, nulo),
  `status` (`PENDENTE` | `APROVADA` | `RECUSADA`), `dta_criacao`,
  `dta_decisao` (nulo), `usuario_uuid` (nulo; conta criada ou reativada).
  Índice único parcial `rgm WHERE status = 'PENDENTE'` (SQL na migração) para
  uma pendente por RGM; índice por `status, dta_criacao` para a lista.
- `configuracao_inscricao`: linha única (`id = 1`) com `aberta` (padrão
  `false`) e `dta_atualizacao`.
- `doacao`: adiciona `telefone` e `email`, ambos opcionais no banco (doações
  antigas ficam como estão). `contato` continua e, nas novas doações, recebe o
  mesmo valor do telefone para o resto do sistema não mudar.

### Backend
- Público, sem login:
  - `GET /inscricoes/status` → `{ aberta: boolean }`.
  - `POST /inscricoes` → sempre responde `201 { recebida: true }` quando os
    dados são válidos e as inscrições estão abertas, **inclusive** se já havia
    pendente do mesmo RGM ou conta existente (nada é criado nesses casos e
    nada é revelado). Fechadas → `409 "As inscricoes estao fechadas."`. Campo
    escondido de isca preenchido → finge sucesso sem gravar. Limite de 30
    envios por hora por IP (`lib/limitador.ts`, respeita `TRUST_PROXY`) e teto
    de 500 pendentes (acima disso, `503` "Inscricoes temporariamente
    indisponiveis."). Validação com os mesmos validadores de contato do
    projeto; `diaPedido1 !== diaPedido2`; robótica exige horário.
- Admin (`/admin-inscricoes`, `autenticar` + `exigirAdmin`):
  - `GET /` (`?status=`, padrão `PENDENTE`) → lista por ordem de chegada, com
    `contaExistente: "ativa" | "arquivada" | null` calculado no servidor.
    Limpa antes as decididas há mais de 90 dias.
  - `PUT /config` `{ aberta }`; `POST /recusar` `{ uuids }`; `DELETE /:uuid`.
  - `POST /aprovar` `{ uuids: string[] }` (até 200) → processa pela ordem de
    chegada, tudo em uma transação (hashes de senha calculados antes):
    - RGM com conta **ativa** → ignorada, motivo `"conta ativa"` (continua
      pendente para o admin decidir).
    - RGM com conta **arquivada** → reativada com os dados dela (não
      substitui nada) e redistribuída; sem senha nova (a conta mantém a senha);
      resultado `tipo: "reativada"`.
    - Sem conta → cria com senha temporária aleatória (`senhaAlterada = false`),
      dados da inscrição, dias e robótica alocados com `alocarDias` e
      `alocarHorariosRobotica` partindo da ocupação atual dos ativos;
      resultado `tipo: "criada"` com `senhaTemporaria`.
    - Sem vaga em nenhum dia → continua `PENDENTE`, motivo `"sem vaga"`.
      Sem vaga de robótica → aprova sem robótica e avisa.
    - Aprovadas: `status = APROVADA`, `usuario_uuid`, `dta_decisao`.
    - Resposta: `{ aprovadas: [{ uuid, nome, rgm, telefone, tipo,
      diaAula, horarioRobotica, senhaTemporaria? }], ignoradas: [{ uuid,
      motivo }] }` com `Cache-Control: no-store`; a senha só existe nessa
      resposta.
- Doações: `POST /doacoes` aceita `{ nome, telefone, email?, materiais }`
  (telefone obrigatório, e-mail validado); a rota antiga com `contato` segue
  aceita por compatibilidade. As telas e respostas de admin mostram os campos
  novos.
- A limpeza de decididas > 90 dias roda ao iniciar o servidor, a cada 24 h e ao
  listar/aprovar; pendentes nao sao apagadas sozinhas.

### Frontend
- Página pública `/quero-participar` (usa o topo novo): aviso do que será feito
  com os dados e quem os vê, formulário, mensagem de sucesso neutra ("Recebemos
  sua inscrição. O AID entrará em contato.") e aviso de "inscrições fechadas".
  Botão "Quero participar" na página inicial.
- Admin, nova aba **Inscrições**: interruptor Abrir/Fechar; lista com caixas de
  seleção, aviso de conta existente, ações Aprovar, Recusar e Excluir; ao
  aprovar, janela de resultado com, para cada pessoa, **Abrir WhatsApp**
  (`https://wa.me/55<dígitos>?text=<mensagem>` com RGM, senha temporária e o
  endereço do site; para reativadas, mensagem sem senha) e **Copiar mensagem**,
  mais "Baixar lista de senhas" (CSV já existente), com o aviso "A senha
  aparece só agora".
- Página de Doação: telefone (obrigatório) e e-mail (opcional); aba de doações
  do admin mostra os dois.

## Decisões minhas (para o usuário corrigir)
- Resposta pública neutra para evitar enumeração de RGM (a duplicata é
  descartada em silêncio; o admin vê o aviso na lista).
- Senha vai no link do WhatsApp por escolha do admin ao clicar; há também
  "Copiar mensagem" para quem preferir não abrir o link.
- Decididas (aprovadas e recusadas) são apagadas após 90 dias; os dados da
  pessoa ficam na conta criada.
- Limite de 30 por hora por IP e teto de 500 pendentes.
- Botão "Quero participar" só na página inicial por enquanto.
- Texto do aviso de privacidade é provisório; antes de publicar, confirmar com
  o responsável da instituição o texto, o prazo de guarda e o caso de menores.

## Testes (escritos antes do código)
- Público: fechada → 409; aberta → 201; duplicata pendente e RGM de conta
  existente → mesmo 201 sem criar nada; isca preenchida → 201 sem gravar; 31º
  envio da hora → 429; teto de pendentes; validações (e-mail, telefone, dias
  iguais, robótica sem horário); a resposta nunca contém dados de contas.
- Admin: tudo exige admin (aluno 403, sem sessão 401); lista ordenada com
  `contaExistente`; aprovar cria conta com senha temporária que faz login e
  `senhaAlterada = false`; distribui dia e robótica pela ocupação atual; conta
  ativa é ignorada; arquivada é reativada sem trocar a senha; sem vaga continua
  pendente; lote parcial; transação (falha no meio não deixa metade); resposta
  `no-store`; limpeza de decididas antigas; recusar e excluir.
- Privacidade: aluno comum nunca vê telefone/e-mail/curso/período de
  inscrições ou doações pelas rotas.
- Doações: telefone obrigatório, e-mail opcional, `contato` preenchido, doações
  antigas ainda listam.
- Frontend: build; conferência no navegador (formulário, aprovar, WhatsApp e
  copiar, 375 px).

## Riscos
- IP errado atrás do proxy anula o limite por IP: `TRUST_PROXY` precisa estar
  certo no Render (já documentado).
- Quem digita o RGM de outra pessoa: o admin confere antes de aprovar (aviso
  na tela).
