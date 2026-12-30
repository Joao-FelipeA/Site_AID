# Guia do administrador

[← Voltar ao README](../README.md)

- [Usuários e senhas](#usuários-e-senhas)
- [Turma nova pelas planilhas](#turma-nova-pelas-planilhas)
- [Inscrições (Quero participar)](#inscrições-quero-participar)
- [Importar do Google Sheets e encerrar a turma](#importar-do-google-sheets-e-encerrar-a-turma)
- [Presença por QR code](#presença-por-qr-code)
- [Materiais para os alunos](#materiais-para-os-alunos)
- [Notícias e doações](#notícias-e-doações)
- [Fórum e visitantes](#fórum-e-visitantes)
- [Planejamento pedagógico](#planejamento-pedagógico)
- [Meu perfil e foto](#meu-perfil-e-foto)

## Usuários e senhas

Em **Usuários** dá para criar, editar, remover, arquivar e reativar contas. A
tela filtra Ativos, Arquivados e Todos.

- **Esqueceu a senha:** a pessoa usa "Esqueci minha senha" na tela de login; o
  pedido aparece na lista de usuários e o admin abre **Ações** na linha da pessoa e clica em **Resetar senha**. A
  senha inicial aparece na tela.
- **Senha inicial:** para alunos, as 3 primeiras letras do nome (minúsculas), "@"
  e os 4 últimos dígitos do RGM; para administradores, uma sorteada. Como a dos
  alunos é previsível, o primeiro acesso pede também o **telefone cadastrado**
  (ou o e-mail, se não houver telefone). Conta sem nenhum dos dois entra só com a
  senha: preencha o telefone em **Editar**.
- **Recuperar pelo Google:** o aluno pode vincular a conta Google em **Meu
  perfil** (pede a senha atual) e, se esquecer a senha, criar outra sozinho na
  tela de login. Só vale para quem vinculou **antes**, e não vale para
  administradores. **Resetar senha** desfaz o vínculo.
- **Tenha pelo menos dois administradores ativos.** Se o único perder o acesso,
  ninguém consegue redefinir a senha dele pelo site (a tela avisa).
- Contas antigas que nunca trocaram a senha continuam com a que receberam.
- **Conta arquivada** ainda entra (perfil e histórico), mas não tem vaga, não
  marca presença e fica fora das listas e exportações.

## Turma nova pelas planilhas

Aba **Turma** (`/admin?aba=turma`). Monta a turma a partir da planilha `.xlsx`
de candidatos da instituição. A presença na imersão vem do check-in por QR code
(ou de uma segunda planilha, com quem compareceu). A seleção fica salva no
servidor (pode fechar a página e voltar), uma por vez.

1. **Candidatos:** envie o `.xlsx`. A tela mostra quantos foram lidos e as
   linhas que ficaram de fora.
2. **Imersão (presença):** use o [check-in](#check-in-da-imersão) ou envie a
   lista de quem compareceu (cruzada pelo RGM). Quem só está na lista entra com a
   marca **Só na reunião**. Enviar a lista depois do check-in (ou de novo) pede
   confirmação, porque substitui as presenças já registradas.
3. **Presença e dias:** corrija a presença e marque, para cada presente, a 1ª e a
   2ª opção de dia e, se quiser, robótica. Cada mudança é salva na hora; se
   falhar, o aviso aparece na própria pessoa. Há busca por nome ou RGM e filtros.
   As vagas contam também os alunos já ativos.
4. **Distribuir:** preenche o dia final e a vaga de robótica só onde estiver
   vazio. Quem ficar **A decidir** é resolvido à mão. Para redistribuir alguém,
   volte o campo para "A decidir".
5. **Confirmar:** mostra quantas contas serão criadas, reativadas e atualizadas
   e quem será ignorado (RGM de administrador ou ambíguo). Conta ativa mantém a
   senha e recebe os dias novos; sem robótica marcada, a robótica dela não muda
   (para tirar, use a aba Usuários). Ao concluir, os dados de quem não virou
   aluno são apagados.
6. **Entregar o acesso:** por pessoa, **WhatsApp**, **E-mail** (abre o programa
   de e-mail do computador) e **Copiar**, além de "Baixar lista de senhas".

> **As senhas aparecem só nessa janela.** O site não envia nada sozinho. Os links
> levam a senha na mensagem e podem ficar no histórico do navegador.

### Check-in da imersão

1. Crie o grupo no WhatsApp e copie o link de convite
   (`https://chat.whatsapp.com/...`).
2. No passo 2 da aba Turma, cole o link e clique em **Abrir check-in**. O telão
   abre em outra aba (se o navegador bloquear, use o link **Telão**). Projete-o.
3. Cada pessoa escaneia o QR, informa o RGM, confere o nome abreviado, escolhe
   as duas opções de dia e a robótica, e recebe o link do grupo. Depois de
   escanear, há 5 minutos para preencher.
4. Ao final, clique em **Encerrar check-in**. Só depois dá para confirmar a turma.

Quem confirmou aparece presente, com os dias e a marca **Check-in**; tudo pode ser
corrigido à mão. RGM fora da planilha, ou já confirmado em outro aparelho, vê o
aviso para procurar a equipe.

> O check-in confia no RGM: quem souber o RGM de um colega ausente consegue
> confirmar por ele estando na sala. Confira o total com quem está presente e não
> compartilhe fotos do telão.

**Cuidados com a planilha**

- Só a **primeira aba visível** é lida, com os nomes das colunas na linha 1.
  `Nome` e `RGM` são obrigatórias; `Telefone`, `Email`, `Curso` e `Periodo` são
  opcionais.
- **Formate a coluna RGM como texto** antes de digitar, para não perder zeros à
  esquerda nem virar notação científica.
- **Células mescladas** só preenchem a primeira linha do bloco: desfaça a
  mesclagem e repita o valor em cada linha.
- Até 5 MB e 1.000 linhas.

## Inscrições (Quero participar)

Quem quer participar abre `/quero-participar`, sem login, e informa nome, RGM,
telefone, e-mail, curso, período, duas opções de dia e, se quiser, robótica. A
resposta é sempre neutra: não revela se o RGM já existe.

- **Abrir e fechar:** aba **Inscrições** (`/admin?aba=inscricoes`).
- **Aprovar:** marque as pendentes e aprove em lote. Cada aprovada vira uma conta
  com senha temporária, com dia e robótica distribuídos pela ocupação atual.
  Conta ativa com o mesmo RGM é ignorada; conta arquivada é reativada (vale a
  senha de antes); sem vaga, continua pendente.
- **WhatsApp:** na janela de resultado, cada pessoa tem **Abrir WhatsApp** e
  **Copiar mensagem**, e há "Baixar lista de senhas" (CSV). Telefone com menos de
  10 dígitos desabilita o WhatsApp. **A senha aparece só naquela janela.** O link
  fica no histórico do navegador: não use um computador compartilhado.
- **Limites:** 30 envios por hora por IP (a rede do campus divide o mesmo IP) e
  500 inscrições pendentes.
- **Retenção:** aprovadas e recusadas são apagadas após 90 dias. Pendentes ficam
  até serem respondidas.

## Importar do Google Sheets e encerrar a turma

**Importar Planilha** lê uma planilha **pública**: cole o link ou o ID no painel.

Colunas, nesta ordem:

```
Nome | RGM | Dia1 | Dia2 | InteresseRobotica | HorarioRobotica | Telefone | Email | Curso | Periodo
```

Da 5ª em diante são opcionais. Sem "sim" em `InteresseRobotica`, a pessoa é
importada sem robótica.

A importação **não apaga ninguém** e tem dois passos: a **prévia** e a aplicação.

- O RGM identifica a pessoa. Quem já existe é atualizado: nome e dia vêm da
  planilha; telefone, e-mail, curso e período só preenchem o que está vazio; o
  horário de robótica é limpo se a célula estiver vazia ou inválida.
- Quem estava arquivado é reativado. Quem não está na planilha é **arquivado**
  (dá para marcar "Manter ativa").
- A prévia avisa quem vai ficar sem robótica.
- Há a opção "Zerar a frequência (início de semestre)".
- Contas novas recebem senha temporária, numa lista que o admin baixa em CSV.

**Encerrar turma** arquiva todos os alunos de uma vez (administradores não são
afetados). As faltas recomeçam do zero na reativação, na troca de dia e ao zerar
a frequência.

A exportação de doações e de frequência para planilhas privadas é opcional e
precisa de uma conta de serviço do Google. Detalhes no
[README do backend](../backend/README.md#google-sheets).

## Presença por QR code

1. Na aula (ou no horário de robótica), clique em **Abrir chamada**. O telão abre
   numa nova aba, para projetar na sala.
2. O QR muda a cada 20 segundos, e cada código vale de 20 a 40 segundos. Um link
   repassado a quem está fora já chega vencido.
3. O aluno escaneia, entra se precisar, e a presença é confirmada sozinha.
4. Encerre pelo telão ou por **Ações → Encerrar chamada**. Finalizar a aula também
   encerra, calcula quem veio e quem faltou e soma a frequência.

**Limite conhecido:** quem está na sala pode mandar uma foto da tela a um colega
dentro desses segundos. Se virar problema, o próximo passo é checar Wi-Fi ou
localização.

## Materiais para os alunos

Em **Planejamento > Materiais**, marque **Visível para alunos** no que quiser
entregar. Nada aparece sem essa marca.

- O aluno vê em **Materiais**, no menu, agrupado por módulo, com Ver e Baixar.
- Precisa ter arquivo. Material sem módulo usa o da aula ligada a ele; sem
  nenhum, fica em "Gerais".
- Acessam alunos ativos (com a senha temporária já trocada) e administradores.
- Coordenadores usam conta de administrador.
- Se a tela avisar que os arquivos estão no **disco do servidor**, configure o
  armazenamento antes ([guia de publicação](publicacao.md)).

## Notícias e doações

- **Notícias:** rascunho não aparece no site. Cada uma pode ter uma imagem PNG,
  JPG ou WebP de até 5 MB; o texto é exibido como texto puro. A página inicial
  mostra 10 por página.
- **Doações:** qualquer pessoa registra, sem conta (telefone obrigatório, e-mail
  opcional). Cada material vira um registro próprio.
  O doador pode anexar até 3 fotos (opcional); só administradores as veem, na
  aba Doações, onde dá para abrir ou remover cada uma.

## Fórum e visitantes

Qualquer pessoa lê. Escrevem alunos com conta ativa, administradores e
visitantes que entraram com o Google, desde que não estejam bloqueados. Cada
mensagem mostra o selo Aluno, Admin ou Visitante.

- Cada um pode criar tópico, responder, editar e apagar as próprias mensagens e
  denunciar as dos outros. Conta arquivada ou bloqueada continua lendo e pode
  apagar o que é seu, mas não escreve nem denuncia.
- **Moderação:** aba **Fórum** (`/admin?aba=forum`). O menu mostra quantas
  denúncias estão abertas. Para cada uma: Ocultar, Manter ou Bloquear autor.
  Também dá para fechar, abrir e excluir tópicos, remover mensagens (apaga o
  texto para sempre) e restaurar o que foi ocultado.
- **Organização:** na mesma aba, **Fixar** põe o tópico no topo da lista e a
  caixa ao lado muda a categoria (Dúvidas de hardware, Programas e sistemas,
  Robótica, Aulas e avisos do AID ou Geral). A busca do fórum procura no título
  e nas mensagens visíveis, e diferencia acentos.
- **Bloqueio por RGM** vale mesmo se a conta for recriada, mas não alcança a conta
  de visitante: um aluno bloqueado pode abrir uma com o Google (bloqueie-a
  também).
- **Visitantes:** a aba lista apelido, e-mail (só admins veem), data e número de
  mensagens, com Bloquear, Desbloquear e Excluir. O visitante edita o apelido e
  pode apagar a conta em `/minha-conta`.
- **Privacidade:** o fórum mostra o "Nome no fórum" ou "Maria S." e a miniatura
  só se a pessoa a tornou pública. RGM, telefone, e-mail, curso e período nunca
  saem.
- **Limites:** título até 150 e mensagem até 5.000 caracteres; 6 publicações a
  cada 5 minutos por pessoa (visitante: 4 a cada 5 minutos e 20 por dia).

## Planejamento pedagógico

Área `/planejamento`, só para administradores: painel, calendário, semestres,
aulas e sequências, módulos e conteúdos, atividades, materiais, histórico,
relatórios (PDF pela impressão do navegador), turmas, datas sem aula e
exportação em JSON. Numa aula planejada, **Abrir presença desta data** cria ou
reaproveita a chamada daquele dia.

## Meu perfil e foto

Em `/perfil`, cada usuário troca a foto e edita telefone, e-mail, curso e
período (nome e RGM só aparecem).

- PNG, JPG ou WebP de até 5 MB. O servidor recria a imagem e descarta o original
  e os metadados.
- Só a própria pessoa e os administradores veem a foto, a menos que ela marque
  **Mostrar minha foto no fórum e para o público**. Desligar pode levar até 5
  minutos.
- O admin pode **Remover foto**. Ela é apagada quando a conta é arquivada ou
  excluída.

## Números do projeto

Em **Notícias**, no fim da tela, preencha computadores doados, pessoas atendidas e alunos participando e clique em **Salvar números**. Eles aparecem na página inicial. Campo vazio não aparece; com todos vazios, o bloco some.


## Antes e depois

Em **Notícias**, envie a foto de como o equipamento chegou e a de como foi entregue. Elas aparecem na página inicial. Não use foto com rosto de quem não autorizou.

## Situação das doações

Em **Doações**, escolha em cada doação: aguardando entrega, recebida, em conserto ou entregue. O filtro no alto mostra quantas há em cada uma.

## Cadastros sem contato

Em **Usuários**, escolha a situação **Sem telefone e e-mail** e complete esses cadastros em **Editar**.
