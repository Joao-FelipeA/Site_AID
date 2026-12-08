# Seleção de turma pelas planilhas da instituição — desenho

## Intenção
A instituição manda um Excel com os candidatos (nome, RGM e outros dados). Há
uma reunião; quem não vai é eliminado, e uma segunda planilha traz quem
compareceu. A equipe marca os dias de cada um, o site distribui respeitando os
limites, e o acesso é entregue por WhatsApp ou e-mail. Quem é de fora usa o
fórum com o Google (já existe).

## Decidido com o usuário (08/12/2026)
- Duas planilhas em **arquivo Excel (.xlsx)**: a de candidatos e a da reunião.
- **A equipe** marca os dias de cada pessoa.
- Aulas de **segunda a quinta**, até **15** por dia; 2 opções por pessoa: se a
  1ª encher, vai para a 2ª.
- Se as duas estiverem cheias, **o admin decide** (pode passar do limite).
- Robótica: **sexta, às 15h**, turma de **8**.
- Entrega do acesso: **WhatsApp** e **e-mail**, por botão que abre a mensagem
  pronta (o site não envia sozinho).
- Alunos do semestre anterior não são mexidos aqui: quem encerra é o
  "Encerrar turma"; quem repete volta pela planilha nova (reativado pelo RGM).

## Fora do escopo
Envio automático de e-mail, leitura de Google Sheets nesta tela (a importação
atual continua existindo), presença da reunião por QR.

## Antiobjetivos
- Criar conta para quem faltou à reunião.
- Apagar ou alterar a conta de quem já está ativo sem a equipe ver.
- Guardar para sempre os dados de quem foi eliminado.

## Abordagem
Uma **seleção de turma** salva no banco (rascunho que sobrevive a recarregar a
página, porque a equipe preenche os dias aos poucos), com os candidatos numa
tabela própria, separada de `usuario`; as contas só nascem na confirmação.
Descartado: importar direto como hoje (criaria conta antes da reunião) e fazer
tudo no navegador sem salvar (perderia o preenchimento).

## Desenho

### Passo a passo (nova aba "Turma" no painel admin)
1. **Candidatos:** enviar o `.xlsx`. O site mostra quantos leu e as linhas com
   problema (sem nome ou RGM, RGM repetido).
2. **Reunião:** enviar o segundo `.xlsx`. O cruzamento é pelo **RGM**:
   presentes, faltaram (ficam de fora) e quem está só na segunda lista (entra
   como candidato, com aviso). A equipe pode corrigir à mão (marcar ou
   desmarcar presença).
3. **Dias:** para cada presente, 1ª e 2ª opção (segunda a quinta) e, se
   quiser, robótica. A tela mostra as vagas de cada dia em tempo real,
   contando também os alunos já ativos.
4. **Distribuir:** na ordem da planilha, 1ª opção até 15, senão a 2ª; se as
   duas estiverem cheias, a pessoa fica **"a decidir"** e o admin escolhe o
   dia, com aviso de quanto passa do limite. Robótica: até 8 às 15h; excedente
   "a decidir" do mesmo jeito.
5. **Confirmar:** cria as contas novas com senha temporária e reativa quem já
   tinha conta arquivada (mantendo a senha). Conta ativa não é recriada: só
   recebe os dias novos, e a tela avisa antes.
6. **Entregar acesso:** por pessoa, botões **WhatsApp**, **E-mail** (abre o
   programa de e-mail com assunto e texto) e **Copiar**; e a lista de senhas
   em arquivo. As senhas aparecem só nessa hora.

### Planilha
Colunas reconhecidas pelo **nome do cabeçalho** (sem diferenciar maiúsculas e
acentos): Nome e RGM obrigatórias; Telefone, Email, Curso e Periodo opcionais.
Até 5 MB e 1.000 linhas. Fórmulas são lidas pelo valor.

### Privacidade
Só admins veem os candidatos. Ao concluir ou descartar a seleção, os dados de
quem não virou aluno são apagados.

## Decisões minhas (para o usuário corrigir)
- Uma seleção aberta por vez.
- Robótica passa a oferecer **só as 15h** em todo o site (cadastro, inscrições e
  esta tela) com limite **8**; dados antigos de outros horários continuam.
- Quem está ativo e vem na planilha mantém a conta e recebe os novos dias.
- Dados dos eliminados são apagados ao concluir.
- A importação por Google Sheets e o "Quero participar" continuam como estão.

## Testes
Leitura do .xlsx (cabeçalhos, acentos, linhas ruins, arquivo que não é Excel,
grande demais); cruzamento pelo RGM; distribuição 15/8, "a decidir" e escolha
do admin; confirmação cria, reativa e atualiza sem apagar; só admin; limpeza
dos dados ao concluir; conferência no navegador.
