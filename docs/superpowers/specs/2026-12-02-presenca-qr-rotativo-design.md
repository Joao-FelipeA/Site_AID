# Presença por QR que muda sozinho — desenho

## Intenção
Hoje o QR de cada aula (e de cada horário de robótica) é um token fixo: quem
recebe o link, mesmo sem estar na sala, marca presença. O professor quer que
o aluno precise **ver o QR na sala**: o código troca a cada poucos segundos e
um link repassado já nasce vencido. Decidido com o usuário (02/12/2026):
- objetivo: impedir o repasse **e** garantir que o aluno está na sala;
- método: QR rotativo, sem instalar nada no celular; Bluetooth e aplicativo
  ficaram descartados (um site não consegue se anunciar por Bluetooth);
- a sala sempre tem projetor/TV, então o QR fica projetado;
- o professor **abre e fecha a chamada manualmente**, durante a aula;
- sem checagem extra de Wi-Fi ou localização por enquanto.

## Objetivos
- QR muda a cada **20 segundos**; um código vale por até 40 s (o atual e o
  anterior, para cobrir a demora de escanear e abrir a página).
- Chamada **aberta/fechada pelo admin**; só com a chamada aberta o código é aceito.
- Tela de **projeção** em tela cheia, com QR grande, contagem regressiva,
  quantidade de presentes ao vivo e botão "Encerrar chamada".
- Vale para aula e para horário de robótica, do mesmo jeito.

## Fora do escopo
- Checagem de Wi-Fi, localização ou Bluetooth.
- Impedir que um aluno **dentro da sala** mande uma foto da tela a um ausente
  dentro dos 20–40 s (limite conhecido; se virar problema, o próximo passo é
  somar Wi-Fi/localização).
- Fechar a chamada sozinha por tempo (o professor decide).

## Antiobjetivos
- Qualquer link ou código que continue válido depois de 40 s.
- Guardar no banco um código novo a cada 20 s.

## Abordagem (única que serve)
Código **derivado**, sem estado: `codigo = HMAC-SHA256(segredo, aulaUuid + ":" + janela)`
(truncado e em base64url), com `janela = floor(agora / 20 s)`. O servidor
recalcula e aceita a janela atual e a anterior. Não há tabela nova, só um
interruptor "chamada aberta" por aula. Descartados: guardar tokens aleatórios
a cada 20 s (escreve no banco o tempo todo e exige limpeza) e validar só no
navegador (qualquer um forjaria).

## Desenho

### Banco (migração só aditiva)
- `aula.chamada_aberta BOOLEAN NOT NULL DEFAULT false` e o mesmo em
  `aula_robotica`. O `qr_code_presenca` fixo deixa de ser usado para validar
  (a coluna fica, sem remover, para não arriscar o banco).

### Backend (`aulas` e `aulasRobotica`, mesmas rotas nos dois)
- Segredo: `PRESENCA_SECRET` opcional; sem ele, deriva do `JWT_SECRET` com um
  rótulo fixo (`HMAC(jwtSecret, "presenca-qr")`). Nunca sai do servidor.
- `POST /aulas/:uuid/chamada/abrir` e `.../fechar` (admin). Abrir só em aula
  não finalizada. Finalizar a aula fecha a chamada.
- `GET /aulas/:uuid/chamada/codigo` (admin) → `{ url, expiraEm, janelaSegundos,
  agora, presentes, aberta }` com a URL `…/presenca-confirmar?aula=<uuid>&token=<codigo>`
  da janela atual; o servidor informa `agora` para o relógio do telão não
  depender do relógio do computador. O QR é desenhado **no navegador**
  (biblioteca `qrcode` no frontend) para não gerar PNG a cada 20 s no servidor.
- `POST /aulas/:uuid/presenca` (aluno) passa a exigir: chamada aberta e código
  da janela atual ou anterior (comparação em tempo constante). Erros em
  português e distintos: "A chamada não está aberta.", "QR vencido. Escaneie o
  QR da tela de novo." Demais regras atuais ficam (conta ativa, aluno do dia,
  presença única).
- Rota antiga `GET /:uuid/qrcode` continua, mas devolve o código rotativo (ou é
  removida se nada mais a usa; decidir na implementação e documentar).
- Limite de tentativas por aluno em `POST .../presenca` (ex.: 20 por minuto)
  para barrar chute de código.

### Frontend
- Admin, aba de aulas e de robótica: botões **Abrir chamada** (abre a tela de
  projeção) e **Encerrar chamada**; selo "Chamada aberta" na lista.
- Nova página `/chamada/:tipo/:uuid` (admin, tela cheia): QR grande, anel de
  contagem regressiva alinhado à janela, "N presentes", relógio, botão
  Encerrar. Busca o código novo a cada janela (e sempre que faltar 1 s) e
  reconta presentes a cada 5 s. Sem rede: mostra "Sem conexão" e não exibe QR
  velho.
- Aluno (`PresencaConfirmar`): ao abrir o link **confirma sozinho** (sem
  botão), mostra o resultado e o aviso de faltas; "QR vencido" e "chamada não
  aberta" com texto claro e instrução. Quem não estava logado entra e precisa
  escanear de novo (o link velho já venceu).

## Decisões minhas (para o usuário corrigir)
- Janela de 20 s com tolerância de uma janela anterior.
- Confirmação automática ao abrir o link (sem botão extra).
- QR desenhado no navegador do telão.
- Segredo derivado do `JWT_SECRET` por padrão.

## Testes
- Código: mesma janela → igual; janela seguinte → diferente; aula diferente →
  diferente; atual e anterior aceitos, duas janelas atrás recusado (relógio
  injetado); código adulterado recusado.
- Chamada: fechada → recusa; aberta → aceita; fechar de novo recusa; finalizar
  fecha; só admin abre/fecha/lê código; aluno comum 403 no código.
- Regressões: presença repetida, aluno de outro dia, conta arquivada.
- Robótica espelha tudo isso.
- Frontend: build; conferência no navegador (telão renova o QR, aluno com QR
  vencido recebe a mensagem, anel e presentes ao vivo, 375 px).

## Riscos
- Relógio do servidor define tudo; o telão usa o `agora` do servidor.
- Aluno com internet lenta pode perder a janela: 20–40 s é a margem; se a sala
  reclamar, aumenta-se a janela (constante única).
