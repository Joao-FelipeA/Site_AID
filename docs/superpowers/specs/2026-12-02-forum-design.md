# Fórum — desenho

Detalha a "Etapa 3: Fórum" do desenho aprovado em
`2026-12-01-noticias-e-forum-design.md`. O que está lá não é reaberto aqui. Os
pré-requisitos daquele texto já existem: senha temporária aleatória, foto do
aluno (visível só para logados), importação que não apaga alunos e contas
arquivadas que leem mas não escrevem.

## Intenção
Um espaço para alunos e admins conversarem sobre o AID, dentro do próprio
site, sem login extra e sem dados fora dele.

## Decidido (desenho aprovado em 01/12/2026)
- Ler e escrever exige login; visitante vê só o convite para entrar.
- Só alunos e admins escrevem. Contas arquivadas leem, mas não escrevem.
- Só texto simples. Título até 150 caracteres, mensagem até 5.000.
- Aparece o primeiro nome e a inicial do último sobrenome (ex.: "Maria S.");
  admins ganham selo; o RGM nunca aparece.
- O autor edita (fica marcado como editada) e apaga o que escreveu.
- Qualquer pessoa logada denuncia uma mensagem (uma vez por pessoa).
- Admin vê as denúncias, oculta e restaura mensagens, fecha e reabre tópicos,
  exclui tópicos e bloqueia ou desbloqueia uma conta de escrever.
- Limite de mensagens por pessoa em intervalo curto; regras de uso visíveis
  antes da primeira mensagem; tópicos pela atividade mais recente, 20 por vez.
- Apagar a mensagem inicial de um tópico com respostas troca o texto por
  "mensagem removida" e mantém as respostas; sem respostas, o tópico some.
- As mensagens sobrevivem à exclusão de uma conta, com o nome exibido na época;
  o bloqueio vale pelo RGM.

## Fora do escopo
Curtidas, mensagens privadas, notificações por e-mail, imagens e anexos,
menções, busca, notícias do fórum na página inicial.

## Antiobjetivos (fracasso mesmo funcionando)
- Visitante sem login ver qualquer conteúdo do fórum.
- Aparecer RGM, telefone, e-mail, curso ou período de alguém.
- Conta arquivada ou bloqueada conseguir escrever.
- Texto de usuário ser interpretado como HTML.

## Abordagem (a única que serve)
Módulo próprio `modules/forum`, tabelas novas e separadas de `usuario`,
guardando um **instantâneo** do nome exibido e do RGM do autor, para as
mensagens continuarem íntegras se a conta for excluída. Descartado: fórum de
terceiros (outro login, dados fora do site).

## Desenho

### Banco (migração só aditiva)
- `forum_topico`: `uuid`, `titulo`, `status` (`ABERTO` | `FECHADO`),
  `dta_criacao`, `dta_ultima_atividade` (índice decrescente para a lista).
- `forum_mensagem`: `uuid`, `topico_uuid` (cascata), `autor_uuid` (nulo se a
  conta for excluída), `autor_rgm`, `autor_nome` (instantâneo já no formato
  "Maria S."), `autor_admin` (selo, instantâneo), `texto`, `eh_primeira`,
  `estado` (`VISIVEL` | `OCULTA` | `REMOVIDA`), `dta_criacao`, `dta_edicao`
  (nula). Índice `(topico_uuid, dta_criacao)`.
- `forum_denuncia`: `uuid`, `mensagem_uuid` (cascata), `denunciante_uuid`,
  `dta_criacao`, `resolvida`; único `(mensagem_uuid, denunciante_uuid)`.
- `forum_bloqueio`: `rgm` único, `dta_criacao`, `bloqueado_por` (uuid do admin,
  sem chave estrangeira).

### Backend (todas as rotas exigem login; permissões no servidor)
- Leitura: `GET /forum/topicos?pagina=` (20 por vez, por atividade recente,
  com autor, respostas, `status`, `dtaUltimaAtividade`); `GET
  /forum/topicos/:uuid?pagina=` (50 mensagens por vez; mensagens ocultas ou
  removidas devolvem texto de aviso, e o admin vê o original num campo à parte).
- Escrita (aluno ativo e admin, não bloqueado): `POST /forum/topicos`
  `{ titulo, texto }`; `POST /forum/topicos/:uuid/mensagens` `{ texto }`
  (tópico fechado → 409); `PUT /forum/mensagens/:uuid` `{ texto }` (só o
  autor; marca `dta_edicao`); `DELETE /forum/mensagens/:uuid` (só o autor, com
  a regra da mensagem inicial); `POST /forum/mensagens/:uuid/denunciar`
  (repetir é aceito em silêncio). Conta arquivada ou bloqueada → 403 com
  mensagem clara.
- Limite: 6 mensagens ou tópicos novos a cada 5 minutos por pessoa (verificar
  antes do parse, consumir depois, como nas inscrições).
- Admin (`/forum/admin`): `GET /denuncias` (mensagens com denúncias não
  resolvidas, com o texto original e a contagem); `POST
  /mensagens/:uuid/ocultar|restaurar` (resolve as denúncias); `POST
  /topicos/:uuid/fechar|abrir`; `DELETE /topicos/:uuid`; `GET /bloqueios`,
  `POST /bloqueios` `{ rgm }`, `DELETE /bloqueios/:rgm`.
- Foto do autor: `GET /forum/autores/:uuid/foto?tamanho=mini` (só logados;
  404 se a conta foi excluída, arquivada ou não tem foto), reaproveitando as
  cópias WebP já guardadas.
- O texto é sempre devolvido como texto; os limites de tamanho e o NUL são
  validados; títulos e mensagens são aparados.

### Frontend
- Item **Fórum** no topo público e no menu lateral. Visitante vê o convite
  para entrar; logado vê a lista de tópicos (autor com miniatura, respostas,
  última atividade), botão "Novo tópico", paginação.
- Página do tópico: mensagens em ordem, caixa de resposta, editar e apagar nas
  próprias, "Denunciar" nas dos outros, avisos de tópico fechado, de conta
  arquivada e de conta bloqueada.
- Regras de uso mostradas antes da primeira mensagem (confirmação guardada por
  pessoa no navegador).
- Admin: aba **Fórum** com denúncias (mensagem, autor exibido, contagem,
  Ocultar ou Manter), lista de tópicos com Fechar/Abrir/Excluir e bloqueios por
  RGM (bloquear, desbloquear).

## Decisões minhas (para o usuário corrigir)
- 6 mensagens a cada 5 minutos por pessoa; 50 mensagens por página de tópico.
- Mensagem ocultada aparece como "Mensagem ocultada pela moderação." para
  todos; só o admin vê o original.
- Denunciar de novo a mesma mensagem não dá erro.
- Foto do autor visível para qualquer pessoa logada (como decidido), só a
  miniatura.
- Texto das regras de uso é provisório e precisa de confirmação da equipe.
- Sem aviso por e-mail ao autor quando uma mensagem é ocultada.

## Testes (escritos antes do código)
- Sem sessão → 401 em tudo; aluno comum 403 nas rotas de admin; conta
  arquivada e bloqueada leem e recebem 403 ao escrever; admin escreve.
- Criar tópico/mensagem, ordem por atividade, paginação, tópico fechado,
  limites de tamanho e NUL, limite de mensagens por intervalo.
- Instantâneo do autor ("Maria S.", RGM nunca na resposta; o selo de admin);
  mensagens sobrevivem à exclusão da conta.
- Autor edita (marca editada) e apaga; terceiros não; regra da mensagem inicial
  com e sem respostas.
- Denúncia única por pessoa; admin oculta, restaura, fecha, abre, exclui;
  bloqueio por RGM vale mesmo se a conta for recriada.
- Privacidade: nenhuma resposta contém telefone, e-mail, curso, período ou RGM.
- Foto do autor: só logado; 404 para arquivada/excluída/sem foto.
- Frontend: build; conferência no navegador (convite, criar, responder, editar,
  apagar, denunciar, moderar, bloquear, 375 px).

## Riscos
- Moderação depende de admins olharem as denúncias; sem aviso automático.
- O texto das regras de uso e o prazo de guarda das mensagens precisam de
  confirmação da instituição antes de abrir o fórum.
