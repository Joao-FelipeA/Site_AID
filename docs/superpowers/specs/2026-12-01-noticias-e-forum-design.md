# Página inicial com notícias e fórum

Situação: aprovado em 01/12/2026.

Ordem aprovada: 1) página inicial e notícias do AID; 2) dados, inscrições,
arquivamento e senhas; 3) notícias de fora; 4) fórum.

## Objetivo
A tela inicial do site passa a ter uma área de notícias relacionadas ao AID,
com três partes: notícias do projeto, notícias de fora e um fórum.

## Decidido por você
- Ter as três partes.
- No fórum, só alunos e admins escrevem.

Todo o restante abaixo é proposta minha; corrija o que não fizer sentido.

## Não faz parte
Cadastro de visitantes, curtidas, mensagens privadas, notificações por
e-mail, upload de imagens ou anexos no fórum e cópia do texto de matérias de
outros sites.

O que seria um fracasso, mesmo funcionando: aparecer assunto sem relação com o
projeto sem alguém aprovar, ou expor dados de alunos ao público.

Os dados de alunos e visitantes têm desenho próprio:
[dados e inscrições](2026-12-01-dados-e-inscricoes-design.md). Ele deve ser
construído antes do fórum, que usa a foto do aluno (visível só para logados) e
não aceita mensagens de contas arquivadas (que podem ler). Com ele, a
importação deixa de apagar os alunos, o que substitui o que este documento diz
sobre apagar e recriar.

## Caminhos considerados
| Caminho | Troca | Resultado |
| --- | --- | --- |
| Só mural do AID | Mais simples, depende de a equipe publicar | Incluído como 1ª parte |
| Só notícias de fora | Pouco trabalho diário, pode fugir do tema | Incluído como 2ª parte, com aprovação |
| Só fórum | Mais interação, exige moderação | Incluído como 3ª parte |
| **As três, em etapas** | Mais trabalho; cada etapa é testada antes da próxima | **Escolhido** |
| Usar um fórum pronto, de terceiros | Menos código; outro login e dados fora do site | Descartado |

## Página inicial (`/`)
Hoje `/` leva ao login. Passa a ser pública, com: apresentação curta do AID,
botão "Quero doar", botão "Entrar" e as abas **Do AID**, **Pelo mundo** e
**Fórum**. Quem está logado também abre essa página por um item "Início" no
menu. Depois do login, cada pessoa continua indo para o painel de sempre.
Os links de presença por QR code não mudam.

Cada aba só aparece quando a etapa dela estiver pronta.

## Etapa 1: Do AID
- Admin cria, edita, publica, despublica e exclui notícias.
- Campos: título (obrigatório), resumo, texto simples (obrigatório), uma
  imagem opcional (PNG, JPG ou WebP, até 5 MB) com descrição.
- Público vê só as publicadas, da mais nova para a mais antiga, 10 por vez, e
  abre cada uma em `/noticias/:id`.
- O texto é exibido sem interpretar HTML.
- A imagem usa o armazenamento já existente. Só imagem de notícia publicada é
  acessível sem login; os materiais do planejamento continuam privados.

## Etapa 2: Pelo mundo
- Admin cadastra fontes que ofereçam feed (RSS ou Atom), só com `https`.
- A busca roda quando o admin clica em "Buscar novidades". Não há tarefa
  automática de hora em hora, porque não sei como o backend está hospedado.
- O que chega fica **pendente**. Só aparece depois de aprovado.
- Guarda e mostra apenas título, link, nome da fonte e data. O link abre o site
  original em outra aba.
- Link repetido não entra de novo, inclusive se já foi recusado.
- O servidor recusa endereços da rede interna, também após redirecionamento,
  e limita o tempo e o tamanho da resposta.
- Antes de ligar, eu sugiro fontes e a equipe aprova, conferindo os termos.

## Etapa 3: Fórum
**Pré-requisito:** resolver a senha padrão previsível. Ver "Falta decidir".

- Ler e escrever exige login. Visitante vê na aba apenas o convite para entrar.
- Aluno e admin criam tópicos e respondem. Só texto simples. Título até 150
  caracteres, mensagem até 5.000.
- Aparece o primeiro nome e a inicial do último sobrenome; admins têm selo.
  RGM nunca aparece.
- O autor edita e apaga o que escreveu; a edição fica marcada.
- Qualquer pessoa logada denuncia uma mensagem (uma vez por pessoa).
- Admin vê as denúncias, oculta ou restaura mensagens, fecha tópicos e bloqueia
  uma conta de escrever no fórum.
- Limite de mensagens por pessoa em um intervalo curto, contra spam.
- Regras de uso visíveis antes da primeira mensagem.
- Os tópicos aparecem pela atividade mais recente, 20 por vez.
- Se o autor apagar a mensagem inicial de um tópico que já tem respostas, o
  texto vira "mensagem removida" e as respostas ficam. Sem respostas, o tópico
  some. O admin pode excluir o tópico inteiro.
- Depois de uma nova importação, o aluno com o mesmo RGM continua sendo o
  autor das mensagens que escreveu.
- **Importação da planilha:** hoje ela apaga e recria os alunos. As mensagens
  não podem sumir junto: ficam guardadas com o nome exibido na época. Um
  bloqueio precisa valer pelo RGM, para não se perder na importação.

## Restrições
- Mesmo React, Express, Prisma e PostgreSQL; mesmo login e visual.
- Migrações só acrescentam tabelas, com backup antes de publicar.
- Permissões conferidas no servidor, com testes escritos antes do código.
- Cada etapa funciona sozinha e pode ser publicada separadamente.

## Falta decidir (não trava as etapas 1 e 2)
1. **Senha:** como entregar uma senha temporária aleatória a cada aluno. Uma
   opção é o admin baixar a lista logo após a importação e entregar
   pessoalmente.
2. **Moderação:** quem da equipe cuida das denúncias.
3. **Regras de uso:** a equipe precisa aprovar o texto. Posso fazer o rascunho.

## Fica a critério de quem constrói
Organização dos arquivos, nomes das tabelas e rotas, biblioteca para ler os
feeds e os limites numéricos não citados.
