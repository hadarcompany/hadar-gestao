# Tráfego, NPS e relacionamento (somente Hadar)

Em **Clientes → Tráfego e relacionamento**, a Hadar vê uma lista única de clientes ativos.
Ao clicar em um cliente, abre uma tela cheia com duas seções:

- **Tráfego**: status (ativo/inativo + motivo), objetivo da campanha (WhatsApp, formulário,
  site…), responsável, tabela de métricas montada por cliente, medições de terça e sexta,
  nota de qualidade (0–100) com diagnóstico, mensagem de sexta e alerta de renovação quando
  o motivo é "sem saldo" ou "falha no pagamento". Os campos antigos da conferência (verba,
  créditos, canais, temperatura dos anúncios) continuam na mesma API e histórico.
- **NPS e relacionamento**: avaliação mensal (mesma tabela `client_health_scores` da antiga
  página NPS), gráfico de evolução e campos de relacionamento (temperatura do cliente,
  observação, mapa mental, Google Meu Negócio).

A página `/nps` sai do menu da Hadar e redireciona para essa aba. Avaliar o NPS ali exige
permissão de edição em **Clientes**.

## Isolamento da Insider

- `INSTANCE_BRAND=insider`: as rotas `/api/clients/care*` respondem 404 sem tocar no banco,
  a aba continua mostrando a tabela antiga (`OperationsTable`), o menu mantém o NPS e o sino
  não gera notificações de tráfego.
- As tabelas novas só precisam existir no banco da Hadar.

## Cobrança de terça e sexta

Clientes com tráfego **ativo** precisam de medição em toda terça e sexta (fuso de operação).
São consideradas as datas das duas últimas semanas, a partir do dia em que o status começou
(`statusSince`). Pendências aparecem na lista, na tela do cliente e no sino do responsável
pelo tráfego (sem responsável: administradores). O sino também avisa quando os anúncios param
por saldo ou pagamento. A mensagem de sexta e a de renovação são geradas para copiar; nada é
enviado automaticamente.

## Análise

`lib/traffic/analysis.ts` calcula as métricas derivadas (CTR, CPC, CPM, frequência, custo por
resultado, taxas, ROAS) quando ficam em branco, compara com a meta do cliente ou com
referências de mercado e gera dicas. Exemplo: CTR/CPC bons com conversão ruim apontam para o
destino (atendimento no WhatsApp, formulário ou página), não para o criativo.

## Banco

Aplicar `prisma/migrations/20261216120000_client_traffic/migration.sql` **somente no banco da
Hadar** (SQL Editor do Supabase), antes ou logo depois do deploy. O script usa `IF NOT EXISTS`,
cria só as tabelas `client_traffic_profiles` e `client_traffic_entries`, ativa RLS e concede
acesso ao usuário de runtime. Não usar `migrate deploy`/`db push` (ver
[instâncias](client-instance-deployment.md)). Enquanto a migração não for aplicada, a aba
mostra erro ao carregar, mas o sino e o resto do sistema continuam funcionando.
