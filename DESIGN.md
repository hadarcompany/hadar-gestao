---
name: Navy App
description: Sistema visual Navy App das operações Hadar e Insider.
colors:
  violeta-navy: "#6C3CF5"
  violeta-hover: "#5A2BE0"
  lilas: "#A98BFF"
  lilas-hover: "#C9B8FF"
  nevoa: "#EEE8FF"
  papel: "#F7F5FB"
  noite: "#1B1040"
  abismo: "#0E0820"
  surface-light: "#FFFFFF"
  surface-dark: "#1B1330"
  foreground-dark: "#F6F2FF"
  muted-light: "#5B5378"
  muted-dark: "#C7BED8"
  edge-light: "#E4DEF5"
  edge-dark: "#3A2C55"
  control-light: "#CFC6E2"
  control-dark: "#54436F"
  sidebar-hover: "#2C1D63"
  sidebar-text: "#CFC6F2"
  sidebar-rule: "#3A2A7A"
  well-dark: "#23193B"
  active-dark: "#2D1B53"
  coral-light: "#C9243A"
  coral-dark: "#FF9CAC"
  mint-light: "#127A58"
  mint-dark: "#71E0B8"
typography:
  headline:
    fontFamily: "Outfit, Inter, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: "1.2"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Outfit, Inter, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: "24px"
  section:
    fontFamily: "Outfit, Inter, sans-serif"
    fontSize: "21px"
    fontWeight: 600
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "21px"
  control:
    fontFamily: "Inter, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  control-compact:
    fontFamily: "Inter, sans-serif"
    fontSize: "13px"
    fontWeight: 400
  label:
    fontFamily: "Inter, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  control: "12px"
  panel: "18px"
  modal: "24px"
  full: "9999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  7: "28px"
  8: "32px"
  9: "36px"
components:
  button-primary:
    backgroundColor: "{colors.violeta-navy}"
    textColor: "{colors.surface-light}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
    height: "42px"
  button-primary-hover:
    backgroundColor: "{colors.violeta-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.noite}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
    height: "42px"
  field-social:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.noite}"
    rounded: "{rounded.lg}"
    padding: "8px 10px"
  nav-active:
    backgroundColor: "{colors.violeta-navy}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
    height: "42px"
  card-social:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.xl}"
    padding: "20px"
  panel-dashboard:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.panel}"
  task-status:
    typography: "{typography.label}"
    rounded: "99px"
    padding: "5px 10px"
  modal-app:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.modal}"
  badge-default:
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
---

# Design System: Navy App

## Overview

**Creative North Star: "Navegar a operação da agência"**

Navy App é a identidade aprovada para as operações Hadar e Insider: uma carta náutica para acompanhar tarefas, clientes e financeiro. O veleiro oficial, o logotipo monolinha e o detalhe lilás dão reconhecimento à marca; a interface preserva a arquitetura e os fluxos existentes, aplicando a forma do manual aos controles, painéis, navegação e status.

A navegação escura ancora a tela. A área de trabalho alterna entre papel claro e abismo, com superfícies distintas, texto legível e violeta nas ações. O claro é o padrão; uma escolha explícita salva de tema tem prioridade. O feixe de luz oficial aparece na apresentação do login; ele não substitui as superfícies de leitura das listas.

**Key Characteristics:**

- Veleiro e logotipo oficiais, sem redesenho tipográfico.
- Navegação escura e área de trabalho em dois temas.
- Outfit nos títulos; Inter na operação.
- Controles arredondados, grupos amplos e status com ponto semântico.
- Violeta para ação e seleção; cores semânticas para estados.
- Carregamento visível com marca, sem progresso fictício.

Esta documentação descreve os valores implementados em `app/globals.css`, `app/navy-interface.css`, `tailwind.config.ts`, `components/dashboard/navy-dashboard.tsx`, `components/brand/`, `components/sidebar.tsx`, `components/tasks/`, `components/ui/modal.tsx`, `app/login/page.tsx` e `app/(authenticated)/publicacoes/social.module.css`, conferidos com capturas de `.impeccable/review/navy-modern/`. O refinamento operacional usa `app/navy-interface.css`, carregado após o CSS global; a cascata e o escopo Hadar continuam relevantes. O manual e os SVGs oficiais estão em `C:/Users/alexa/Desktop/Navy app/Brand`. As restrições duráveis de produto estão em `PRODUCT.md`.

## Colors

Uma família violeta organiza marca, seleção e superfícies; os tokens do frontmatter são normativos. Os pares claro/escuro são aplicações implementadas, não paletas intercambiáveis.

### Primary

- **Violeta Navy** (`violeta-navy`): botão principal, item de menu atual e foco claro. O botão de login usa `violeta-hover` no hover.
- **Lilás** (`lilas`): detalhes oficiais e legibilidade do acento no tema escuro; `lilas-hover` aparece em links escuros no hover.
- **Névoa** (`nevoa`): fundos de seleção e destaques suaves no claro.

### Neutral

- **Papel** (`papel`): canvas claro; no manual a mesma cor aparece também como Vela.
- **Noite** (`noite`): texto principal claro e navegação lateral em ambos os temas.
- **Abismo** (`abismo`): canvas e topbar escuros.
- **Superfícies** (`surface-light`, `surface-dark`): branco no claro, camada elevada em relação ao canvas no escuro.
- **Texto escuro** (`foreground-dark`, `muted-dark`): texto principal e secundário sobre superfícies escuras. No claro, `muted-light` acompanha o texto Noite.
- **Bordas e controles** (`edge-light`, `edge-dark`, `control-light`, `control-dark`): separação entre grupos, campos e botões secundários.
- **Navegação** (`sidebar-text`, `sidebar-rule`, `sidebar-hover`): texto, divisórias e hover próprios da barra lateral.
- **Camadas escuras** (`well-dark`, `active-dark`): poços de conteúdo e seleção suave, reutilizados no dashboard.
- **Coral e menta** (`coral-light`, `coral-dark`, `mint-light`, `mint-dark`): texto de atraso/erro e feedback positivo do dashboard, adaptado ao contraste de cada tema. Os pequenos pontos de resumo usam as cores vivas oficiais; o texto usa os pares de contraste.

**The Instance Rule.** As duas operações usam a apresentação Navy sob `html[data-brand="hadar"]`. O identificador visual é separado do identificador técnico da instância: `instanceBrand()` e `useInstance()` preservam Hadar/Insider, suas permissões, serviços e integrações. A extensão à Insider foi autorizada em 9 de dezembro de 2026.

**The Action Rule.** Usar violeta para ação e seleção. Preservar a distinção entre marca e estados de sucesso, alerta e erro; seus pares de contraste estão nos tokens semânticos de `app/globals.css` e nos estados de tarefa de `app/navy-interface.css`.

As escalas `--gray-*` são neutros violetas que mudam por tema; não são o cinza padrão do Tailwind. `--brand-accent` e `--brand-accent-dark` armazenam canais RGB para suportar opacidade. Os tokens `--social-*` cobrem texto, controles, superfícies e estados do módulo de publicações, preservando seus fallbacks para outras instâncias.

As rampas OKLCH do sidecar são amostras calculadas para o painel de documentação. Não são uma escala implementada nem autorizam novos valores no aplicativo; as cores canônicas continuam no frontmatter e no código.

## Typography

**Display Font:** Outfit, com Inter e sans-serif como fallback.
**Body Font:** Inter, com sans-serif como fallback.

Outfit retoma a geometria arredondada da marca em títulos, sem tentar reproduzir o logotipo. Inter sustenta formulários, tabelas, navegação e texto operacional. Ambas são carregadas por `next/font/google` em `app/layout.tsx`; Outfit é aplicado aos elementos h1–h3 sob a apresentação Navy nas duas operações.

### Hierarchy

- **Headline:** títulos do conteúdo autenticado em (28px), peso (600) e entrelinha (1.2); o seletor mais específico do shell reduz títulos aninhados para (26px) em até (767px). Login e publicações conservam seus tamanhos locais.
- **Section:** títulos de seção do dashboard, reduzidos para (20px) no celular. Seus títulos de painel usam (17px), peso (500) e entrelinha (1.25).
- **Title:** h2 de seções operacionais.
- **Body:** texto de trabalho e descrições; publicações usa entrelinha (1.5). Classes de interface `text-sm` usam entrelinha própria (20px).
- **Control:** ações do dashboard; o papel `control-compact` registra a variante de publicações, de peso regular.
- **Label:** metadados, selos e rótulos compactos. O login Navy usa rótulos em frase (14px, peso 500); categorias da sidebar usam texto em frase, tamanho (12px), peso (500) e tracking normal.

O texto de apresentação do login é uma exceção observada: Outfit (500), tamanho `clamp(28px,3vw,42px)`, entrelinha (1.2), largura máxima (22ch). Não é uma escala global para todas as telas.

## Layout

A estrutura existente é de operação: navegação lateral fixa, topbar e conteúdo organizado em filtros, listas, tabelas e painéis. A sidebar tem largura aberta (240px), recolhida (64px) e cabeçalho (84px). Itens têm altura mínima (42px), ícones (18px), intervalo (10px), preenchimento (10px 12px) e raio `control`. A topbar desktop tem altura mínima (76px), breadcrumb com produto e seção, superfície do tema e sem blur; no escuro, a regra específica mantém o fundo Abismo. O conteúdo tem largura máxima (1560px), centralizada, e separação da topbar (28px).

Publicações usa painéis com preenchimento (20px), intervalos recorrentes de (12px), (20px) e (24px), e grid de calendário com sete colunas. Seu workspace secundário passa a uma coluna abaixo de (1200px); o calendário completo mantém largura mínima (770px) com rolagem horizontal. A composição de publicação tem ajustes próprios em (1000px) e (720px).

Nas duas operações, todo o conteúdo autenticado recebe o shell responsivo de equipe e recolhe a navegação em até (767px). A topbar passa a (64px), o breadcrumb é ocultado e a separação do conteúdo fica em (24px). O menu aberto usa `min(300px,85vw)` e o conteúdo ganha margens internas de (16px). No módulo de publicações, controles ganham altura mínima (44px) em até (600px), com regras específicas adicionais para calendário e composição.

No dashboard Hadar, a ordem é **Operação → Financeiro → Comercial**. Operação combina um resumo único de quatro métricas, entregas com status/prioridade e renovações. Financeiro reúne resultado do mês, quatro valores e listas de cobranças; sua exibição e ações seguem as permissões e dados existentes. Comercial reaproveita o painel anterior, com seis métricas distribuídas em três colunas; usa duas no celular e seis somente a partir de (1700px). Esta composição pertence ao dashboard, não é um requisito para todas as telas.

O dashboard tem intervalo entre seções de (36px), reduzido a (28px) no celular. Entregas e renovações usam `minmax(0,1fr) 280px`, passando a uma coluna em até (1100px); nessa faixa intermediária, a lista de renovações usa duas colunas. Em até (767px), renovações volta a lista simples, o resumo passa a duas colunas, financeiro empilha resultado e valores, e cobranças ficam em uma coluna. Os quatro valores financeiros mantêm duas colunas internas.

As listas de tarefas têm cabeçalho em frase (12px, peso 500), preenchimento vertical (11px) no cabeçalho e (13px) nas linhas. A coluna de status mede (200px) em Hadar; `--task-status-extra: 24px` acompanha o cálculo de largura mínima para preservar alinhamento com o cabeçalho. Em tabelas de conteúdo, cabeçalhos usam preenchimento vertical (13px) e células (15px). A rolagem e as colunas escolhidas continuam operacionais.

O login desktop divide apresentação e formulário em duas colunas: `minmax(0,1fr) minmax(360px,1fr)`. O formulário tem largura máxima (420px) e preenchimento (40px 24px). Em até (767px), a apresentação é ocultada e o logo aparece sobre o formulário.

## Elevation & Depth

A interface usa principalmente contraste tonal e bordas finas. Os painéis de conteúdo não exigem sombra para existir. No módulo de publicações, o diálogo possui sombra `0 12px 48px #0002` e backdrop `#17201ab3`. O menu móvel aberto de social/financeiro usa `12px 0 40px #0002`. O launcher do assistente usa `0 8px 24px -12px rgb(14 8 32 / .45)` para se separar dos dados. O modal compartilhado mantém sua sombra e backdrop existentes, com novo raio; a topbar usa superfície sólida, sem blur. Esses valores descrevem componentes concretos, não uma escala global de elevação.

## Shapes

O refinamento Hadar expõe `--navy-radius-control` (`control`), `--navy-radius-panel` (`panel`) e `--navy-radius-modal` (`modal`). Ações do dashboard, itens de navegação e campos arredondados do conteúdo usam controles de (12px); grupos do dashboard e painéis autenticados correspondentes usam (18px); o modal compartilhado usa (24px). As regras locais de publicações e login continuam com os raios anteriores: não aumentar todos os cantos por substituição global. Selos do componente Badge são cápsulas (`full`), enquanto o selo compacto de publicações usa `sm`. Ícones e logos mantêm a geometria dos SVGs oficiais. Não substituir a marca por texto digitado.

## Components

### Buttons

As ações do dashboard têm raio `control`, altura mínima (42px), preenchimento (10px 15px), texto (13px, peso 500) e intervalo (8px). O primário usa violeta com hover `violeta-hover`; o secundário usa superfície e borda do tema, com hover no poço. Foco em links, botões e campos de Hadar tem contorno (2px), deslocado (3px): Violeta Navy no claro e Lilás no escuro.

O botão primário de publicações tem superfície violeta, texto branco, borda da própria cor, preenchimento (6px 12px), altura mínima (36px) e raio `lg`. Botões secundários usam a superfície do tema e a borda de controle; hover altera a borda. Foco visível neste módulo é um contorno de (2px), deslocado (3px), na cor de foco do tema. Desabilitados usam os tokens de poço e texto secundário.

O botão de login é uma variante de largura total, peso (500), preenchimento vertical (10px), hover `violeta-hover` e opacidade reduzida quando desabilitado. Não presumir que todos os botões compartilham uma implementação única; os estilos são locais.

### Cards / Containers

Painéis de publicações têm superfície do tema, borda de (1px), raio `xl` e preenchimento (20px), reduzido a (14px) em até (600px). O dashboard usa raio `panel`, borda fina e cabeçalho com preenchimento (22px 24px), reduzido a (20px) no celular. O resultado financeiro destaca-se por camada tonal, sem sombra decorativa. Manter conteúdo e datas como fontes de hierarquia.

### Inputs / Fields

Campos de publicações têm borda de controle, raio `lg`, preenchimento (8px 10px), altura mínima (40px), texto e superfície do tema. O foco compartilha o contorno dos botões. Campos com a classe arredondada no conteúdo autenticado passam a (12px) pelo refinamento; os campos locais de publicações conservam sua regra própria. No login, campos usam o neutro `gray-100`, borda `gray-200`, preenchimento (10px 16px) e anel de foco com acento translúcido; rótulos permanecem visíveis.

### Chips

O Badge padrão tem texto (12px), peso (500), preenchimento (2px 10px), forma de cápsula e os neutros `gray-100`/`gray-600`. Variantes representam estados semânticos já existentes. Selos de publicações são menores (11px), com preenchimento (2px 6px), raio (4px) e pares semânticos próprios.

### Task status

O componente `StatusBadge` mantém rótulo e menu de edição existentes. Em Hadar, `data-task-status` recebe um ponto de (6px), intervalo (6px), texto (12px, peso 500, entrelinha 1.25), preenchimento (5px 10px) e raio (99px). A cor é semântica e permanece acompanhada do texto:

| Estado | Família | Texto / fundo claro | Texto / fundo escuro |
| --- | --- | --- | --- |
| `PENDING` | Cinza violeta | `#5B5378` / `#EFEDF5` | `#C7BED8` / `#302640` |
| `IN_PROGRESS` | Violeta | `#5A2BE0` / `#EAE2FF` | `#CBB7FF` / `#2D1B53` |
| `IN_REVIEW` | Âmbar | `#895700` / `#FFF1D6` | `#FFD27B` / `#3F2C12` |
| `APPROVED` | Ciano | `#12617A` / `#E0F3FA` | `#82D8E9` / `#12343F` |
| `COMPLETED` | Verde | `#126044` / `#DDF8EE` | `#71E0B8` / `#103C36` |
| `CANCELLED` | Vermelho | `#A91F33` / `#FFE4E8` | `#FF9CAC` / `#431F35` |

Os pares acima são regras locais vigentes em `app/navy-interface.css`, não novas cores de marca. Status editável usa hover de opacidade (0.8); sem permissão de alteração, o controle fica desabilitado.

### Modals

O modal compartilhado usa raio `modal`, superfície do tema, borda e sombra existentes. Mantém cabeçalho com ação Voltar, preenchimento horizontal (24px), corpo com altura máxima (75vh), rolagem e tamanhos do componente. O conteúdo e os fluxos de criação/detalhe não são alterados por sua forma visual.

### Navigation

A sidebar permanece Noite nos dois temas. Item atual usa Violeta Navy e branco, identificado por `aria-current="page"`; hover usa `sidebar-hover`. Categorias em frase e itens mais altos dão ritmo à navegação. Categorias recolhíveis, permissões, rotas e estado de recolhimento continuam sendo comportamento do produto. O logo branco oficial acompanha a sidebar; o logo da área de trabalho alterna a versão por tema.

### Theme control

O botão de tema tem ícone de lua/sol (16px), altura mínima (40px), raio `lg`, borda, preenchimento (8px 12px) e o foco global da apresentação Navy com contorno (2px), deslocado (3px), violeta no claro e lilás no escuro. O rótulo descreve a próxima ação: “Modo claro” ou “Modo escuro”. A preferência `navy-theme` é salva por navegador; sem preferência válida, a inicialização usa o modo claro, mesmo se o sistema estiver escuro. Uma escolha salva tem prioridade. Este controle existe nas duas operações sob a apresentação Navy.

### Loading

Na espera por páginas, listas e dados, usar o indicador local: logo oficial (112px), rótulo (13px), espaço de seção (mínimo 148px) e trilho (72px × 2px). O segmento indeterminado percorre o trilho em (1.6s), com movimento reduzido respeitado. Esse indicador fica no fluxo normal, sem portal, cobertura da viewport ou captura de foco. Navegação e conteúdo já disponíveis continuam utilizáveis.

A tela inteira com logo (256px, limitado a 75vw), flutuação (5px em 2.4s) e trilho (120px × 3px) fica restrita à autenticação inicial e ao envio do login. Nesse bloqueio de acesso, o foco é contido e restaurado ao sair. Ambos os indicadores usam `role="status"`, `aria-live="polite"` e `aria-busy="true"`, sem porcentagens fictícias ou atraso artificial.

No dashboard da Hadar, operação e financeiro carregam independentemente. A reconciliação do Asaas afeta somente a seção financeira; falha financeira tem tentativa novamente local. Durante atualização, os valores anteriores permanecem visíveis e identificados como em conferência. Não apresentar ausência de dados como zero nem cobrir a tela em polling.

### Official assets

Os SVGs de `public/brand/navy/` são cópias oficiais. Usar `navy-logo-horizontal-escuro.svg` sobre claro, `navy-logo-horizontal-branco.svg` sobre escuro e a variante mono quando apropriado. O manual exige respiro mínimo equivalente à altura do “n”, largura mínima horizontal (96px) e ícone mínimo (20px). Preservar proporção e contraste.

`kv-feixe.jpg` é o visual oficial do login. `apple-touch-icon.png` (180px) e `favicon.ico` (256px) são derivações determinísticas dos ícones oficiais. Não gerar versões novas por interpretação da marca.

## Do's and Don'ts

### Do:

- **Do** usar Navy App como nome do produto nas duas operações e conservar seus identificadores técnicos.
- **Do** aplicar tokens por tema e conferir texto, controles, seleção e foco nos dois modos.
- **Do** iniciar em claro quando não houver preferência explícita e preservar a escolha salva em `navy-theme`.
- **Do** usar os raios de controle, painel e modal conforme seu papel e manter rótulos junto aos pontos de status.
- **Do** usar o SVG oficial com a versão adequada ao fundo, proporção e respiro preservados.
- **Do** manter Inter em tabelas e formulários e Outfit nos títulos.
- **Do** respeitar movimento reduzido e concluir o carregamento quando os dados estiverem prontos.

### Don't:

- **Don't** usar a identidade visual para trocar banco, usuários, permissões ou credenciais entre Hadar e Insider.
- **Don't** redesenhar, inclinar ou digitar o logotipo com uma fonte de interface.
- **Don't** renomear registros, integrações, domínios, OAuth ou a operadora legal por uma mudança de marca.
- **Don't** transformar estilos locais antigos em novos tokens globais sem revisão.
- **Don't** inventar progresso ou criar atraso para exibir o loader.
