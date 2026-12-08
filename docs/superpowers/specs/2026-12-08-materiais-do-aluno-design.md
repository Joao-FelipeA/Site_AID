# Materiais para o aluno — desenho

Data: 08/12/2026

## Para quê

Hoje os materiais ficam no Planejamento pedagógico, que só administradores
acessam. O aluno precisa de uma **biblioteca por módulo** para ver e baixar o que
a equipe decidir entregar.

## Objetivos

- O administrador escolhe, material por material, o que o aluno vê.
- O aluno encontra os materiais agrupados por módulo, quando quiser.

**Fora desta etapa:** links (vídeos, sites), aviso de material novo, escolha por
turma ou por dia.

**Perfis:** coordenador e administrador têm a mesma função. Os coordenadores usam
conta de administrador; não há perfil novo.

**Seria uma falha:** o aluno ver ou baixar algo que não foi liberado, ou qualquer
outro dado do planejamento (objetivos, roteiro, observações, etiquetas).

## Caminhos considerados

1. **Liberar material por material** (escolhido). Reaproveita o cadastro atual;
   nada aparece sem decisão. Custa um clique por material.
2. Liberar o módulo inteiro. Menos cliques, mas um gabarito colocado no módulo
   vazaria sem ninguém perceber.
3. Biblioteca separada. Isola o público do interno, mas exige enviar o arquivo
   duas vezes e manter mais telas.

## Como funciona

### Administrador (Planejamento > Materiais)

- O formulário ganha **"Visível para alunos"**, desligado por padrão.
- A lista marca quais estão visíveis.
- Os materiais já cadastrados continuam escondidos.

### Aluno (novo item "Materiais" no menu, `/materiais`)

```
Materiais
─────────────────────────────
▸ Informática básica      (3)
▾ Internet e segurança    (2)
    Golpes comuns.pdf     [Ver] [Baixar]
    Criando senhas.pptx          [Baixar]
```

- Cada item mostra nome, descrição, tipo e tamanho. **Ver** aparece só para
  formatos que o navegador abre, como já acontece no Planejamento.
- Só aparecem módulos com algo liberado, na ordem dos módulos.
- Sem nada liberado: "Ainda não há materiais disponíveis."

### Quem acessa

- Aluno **ativo** que já trocou a senha temporária. Vê todos os módulos.
- Administrador também acessa a página, para conferir o que o aluno vê.
- Conta arquivada, visitante e quem não entrou: sem acesso.

### Regras no servidor

- Campo novo no material: visível para alunos, falso por padrão (migração que só
  acrescenta).
- Rotas novas, separadas das do planejamento (que continuam só de admin): uma
  lista os materiais liberados e outra entrega o arquivo.
- A lista devolve só o necessário para a tela.
- Pedir o arquivo de um material escondido ou inexistente dá a mesma resposta
  (404). Esconder um material vale na hora.

## Decisões minhas (confira)

- Material sem módulo usa o módulo da aula ligada a ele; sem nenhum, vai para
  **"Gerais"**, no fim da lista.
- Só aparece material **com arquivo**; marcar um sem arquivo não o mostra, e o
  formulário avisa.
- Substituir o arquivo de um material visível mantém a visibilidade.

## Antes de publicar

- Conferir no Render se o armazenamento do Supabase está configurado
  (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET`). Sem ele, os
  arquivos podem sumir a cada publicação.
- Fazer backup do banco, por causa da migração.

## A cargo de quem implementar

Nomes das rotas e do campo, organização dos componentes e testes (que precisam
cobrir cada tipo de acesso negado acima).
