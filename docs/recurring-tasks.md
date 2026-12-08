# Tarefas recorrentes

Nas duas instâncias, **Operação → Recorrências** (`/tarefas-recorrentes`) mostra uma linha por série, inclusive pausadas e encerradas. A categoria manual “Recorrentes” não determina a lista: a fonte é `workflow_task_rules.config.recurrence`. Regras que só têm lembretes ficam fora.

Busca por tarefa/cliente/pessoa e filtros por responsável e situação funcionam sem novas consultas. A lista mostra a tarefa mais recente, seus responsáveis, frequência, horário de Brasília, data final e próxima ocorrência. Para regras após conclusão sem data calculada, informa “Aguarda conclusão”. Datas vencidas e tarefas canceladas não aparecem como repetição ativa.

Editar abre o editor existente dentro da linha. Pausar/retomar usa PATCH no workflow da tarefa, altera o registro existente e preserva ocorrências anteriores. A pausa também suspende lembretes da série, conforme o worker existente. Retomar recalcula a próxima ocorrência usando o agendamento e a tarefa mais recente; séries encerradas exigem editar a data final. Nenhum worker novo ou agendamento paralelo foi criado.

A API exige sessão e permissão de leitura de tarefas, calendário ou Meu Trabalho. Acesso pessoal restringe séries/tarefas ao criador ou responsável, sem expor títulos de tarefas de terceiros. Somente o criador da regra com permissão de edição ou um gestor de tarefas pode alterar a série. PATCH usa o mesmo advisory lock do worker e verifica `updatedAt`; uma lista desatualizada não sobrescreve a frequência atual. PUT do editor também verifica a versão carregada.

O componente compartilhado `TaskLoading` informa carregamento indeterminado com ícone e texto, sem inventar percentual ou tempo restante. É usado em Tarefas, Meu Trabalho, Projetos (incluindo expansão), Onboarding, histórico e transições entre páginas. Respeita redução de movimento e anuncia o estado a leitores de tela.

Validação: testes de isolamento, regras sem duplicidade, exclusão de lembretes, pausa sem sobrescrever configuração e versões concorrentes; suíte de cálculos semanal/mensal/após conclusão; build de produção; interação visual em fixture isolada com dados fictícios (busca, filtros, edição, pausa/retomada e celular).

A coluna Próxima ocorrência considera a tarefa futura já criada (incluindo a primeira tarefa da série), além da próxima data de criação do worker. Por exemplo, primeira tarefa em 10/12 às 08h e cursor de criação em 15/12 mostram 10/12, com indicação “Tarefa já criada” e criação seguinte em 15/12. A leitura não altera o cursor nem gera tarefas. O editor nomeia esse cursor como “Próxima nova tarefa prevista”.
