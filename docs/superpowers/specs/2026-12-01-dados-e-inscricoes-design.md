# Dados de alunos e visitantes, inscrições e arquivamento

Situação: aprovado em 01/12/2026.

Ordem aprovada: 1) página inicial e notícias do AID; 2) dados, inscrições,
arquivamento e senhas; 3) notícias de fora; 4) fórum.

## Objetivo
Guardar dados melhores de alunos, doadores e interessados, facilitar a entrada
de pessoas novas a cada semestre e não perder dados na importação.

## Decidido por você
- Visitantes são os **doadores** e os **interessados em participar**.
- Dados novos do aluno: telefone/WhatsApp, foto, e-mail, curso e período.
- Os dados vêm da planilha e o aluno complementa.
- Foto visível **só para quem está logado**. Dados sensíveis, só para admins
  (e para a própria pessoa).
- Doadores e interessados informam nome, telefone e e-mail.
- Interessado vira aluno com **um clique do admin**.
- Quem sai fica **arquivado**: ainda acessa o site, sem a foto, e só volta a
  participar se entrar de novo.

Todo o restante abaixo é proposta minha; corrija o que não fizer sentido.

## Não faz parte
Aprovação totalmente automática, cadastro com conta para visitantes, login por
e-mail (continua por RGM), envio de e-mails e foto de doador ou interessado.

O que seria um fracasso, mesmo funcionando: telefone ou e-mail de alguém
aparecer para outro aluno, ou uma importação apagar dados sem aviso.

## Caminhos considerados
| Caminho | Troca | Resultado |
| --- | --- | --- |
| **Ampliar o cadastro atual e atualizar pelo RGM na importação** | Muda a importação, que passa a preservar a conta | **Proposto** |
| Manter o apagar e recriar, com os dados extras em outra tabela ligada ao RGM | Mexe menos na importação, mas o histórico continua sendo perdido | Descartado |
| Formulário externo (Google Forms) alimentando a planilha | Pouco código; sem foto e sem aprovação no site | Descartado |

## Dados do aluno
- Campos novos, todos opcionais: telefone, e-mail, curso, período e foto. Curso
  e período seguem o mesmo sigilo do telefone.
- A planilha ganha as colunas Telefone, Email, Curso e Periodo, no fim, para as
  planilhas atuais continuarem funcionando.
- Na importação, **o que o aluno já preencheu não é substituído**; a planilha
  completa só o que está vazio. O admin pode corrigir qualquer campo.
- O aluno edita os próprios dados em "Meu perfil" e envia a foto ali (a foto
  não vem da planilha). Nome e RGM, só o admin muda.
- Foto: PNG, JPG ou WebP, até 5 MB; o servidor gera uma cópia menor sem os
  metadados (como localização) e guarda só ela, em armazenamento privado.
- O aluno pode trocar ou apagar a foto, e é avisado de quem a vê.

## Importação e arquivamento
- A importação deixa de apagar os alunos. Pelo RGM: quem continua é
  **atualizado**, quem é novo é **criado** e quem voltou é **reativado**.
  Senha, foto, histórico de presença são mantidos para quem continua.
- Antes de gravar, o admin vê uma **prévia**: quem será criado, atualizado,
  reativado e arquivado. Pode desmarcar alguém da lista de arquivamento (por
  exemplo, quem foi aprovado pelo site e ainda não está na planilha).
- A frequência é uma contagem por semestre: zera para todos no início de um
  semestre novo, por uma opção marcada na prévia. O histórico de presenças fica.
- Dias de aula e robótica são redistribuídos entre os ativos.
- **Arquivado:** entra no site, vê e edita o próprio perfil e histórico. Não
  ocupa vaga, não marca presença, não entra na planilha de frequência e não
  escreve no fórum (pode ler). A foto é apagada. Telefone e e-mail ficam, só
  para admins, e a pessoa pode apagá-los.
- Admin pode arquivar, reativar ou excluir de vez uma conta.

## Fim de turma
A turma da planilha atual pode ser arquivada: no ano que vem chega outra, com
alunos novos. O admin tem a ação **Encerrar turma**, que arquiva de uma vez
todos os alunos ativos (administradores não entram), depois de mostrar quantos
serão afetados e pedir confirmação. Segue as regras de arquivado descritas
acima. Quem vier na planilha nova com o mesmo RGM é reativado. Nada é
arquivado automaticamente por data.

## Interessados
- Página pública "Quero participar": nome, RGM, telefone, e-mail, curso,
  período, 2 opções de dia e, se quiser, robótica com horário.
- O admin abre e fecha as inscrições. Fechadas, a página só avisa.
- O admin vê a lista de espera por ordem de chegada, marca várias pessoas e
  **aprova de uma vez**. O sistema cria ou reativa as contas e distribui os
  dias pelas regras atuais. Quem não couber continua na espera.
- Se o RGM já tiver conta, o admin vê o aviso. Aprovar não substitui os dados
  existentes. RGM de aluno ativo não é aprovado de novo.
- Qualquer pessoa pode digitar um RGM alheio, por isso o admin confere antes de
  aprovar.
- Há limite de envios e uma inscrição pendente por RGM. O admin pode recusar e
  excluir; recusadas são apagadas depois de 90 dias.

## Doadores
O formulário passa a pedir telefone (obrigatório) e e-mail (opcional). As
doações antigas ficam como estão. Continua visível só para admins.

## Privacidade
- Cada formulário diz para que os dados servem e quem os vê.
- Telefone, e-mail, curso e período nunca saem em respostas da API para outros
  alunos; isso terá teste.
- A pessoa pode corrigir e apagar os dados opcionais; para visitantes, o pedido
  é feito pelo contato do projeto.
- A LGPD se aplica. Antes de publicar, confirmar com o responsável da
  instituição o texto do aviso, o prazo de guarda e o caso de menores.

## Restrições
Mesmas do desenho de notícias: mesma tecnologia, migrações que só acrescentam,
backup antes de publicar e testes escritos antes do código. Contas existentes
continuam ativas.

## Falta decidir
**Senha inicial.** A senha padrão é previsível, e a aprovação criaria contas
com ela. Proposta: senha temporária aleatória, que o admin baixa em uma lista
logo após aprovar ou importar e entrega à pessoa. A lista não fica guardada.

## Fica a critério de quem constrói
Organização dos arquivos, nomes de tabelas e rotas, biblioteca de imagem e os
limites numéricos não citados.
