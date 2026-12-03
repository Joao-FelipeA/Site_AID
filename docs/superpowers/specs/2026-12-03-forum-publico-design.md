# Fórum público e conta de visitante — desenho

Substitui, para o fórum, o que o desenho de 01/12/2026 dizia sobre "só logados"
e sobre "sem cadastro de visitantes". O resto do fórum (tópicos, denúncias,
moderação, bloqueio, limites) continua como está no ar.

## Intenção
Qualquer pessoa pode **ler** o fórum, sem conta. Quem é de fora do projeto cria
uma **conta de visitante** entrando com o Google e pode publicar dúvidas e
responder. Alunos continuam com a conta por RGM. Existem dois tipos de conta:
**aluno** (e admin) e **visitante**.

## Decidido com o usuário (03/12/2026)
- Leitura pública do fórum (sem conta).
- Visitante entra **com Google** (e-mail já verificado, sem senha).
- Mensagens aparecem **na hora**; moderação depois (denúncia, ocultar, bloquear).
- Visitante escolhe um **nome livre (apelido)**; selos "Visitante", "Aluno",
  "Admin".
- **Foto do aluno**: aparece para todos só se o aluno marcar "foto pública";
  sem marcar, só o próprio aluno e os admins veem. Admin vê sempre.
- Visitante pode mudar o apelido e **apagar a conta e as mensagens** sozinho.
- O fórum **pode ser indexado pelo Google**.
- O usuário cria o acesso no Google Cloud com um roteiro nosso.

## Objetivos
- Ler sem conta; escrever com Google (visitante) ou RGM (aluno).
- Nenhum dado pessoal além do necessário aparece em público.
- O visitante não acessa nada fora do fórum.

## Fora do escopo
Visitante com foto, mensagens privadas, aviso por e-mail, login do aluno pelo
Google, aprovação prévia de mensagens, renderização no servidor (ver riscos).

## Antiobjetivos
- E-mail ou identificador do Google de um visitante sair em resposta pública.
- Token de visitante funcionar em qualquer rota de aluno ou de admin.
- Foto de aluno sem "foto pública" servida a quem não é o dono nem admin.
- RGM de aluno aparecer em qualquer resposta.

## Abordagem
Tabela própria `visitante`; **token JWT diferente** (campo `tipo: "visitante"`),
aceito **só** nas rotas do fórum por um middleware novo; o `autenticar` atual
passa a recusar tokens de visitante. O Google entrega um *ID token* ao
navegador; o servidor o valida (`google-auth-library`, público-alvo =
`GOOGLE_CLIENT_ID`, e-mail verificado) e emite o token próprio. Descartado:
senha própria para visitantes (spam, sem e-mail para recuperar) e misturar
visitantes em `usuario` (arriscaria permissões de aluno).

## Desenho

### Banco (migração só aditiva, `20261209000000_forum_publico`)
- `visitante`: `uuid`, `google_sub` (único), `email`, `nome` (apelido, 2–40),
  `aceitou_regras_em`, `bloqueado` (bool), `dta_criacao`, `dta_ultimo_acesso`.
- `usuario`: `foto_publica` (bool, padrão `false`) e `nome_exibicao` (texto,
  nulo; apelido opcional do aluno para o fórum).
- `forum_mensagem`: `autor_visitante_uuid` (FK `ON DELETE SET NULL`, nulo),
  `autor_tipo` (`ALUNO` | `ADMIN` | `VISITANTE`, padrão `ALUNO`; mensagens
  antigas viram `ALUNO` ou `ADMIN` conforme `autor_admin`); `autor_rgm` passa
  a aceitar nulo (visitante não tem RGM).

### Backend
- **Leitura pública** (sem login, com limite de 120 requisições/min por IP e
  `Cache-Control: public, max-age=60` nas listas): `GET /forum/topicos`,
  `GET /forum/topicos/:uuid`, `GET /forum/sitemap.xml`. Sem sessão não há
  `minha` nem `textoOriginal`.
- **Foto do autor** `GET /forum/autores/:uuid/foto`: serve a miniatura se
  `foto_publica` **ou** quem pede é o dono ou admin; senão 404 idêntico aos
  demais 404; público: `public, max-age=300`; com sessão: `private` +
  `Vary: Authorization`. Visitante não tem foto (círculo com a inicial).
- **Login Google**: `POST /auth/google { credential, aceitoRegras }`; valida o
  ID token, exige e-mail verificado, cria ou atualiza o visitante (apelido
  inicial = primeiro nome do Google), exige `aceitoRegras` na 1ª vez, recusa
  visitante bloqueado, responde `{ token, visitante: { uuid, nome } }` com JWT
  `tipo: "visitante"` (8 h). Limite de 20 por hora por IP. Sem
  `GOOGLE_CLIENT_ID` configurado, responde 503 e o botão não aparece.
- **Conta**: `GET /visitante/me`, `PUT /visitante/me { nome }`,
  `DELETE /visitante/me` (apaga a conta; as mensagens do visitante: texto
  apagado e autor removido; tópico sem outras mensagens é excluído).
- **Escrita no fórum** aceita aluno/admin (como hoje) **ou** visitante
  (middleware `autenticarForum`); visitante bloqueado → 403 "Voce nao pode
  escrever no forum."; limite de criação do visitante: 4 a cada 5 minutos e 20
  por dia; editar e apagar só o que é seu; denunciar permitido.
- **Moderação**: "Bloquear autor" funciona para visitante (bloqueia a conta);
  `GET /forum/admin/visitantes` (nome, e-mail, criação, bloqueado, mensagens),
  `POST /forum/admin/visitantes/:uuid/bloquear|desbloquear` e `DELETE
  /forum/admin/visitantes/:uuid`. O e-mail só aparece para admin.
- **Aluno**: `PUT /usuarios/me/foto-publica { publica }`; `PUT /usuarios/me`
  aceita `nomeExibicao`; admin vê a foto de qualquer aluno em
  `GET /usuarios/:uuid/foto` (miniatura ou perfil) e na lista de usuários. O
  nome do aluno no fórum passa a ser `nome_exibicao` se existir, senão
  "Maria S." (instantâneo, vale para mensagens novas).
- **Indexação**: `robots.txt` liberando `/forum`; sitemap de até 1.000 tópicos
  recentes; título e descrição da página por tópico (feitos no navegador).

### Frontend
- Botão "Entrar com Google" (Google Identity Services) na página do fórum e no
  topo; modal na 1ª entrada com as regras e o aviso de privacidade e uma
  caixa "Li e aceito"; menu do visitante (apelido, "Minha conta", Sair) no
  lugar do menu de aluno; página "Minha conta" (apelido, apagar conta e
  mensagens, com confirmação).
- Fórum: leitura sem login; convite para entrar só ao tentar escrever; selos
  Aluno/Admin/Visitante; foto só quando pública.
- "Meu perfil" do aluno: caixa "Mostrar minha foto no fórum (pública)" e campo
  "Nome no fórum".
- Admin: aba **Fórum** ganha a lista de visitantes (bloquear, desbloquear,
  excluir); a lista de usuários mostra a miniatura de quem tem foto.
- Página `/privacidade` (texto provisório) usada pelo Google e pelo modal.

## Decisões minhas (para o usuário corrigir)
- Visitante sem foto e sem outro dado além de Google ID, e-mail e apelido.
- Limites: leitura 120/min por IP; login Google 20/h por IP; visitante 4 a
  cada 5 min e 20 por dia.
- Sessão do visitante de 8 horas.
- Visitante nunca vira aluno, e não há login do aluno pelo Google.
- O nome do aluno no fórum pode ser trocado por um apelido (`nome_exibicao`),
  porque o nome real em público e indexado expõe mais, principalmente menores.

## Testes (antes do código)
- Leitura sem login sem `minha`, `textoOriginal`, e-mail ou RGM; limite de IP.
- ID token do Google: válido, expirado, público-alvo errado, e-mail não
  verificado → 401; sem `GOOGLE_CLIENT_ID` → 503; visitante bloqueado → 403.
- Token de visitante recusado por **todas** as rotas de aluno e de admin e
  aceito só nas rotas do fórum; token de aluno continua valendo.
- Visitante cria, responde, edita, apaga, denuncia; limites; não edita
  mensagem de outro; apagar a conta apaga as mensagens e o tópico solitário.
- Foto: pública só com `foto_publica`; dono e admin sempre; 404 igual nos demais
  casos; cabeçalhos de cache por caso; desmarcar torna a foto não pública.
- Moderação: bloquear autor visitante; lista de visitantes só para admin; e-mail
  nunca em rotas públicas.
- Migração só aditiva; mensagens antigas ganham `autor_tipo` certo.
- Sitemap e `robots.txt`; frontend: build e conferência no navegador.

## Riscos e pendências do usuário
- **Indexação em SPA**: o site é renderizado no navegador. O Google consegue ler
  páginas assim, mas com atraso e menos fidelidade; o sitemap ajuda. Indexação
  confiável pediria renderização no servidor (projeto à parte).
- **LGPD**: nome (e apelido) de alunos e visitantes, possivelmente de menores,
  fica público e indexado; precisa do texto de privacidade e das regras
  aprovados pela instituição, da política de idade (o Google exige idade
  mínima para contas) e do prazo de guarda.
- O Google exige tela de consentimento com **URL de política de privacidade**
  (`/privacidade`) e do **domínio** do site cadastrado.
- Mais exposição = mais moderação: sem aviso automático de denúncias, alguém
  precisa conferir a fila com frequência.
- Variáveis novas: `GOOGLE_CLIENT_ID` no Render e `VITE_GOOGLE_CLIENT_ID` no
  Vercel; sem elas, tudo continua funcionando e o botão fica escondido.
