# Carregamento de tarefas e projetos

As listagens compactas de Tarefas, Meu Trabalho e Onboarding usam uma consulta
SQL parametrizada para reunir tarefas, responsáveis, identificação do cliente,
contagens de comentários/anexos e links das imagens. A consulta seleciona
explicitamente os campos públicos; descrições, checklists, imagens base64 e
conteúdo de anexos não entram na lista. O detalhe completo continua disponível
pelos endpoints existentes.

Os filtros, a ordenação e o escopo pessoal são aplicados no banco. Usuários sem
acesso global continuam vendo apenas tarefas criadas por eles ou atribuídas a
eles, mesmo quando tentam filtrar outro responsável. Cada API continua validando
a conta atual no Supabase e lendo as permissões atuais no banco; não há cache
de sessão/permissões nem confiança em identidade enviada pelo navegador.

Projetos usa `view=board`: cabeçalhos, clientes e progresso, sem carregar todas
as tarefas dos projetos fechados. Ao expandir, um GET autenticado do projeto
carrega a lista compacta completa e a versão da ordem manual. Isso preserva a
validação de reordenação, que exige todos os IDs do projeto. Recolher e reabrir
reaproveita a lista em memória nessa página; uma atualização explícita recarrega
os projetos e as listas abertas. Falhas mostram opção de tentar novamente.
Respostas de uma geração anterior são descartadas e pedidos cancelados não
substituem a lista atual.

O perfil autenticado obtém o link do avatar na mesma leitura da conta, sem
transferir a imagem base64 e sem consultar a conta novamente em `/users/me`.

As consultas novas foram comparadas, somente em leitura, com as respostas
anteriores nas duas bases. A comparação incluiu campos das tarefas, vínculos,
metadados compactos, datas, responsáveis, imagens e ordem manual dos projetos.
Não há migração de schema nem alteração de registros durante essa validação.
Os testes automatizados cobrem autorização, filtros pessoais, injeção de SQL,
identificadores de ordenação, ausência de projeto e equivalência do progresso.

A meta de 1–2 segundos deve ser verificada por cenário e ambiente. Tempos de
consulta isolada não equivalem ao tempo completo de abertura da página; rede,
autenticação, renderização, anexos e serviços externos podem acrescentar tempo.
