# Ordem das tarefas e leitura das colunas

Em Projetos e Onboarding, quem tem permissão de editar Tarefas pode arrastar
a alça no início da linha para encaixar a tarefa antes ou depois de outra.
A mudança vale apenas para o projeto em questão e é salva no servidor.

Também é possível clicar na alça e escolher **Mover para cima** ou **Mover
para baixo**. No teclado, use **Alt + seta para cima/baixo** com a alça focada.
O foco acompanha a tarefa após salvar ou falhar. Esc, perda de foco da janela,
cancelamento do ponteiro e soltar fora do projeto cancelam o arraste.

A ordenação não muda datas, responsáveis, status, etiquetas ou metadados.
Até a primeira ordenação manual, permanece a ordenação por prazo. Tarefas
novas aparecem após as já organizadas; tarefas removidas deixam de aparecer.
Modelos criados a partir de um projeto respeitam sua ordem manual.

O salvamento exige a versão atual da ordem e todos os IDs pertencentes ao
projeto. Se outra pessoa reorganizar ou a lista mudar, o app pede para atualizar
as tarefas. Em erro, a ordem provisória é desfeita. Não há alteração de schema:
o estado usa uma configuração própria de cada projeto em workflow_settings.

O onboarding passa a ocupar uma coluna, com cabeçalho e rolagem horizontal
na própria lista. Títulos, responsáveis, etiquetas e o nome do cliente podem
quebrar linha em vez de receber cortes fixos. O menu Colunas permite escolher
os campos visíveis. A descrição abre fora da área de rolagem, no painel
flutuante já utilizado pela plataforma.

Validação: testes de persistência, isolamento, versionamento, pertencimento,
origem e permissões; arraste real com mouse no navegador interno, teclado,
menu, recarga, conflito entre abas e cancelamento fora da lista. Layout
verificado em 390, 768, 1280 e 1920 pixels. O navegador interno não aplicou os
atalhos de zoom; as larguras ampliadas verificaram os breakpoints envolvidos.
Gestos com toque físico e múltiplos dedos não foram exercitados nessa sessão.
