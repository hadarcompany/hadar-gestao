---
name: Navy App
description: Identidade visual da operação de agência na instância hadar.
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
typography:
  headline:
    fontFamily: "Outfit, Inter, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: "32px"
  title:
    fontFamily: "Outfit, Inter, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: "24px"
  body:
    fontFamily: "Inter, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "21px"
  control:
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
  full: "9999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  8: "32px"
components:
  button-primary:
    backgroundColor: "{colors.violeta-navy}"
    textColor: "{colors.surface-light}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  button-login-hover:
    backgroundColor: "{colors.violeta-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.noite}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  field-social:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.noite}"
    rounded: "{rounded.lg}"
    padding: "8px 10px"
  nav-active:
    backgroundColor: "{colors.violeta-navy}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  card-social:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.xl}"
    padding: "20px"
  badge-default:
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
---

# Design System: Navy App

## Overview

**Creative North Star: "Navegar a operação da agência"**

Navy App é a identidade aprovada para a instância `hadar`: uma carta náutica para acompanhar tarefas, clientes e financeiro. O veleiro oficial, o logotipo monolinha e o detalhe lilás dão reconhecimento à marca; a interface mantém a densidade operacional e a arquitetura existentes.

A navegação escura ancora a tela. A área de trabalho alterna entre papel claro e abismo, com superfícies distintas, texto legível e violeta nas ações. O feixe de luz oficial aparece na apresentação do login; ele não substitui as superfícies de leitura das listas.

**Key Characteristics:**

- Veleiro e logotipo oficiais, sem redesenho tipográfico.
- Navegação escura e área de trabalho em dois temas.
- Outfit nos títulos; Inter na operação.
- Violeta para ação e seleção; cores semânticas para estados.
- Carregamento visível com marca, sem progresso fictício.

Esta documentação descreve os valores implementados em `app/globals.css`, `tailwind.config.ts`, `components/brand/`, `components/sidebar.tsx`, `app/login/page.tsx` e `app/(authenticated)/publicacoes/social.module.css`, conferidos com capturas de `.impeccable/review/navy/`. O manual e os SVGs oficiais estão em `C:/Users/alexa/Desktop/Navy app/Brand`. As restrições duráveis de produto estão em `PRODUCT.md`.

## Colors

Uma família violeta organiza marca, seleção e superfícies; os tokens do frontmatter são normativos. Os pares claro/escuro são aplicações implementadas, não paletas intercambiáveis.

### Primary

- **Violeta Navy** (`violeta-navy`): botão principal, item de menu atual e foco claro. O botão de login usa `violeta-hover` no hover.
- **Lilás** (`lilas`): detalhes oficiais e legibilidade do acento no tema escuro; `lilas-hover` aparece em links escuros no hover.
- **Névoa** (`nevoa`): fundos de seleção e destaques suaves no claro.

### Neutral

- **Papel** (`papel`): canvas e topbar claros; no manual a mesma cor aparece também como Vela.
- **Noite** (`noite`): texto principal claro e navegação lateral em ambos os temas.
- **Abismo** (`abismo`): canvas e topbar escuros.
- **Superfícies** (`surface-light`, `surface-dark`): branco no claro, camada elevada em relação ao canvas no escuro.
- **Texto escuro** (`foreground-dark`, `muted-dark`): texto principal e secundário sobre superfícies escuras. No claro, `muted-light` acompanha o texto Noite.
- **Bordas e controles** (`edge-light`, `edge-dark`, `control-light`, `control-dark`): separação entre grupos, campos e botões secundários.
- **Navegação** (`sidebar-text`, `sidebar-rule`, `sidebar-hover`): texto, divisórias e hover próprios da barra lateral.
- **Camadas escuras** (`well-dark`, `active-dark`): poços de conteúdo e seleção suave no módulo de publicações.

**The Instance Rule.** Aplicar Navy somente sob `html[data-brand="hadar"]`. Manter os fallbacks e a identidade de Insider; o identificador técnico `hadar` permanece.

**The Action Rule.** Usar violeta para ação e seleção. Preservar a distinção entre marca e estados de sucesso, alerta e erro; seus pares de contraste estão nos tokens semânticos de `app/globals.css`.

As escalas `--gray-*` são neutros violetas que mudam por tema; não são o cinza padrão do Tailwind. `--brand-accent` e `--brand-accent-dark` armazenam canais RGB para suportar opacidade. Os tokens `--social-*` cobrem texto, controles, superfícies e estados do módulo de publicações, preservando seus fallbacks para outras instâncias.

As rampas OKLCH do sidecar são amostras calculadas para o painel de documentação. Não são uma escala implementada nem autorizam novos valores no aplicativo; as cores canônicas continuam no frontmatter e no código.

## Typography

**Display Font:** Outfit, com Inter e sans-serif como fallback.
**Body Font:** Inter, com sans-serif como fallback.

Outfit retoma a geometria arredondada da marca em títulos, sem tentar reproduzir o logotipo. Inter sustenta formulários, tabelas, navegação e texto operacional. Ambas são carregadas por `next/font/google` em `app/layout.tsx`; Outfit é aplicado aos elementos h1–h3 apenas em Hadar.

### Hierarchy

- **Headline:** título de login e h1 de publicações; publicações usa tracking de (-0.025em), e reduz o h1 para (22px) abaixo de (600px).
- **Title:** h2 de seções operacionais.
- **Body:** texto de trabalho e descrições; publicações usa entrelinha (1.5). Classes de interface `text-sm` usam entrelinha própria (20px).
- **Control:** botões compactos do módulo de publicações.
- **Label:** metadados, selos e rótulos compactos. O login Navy usa rótulos em frase (14px, peso 500); categorias da sidebar mantêm caixa alta, tamanho (12px), peso (600) e tracking amplo.

O texto de apresentação do login é uma exceção observada: Outfit (500), tamanho `clamp(28px,3vw,42px)`, entrelinha (1.2), largura máxima (22ch). Não é uma escala global para todas as telas.

## Layout

A estrutura existente é de operação: navegação lateral fixa, topbar e conteúdo organizado em filtros, listas, tabelas e painéis. A sidebar tem largura aberta (240px), recolhida (64px) e cabeçalho (64px). Itens recebem ícones (18px), intervalo (12px) e preenchimento vertical (8px).

Publicações usa painéis com preenchimento (20px), intervalos recorrentes de (12px), (20px) e (24px), e grid de calendário com sete colunas. Seu workspace secundário passa a uma coluna abaixo de (1200px); o calendário completo mantém largura mínima (770px) com rolagem horizontal. A composição de publicação tem ajustes próprios em (1000px) e (720px).

Os shells social, financeiro e de equipe recolhem sua navegação em até (767px). O menu aberto usa `min(300px,85vw)` e o conteúdo ganha margens internas de (16px). Não generalizar esse comportamento para shells ainda não revisados. No módulo de publicações, controles ganham altura mínima (44px) em até (600px), com regras específicas adicionais para calendário e composição.

O login desktop divide apresentação e formulário em duas colunas: `minmax(0,1fr) minmax(360px,1fr)`. O formulário tem largura máxima (420px) e preenchimento (40px 24px). Em até (767px), a apresentação é ocultada e o logo aparece sobre o formulário.

## Elevation & Depth

A interface usa principalmente contraste tonal e bordas finas. Os painéis de conteúdo não exigem sombra para existir. No módulo de publicações, o diálogo possui sombra `0 12px 48px #0002` e backdrop `#17201ab3`. O menu móvel aberto de social/financeiro usa `12px 0 40px #0002`. Esses valores descrevem componentes concretos, não uma escala global de elevação.

## Shapes

Campos e botões têm cantos suaves (`lg`); painéis de conteúdo usam `xl`; diálogos de publicações usam `2xl`. Selos do componente Badge são cápsulas (`full`), enquanto o selo compacto de publicações usa `sm`. Ícones e logos mantêm a geometria dos SVGs oficiais. Não substituir a marca por texto digitado.

## Components

### Buttons

O botão primário de publicações tem superfície violeta, texto branco, borda da própria cor, preenchimento (6px 12px), altura mínima (36px) e raio `lg`. Botões secundários usam a superfície do tema e a borda de controle; hover altera a borda. Foco visível neste módulo é um contorno de (2px), deslocado (3px), na cor de foco do tema. Desabilitados usam os tokens de poço e texto secundário.

O botão de login é uma variante de largura total, peso (500), preenchimento vertical (10px), hover `violeta-hover` e opacidade reduzida quando desabilitado. Não presumir que todos os botões compartilham uma implementação única; os estilos são locais.

### Cards / Containers

Painéis de publicações têm superfície do tema, borda de (1px), raio `xl` e preenchimento (20px), reduzido a (14px) em até (600px). O dashboard também usa painéis com raio `xl`, bordas e preenchimento (16px). Manter conteúdo e datas como fontes de hierarquia.

### Inputs / Fields

Campos de publicações têm borda de controle, raio `lg`, preenchimento (8px 10px), altura mínima (40px), texto e superfície do tema. O foco compartilha o contorno dos botões. No login, campos usam o neutro `gray-100`, borda `gray-200`, preenchimento (10px 16px) e anel de foco com acento translúcido; rótulos permanecem visíveis.

### Chips

O Badge padrão tem texto (12px), peso (500), preenchimento (2px 10px), forma de cápsula e os neutros `gray-100`/`gray-600`. Variantes representam estados semânticos já existentes. Selos de publicações são menores (11px), com preenchimento (2px 6px), raio (4px) e pares semânticos próprios.

### Navigation

A sidebar permanece Noite nos dois temas. Item atual usa Violeta Navy e branco, identificado por `aria-current="page"`; hover usa `sidebar-hover`. Categorias recolhíveis, permissões, rotas e estado de recolhimento continuam sendo comportamento do produto. O logo branco oficial acompanha a sidebar; o logo da área de trabalho alterna a versão por tema.

### Theme control

O botão de tema tem ícone de lua/sol (16px), altura mínima (40px), raio `lg`, borda, preenchimento (8px 12px) e foco com contorno (2px), deslocado (2px). O rótulo descreve a próxima ação: “Modo claro” ou “Modo escuro”. A preferência `navy-theme` é salva por navegador; sem preferência válida, a inicialização segue o sistema. Este controle existe somente em Hadar.

### Full-screen loading

O carregamento Navy ocupa a viewport, usa a superfície do canvas e centraliza o logo oficial (256px, limitado a 75vw), rótulo e trilho (120px × 3px). O logo flutua (5px), num ciclo de (2.4s), e o segmento indeterminado percorre o trilho em (1.6s), ambos com `ease-in-out`. A animação para com `prefers-reduced-motion`; o segmento então ocupa o trilho com opacidade (0.65).

O componente usa `role="status"`, `aria-live="polite"`, `aria-busy="true"` e foco contido durante o bloqueio, restaurado ao sair. Não mostrar porcentagens fictícias nem atrasar a conclusão. Polling em segundo plano continua discreto. O snippet no sidecar demonstra apenas a apresentação em um contêiner; portal, bloqueio e restauração de foco pertencem ao componente React.

### Official assets

Os SVGs de `public/brand/navy/` são cópias oficiais. Usar `navy-logo-horizontal-escuro.svg` sobre claro, `navy-logo-horizontal-branco.svg` sobre escuro e a variante mono quando apropriado. O manual exige respiro mínimo equivalente à altura do “n”, largura mínima horizontal (96px) e ícone mínimo (20px). Preservar proporção e contraste.

`kv-feixe.jpg` é o visual oficial do login. `apple-touch-icon.png` (180px) e `favicon.ico` (256px) são derivações determinísticas dos ícones oficiais. Não gerar versões novas por interpretação da marca.

## Do's and Don'ts

### Do:

- **Do** usar Navy App como nome do produto da instância hadar e conservar o identificador técnico.
- **Do** aplicar tokens por tema e conferir texto, controles, seleção e foco nos dois modos.
- **Do** usar o SVG oficial com a versão adequada ao fundo, proporção e respiro preservados.
- **Do** manter Inter em tabelas e formulários e Outfit nos títulos.
- **Do** respeitar movimento reduzido e concluir o carregamento quando os dados estiverem prontos.

### Don't:

- **Don't** aplicar esta identidade à Insider ou alterar seus fallbacks, logo e azul.
- **Don't** redesenhar, inclinar ou digitar o logotipo com uma fonte de interface.
- **Don't** renomear registros, integrações, domínios, OAuth ou a operadora legal por uma mudança de marca.
- **Don't** transformar estilos locais antigos em novos tokens globais sem revisão.
- **Don't** inventar progresso ou criar atraso para exibir o loader.
