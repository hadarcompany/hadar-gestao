import { CATALOG_BY_KIND, COST_KIND, RESULT_KIND, objectiveLabel, type Campaign, type CampaignValues, type EntryValues, type MetricDefinition, type MetricUnit } from "./metrics";

/**
 * Reference ranges for Meta Ads in local Brazilian businesses. They are a starting
 * point: a target set on the campaign's table always replaces the reference.
 */
export const BENCHMARKS = {
  ctr: { good: 1.5, ok: 0.8 },          // % link CTR, higher is better
  cpc: { good: 1.0, ok: 2.5 },          // R$, lower is better
  cpm: { good: 20, ok: 40 },            // R$, lower is better
  frequency: { good: 2.5, ok: 3.5 },    // per checkpoint period, lower is better
  conversion: {                          // % of link clicks that become a result
    whatsapp: { good: 30, ok: 15 }, direct: { good: 30, ok: 15 }, grupo_vip: { good: 30, ok: 15 },
    formulario: { good: 10, ok: 5 }, site: { good: 3, ok: 1 }, vendas: { good: 2, ok: 0.8 },
    ligacao: { good: 8, ok: 3 }, default: { good: 10, ok: 4 },
  } as Record<string, { good: number; ok: number }>,
  closing: { good: 20, ok: 8 },         // % of conversations/leads that close
  roas: { good: 4, ok: 2 },
};

export type Grade = 0 | 1 | 2; // 0 ruim, 1 atenção, 2 bom
export type Tone = "good" | "warn" | "bad" | "info";
export type Level = "otimo" | "bom" | "atencao" | "critico";
export interface Insight { tone: Tone; title: string; detail: string }
export interface Signal { kind: string; label: string; value: number; grade: Grade; weight: number; reference: string }
export interface Analysis {
  values: Record<string, number>;     // effective values by catalog kind (entered or derived)
  score: number | null;               // 0–100
  level: Level | null;
  signals: Signal[];
  insights: Insight[];
}

export const LEVELS: Record<Level, { label: string; tone: Tone }> = {
  otimo: { label: "Ótimo", tone: "good" },
  bom: { label: "Bom", tone: "good" },
  atencao: { label: "Atenção", tone: "warn" },
  critico: { label: "Crítico", tone: "bad" },
};
export const levelOf = (score: number | null): Level | null => score === null ? null : score >= 80 ? "otimo" : score >= 60 ? "bom" : score >= 40 ? "atencao" : "critico";

const ratio = (a?: number, b?: number, factor = 1) => a !== undefined && b !== undefined && b > 0 ? (a / b) * factor : undefined;

/** Fills calculated metrics (CTR, CPC, CPM, cost per result, rates) from what was entered. */
export function effectiveValues(metrics: MetricDefinition[], entry: EntryValues, objective = ""): Record<string, number> {
  const values: Record<string, number> = {};
  for (const metric of metrics) if (metric.kind !== "custom" && entry[metric.id] !== undefined) values[metric.kind] = entry[metric.id];
  const v = values, set = (kind: string, value?: number) => { if (v[kind] === undefined && value !== undefined && Number.isFinite(value)) v[kind] = Math.round(value * 10000) / 10000; };
  set("frequency", ratio(v.impressions, v.reach));
  set("ctr", ratio(v.clicks, v.impressions, 100));
  set("cpc", ratio(v.spend, v.clicks));
  set("cpm", ratio(v.spend, v.impressions, 1000));
  set("costPerConversation", ratio(v.spend, v.conversations));
  set("costPerJoin", ratio(v.spend, v.joins));
  set("costPerLead", ratio(v.spend, v.leads));
  set("costPerSale", ratio(v.spend, v.sales));
  const resultKind = RESULT_KIND[objective];
  const results = (resultKind ? v[resultKind] : undefined) ?? v.conversations ?? v.joins ?? v.leads ?? v.sales;
  set("conversionRate", ratio(results, v.clicks, 100));
  set("closingRate", ratio(v.sales, v.conversations ?? v.leads, 100));
  set("roas", ratio(v.revenue, v.spend));
  return values;
}

function gradeBy(value: number, range: { good: number; ok: number }, direction: "higher" | "lower"): Grade {
  if (direction === "higher") return value >= range.good ? 2 : value >= range.ok ? 1 : 0;
  return value <= range.good ? 2 : value <= range.ok ? 1 : 0;
}

/** A target set by the team: within it is good, up to 30% away is attention. */
function gradeByTarget(value: number, target: number, direction: "higher" | "lower"): Grade {
  if (direction === "higher") return value >= target ? 2 : value >= target * 0.7 ? 1 : 0;
  return value <= target ? 2 : value <= target * 1.3 ? 1 : 0;
}

export function formatMetric(value: number, unit: MetricUnit): string {
  if (unit === "currency") return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (unit === "percent") return `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  if (unit === "decimal") return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

const unitOf = (kind: string): MetricUnit => CATALOG_BY_KIND.get(kind)?.unit || "number";
const labelOf = (kind: string, metrics: MetricDefinition[]) => metrics.find(metric => metric.kind === kind)?.label || CATALOG_BY_KIND.get(kind)?.label || kind;
const rangeText = (range: { good: number; ok: number }, kind: string, direction: "higher" | "lower") =>
  `${direction === "higher" ? "bom a partir de" : "bom até"} ${formatMetric(range.good, unitOf(kind))}`;

export function analyzeEntry(
  metrics: MetricDefinition[], entry: EntryValues, objective: string, previous?: EntryValues | null,
): Analysis {
  const values = effectiveValues(metrics, entry, objective);
  const targets = new Map(metrics.filter(metric => metric.target !== null).map(metric => [metric.kind === "custom" ? metric.id : metric.kind, metric]));
  const signals: Signal[] = [];
  const grade = (kind: string, weight: number, range?: { good: number; ok: number }) => {
    const value = values[kind];
    if (value === undefined) return;
    const catalog = CATALOG_BY_KIND.get(kind)!;
    const target = targets.get(kind);
    if (target?.target != null) signals.push({ kind, label: labelOf(kind, metrics), value, weight, grade: gradeByTarget(value, target.target, catalog.direction), reference: `meta ${formatMetric(target.target, catalog.unit)}` });
    else if (range) signals.push({ kind, label: labelOf(kind, metrics), value, weight, grade: gradeBy(value, range, catalog.direction), reference: `referência: ${rangeText(range, kind, catalog.direction)}` });
  };
  const conversionRange = BENCHMARKS.conversion[objective] || BENCHMARKS.conversion.default;
  grade("ctr", 2, BENCHMARKS.ctr);
  grade("cpc", 1.5, BENCHMARKS.cpc);
  grade("cpm", 1, BENCHMARKS.cpm);
  if (values.frequency !== undefined && values.frequency > BENCHMARKS.frequency.good) grade("frequency", 1, BENCHMARKS.frequency);
  if (objective !== "reconhecimento") grade("conversionRate", 3, conversionRange);
  for (const kind of ["costPerConversation", "costPerJoin", "costPerLead", "costPerSale"]) grade(kind, 3);
  grade("closingRate", 2, BENCHMARKS.closing);
  grade("roas", 2.5, BENCHMARKS.roas);
  for (const metric of metrics) {
    if (metric.kind !== "custom" || metric.target === null || entry[metric.id] === undefined) continue;
    signals.push({ kind: metric.id, label: metric.label, value: entry[metric.id], weight: 1, grade: gradeByTarget(entry[metric.id], metric.target, metric.direction), reference: `meta ${formatMetric(metric.target, metric.unit)}` });
  }
  const weight = signals.reduce((sum, signal) => sum + signal.weight, 0);
  const score = weight ? Math.round(signals.reduce((sum, signal) => sum + signal.grade * signal.weight, 0) / (weight * 2) * 100) : null;
  const previousValues = previous ? effectiveValues(metrics, previous, objective) : null;
  return { values, score, level: levelOf(score), signals, insights: diagnose(values, signals, objective, previousValues) };
}

export interface CampaignAnalysis { campaign: Campaign; analysis: Analysis | null }

/** Analyses every active campaign; the client score is the average weighted by spend. */
export function analyzeCampaigns(campaigns: Campaign[], entry: CampaignValues, previous?: CampaignValues | null) {
  const results: CampaignAnalysis[] = campaigns.filter(campaign => campaign.active).map(campaign => {
    const values = entry[campaign.id];
    return { campaign, analysis: values && Object.keys(values).length && campaign.metrics.length ? analyzeEntry(campaign.metrics, values, campaign.objective, previous?.[campaign.id]) : null };
  });
  const scored = results.filter(item => item.analysis?.score != null);
  const weights = scored.map(item => item.analysis!.values.spend);
  const bySpend = weights.every(weight => weight !== undefined && weight > 0);
  const total = scored.reduce((sum, item, index) => sum + (bySpend ? weights[index]! : 1), 0);
  const score = scored.length ? Math.round(scored.reduce((sum, item, index) => sum + item.analysis!.score! * (bySpend ? weights[index]! : 1), 0) / total) : null;
  return { campaigns: results, score, level: levelOf(score) };
}

const destinationTips: Record<string, string> = {
  whatsapp: "Revise o atendimento no WhatsApp: tempo da primeira resposta, mensagem de boas-vindas, script e atendimento fora do horário.",
  direct: "Revise o atendimento no Direct: tempo de resposta, respostas rápidas e se as mensagens estão sendo vistas.",
  grupo_vip: "Revise a entrada no grupo: link funcionando, convite claro, grupo cheio ou promessa do anúncio diferente do que o grupo entrega.",
  vendas: "Revise a página de compra: preço, frete, meios de pagamento, velocidade no celular e sinais de confiança.",
  formulario: "Revise o formulário: perguntas demais, tela de abertura pouco clara ou oferta fraca no momento do cadastro.",
  site: "Revise a página de destino: velocidade no celular, oferta igual à do anúncio, botão visível e formulário curto.",
  ligacao: "Confira se as ligações estão sendo atendidas e se o número exibido está correto.",
};
const resultNoun: Record<string, string> = { whatsapp: "conversa", direct: "conversa", grupo_vip: "entrada no grupo", vendas: "venda", formulario: "cadastro", site: "lead", ligacao: "ligação" };

function diagnose(v: Record<string, number>, signals: Signal[], objective: string, previous: Record<string, number> | null): Insight[] {
  const insights: Insight[] = [];
  const g = (kind: string) => signals.find(signal => signal.kind === kind)?.grade;
  const ctr = g("ctr"), cpc = g("cpc"), cpm = g("cpm"), conversion = g("conversionRate");
  const attraction = ctr !== undefined ? ctr : cpc;

  if (attraction !== undefined && attraction >= 1 && (cpc === undefined || cpc >= 1) && conversion === 0) {
    insights.push({ tone: "bad", title: "O criativo atrai, mas o destino não converte",
      detail: `As pessoas clicam com custo ${cpc === 2 ? "baixo" : "aceitável"}, mas poucas viram ${resultNoun[objective] || "resultado"}. O problema provavelmente está depois do clique. ${destinationTips[objective] || "Revise o caminho depois do clique."}` });
  }
  if (ctr === 0 && cpm !== undefined && cpm >= 1) insights.push({ tone: "bad", title: "O criativo não chama atenção", detail: "O leilão está barato, mas pouca gente clica. Teste novos ganchos nos 3 primeiros segundos, outra oferta ou outro formato." });
  if (ctr === 0 && cpm === 0) insights.push({ tone: "bad", title: "Criativo fraco e público caro", detail: "Pouca gente clica e as impressões estão caras. Revise o público e troque os criativos." });
  if (cpm === 0 && ctr !== undefined && ctr >= 1) insights.push({ tone: "warn", title: "Público caro", detail: "O criativo funciona, mas a entrega está cara. Teste públicos mais amplos ou outros posicionamentos." });
  if (conversion === 2 && cpc === 0) insights.push({ tone: "warn", title: "Funil bom, clique caro", detail: "Quem clica converte bem, mas o clique está caro. Teste criativos mais diretos e públicos maiores." });
  if (v.frequency !== undefined && v.frequency > BENCHMARKS.frequency.ok) insights.push({ tone: "warn", title: "Público saturado", detail: `Frequência de ${formatMetric(v.frequency, "decimal")}. Renove os criativos ou amplie o público.` });
  if (g("closingRate") === 0) insights.push({ tone: "warn", title: "Os contatos fecham pouco", detail: "Converse com o cliente sobre a qualidade dos contatos e o processo comercial." });
  if (g("roas") === 0) insights.push({ tone: "bad", title: "Retorno abaixo do ideal", detail: "O faturamento está baixo para o investido. Reveja oferta, público e destino antes de aumentar a verba." });
  if (previous) {
    const change = (kind: string) => previous[kind] && v[kind] !== undefined ? (v[kind] - previous[kind]) / previous[kind] : undefined;
    const costKind = ["costPerConversation", "costPerJoin", "costPerLead", "costPerSale"].find(kind => v[kind] !== undefined);
    const costChange = costKind ? change(costKind) : undefined;
    if (costChange !== undefined && costChange >= 0.25) insights.push({ tone: "warn", title: "Custo por resultado subiu", detail: `Alta de ${Math.round(costChange * 100)}% desde a última medição.` });
    if (costChange !== undefined && costChange <= -0.2) insights.push({ tone: "good", title: "Custo por resultado caiu", detail: `Queda de ${Math.round(-costChange * 100)}% desde a última medição. Registre o que mudou.` });
    const ctrChange = change("ctr");
    if (ctrChange !== undefined && ctrChange <= -0.25) insights.push({ tone: "warn", title: "CTR em queda", detail: `Queda de ${Math.round(-ctrChange * 100)}%: sinal de criativo cansando.` });
  }
  if (!insights.length && signals.length) {
    const bad = signals.filter(signal => signal.grade === 0);
    insights.push(bad.length
      ? { tone: "warn", title: "Pontos de atenção", detail: `Abaixo do esperado: ${bad.map(signal => signal.label).join(", ")}.` }
      : { tone: "good", title: "Campanha saudável", detail: "Dentro das referências e metas. Mantenha a constância e teste um criativo novo por semana." });
  }
  if (conversion === undefined && objective !== "reconhecimento" && signals.length) insights.push({ tone: "info", title: "Sem dados de resultado", detail: "Preencha os resultados para a análise avaliar o que acontece depois do clique." });
  return insights;
}

/** Main numbers shown on a campaign card, by objective. */
export function headlineKinds(objective: string): string[] {
  const result = RESULT_KIND[objective];
  if (objective === "reconhecimento") return ["reach", "cpm", "frequency", "spend"];
  if (objective === "vendas") return ["sales", "costPerSale", "roas", "spend"];
  return result ? [result, COST_KIND[result], "ctr", "spend"] : ["clicks", "cpc", "ctr", "spend"];
}

// ── Messages ────────────────────────────────────────────────────────────────

function arrow(current: number, previous: number | undefined, direction: "higher" | "lower" | "neutral") {
  if (previous === undefined || previous === 0) return "";
  const change = (current - previous) / previous;
  if (Math.abs(change) < 0.03) return " (estável)";
  const size = `${change > 0 ? "▲" : "▼"} ${Math.abs(Math.round(change * 100))}%`;
  if (direction === "neutral") return ` (${size} vs. última medição)`;
  const better = direction === "higher" ? change > 0 : change < 0;
  return ` (${size}, ${better ? "melhor" : "pior"} que a última medição)`;
}

/** Friday report text — the team reviews, edits and sends it manually. */
export function weeklyMessage(input: {
  clientName: string; campaigns: Campaign[]; entry: CampaignValues; previous?: CampaignValues | null; periodLabel: string;
}): string {
  const blocks: string[] = [];
  const result = analyzeCampaigns(input.campaigns, input.entry, input.previous);
  for (const { campaign } of result.campaigns) {
    const entry = input.entry[campaign.id];
    if (!entry) continue;
    const values = effectiveValues(campaign.metrics, entry, campaign.objective);
    const before = input.previous?.[campaign.id] ? effectiveValues(campaign.metrics, input.previous[campaign.id], campaign.objective) : {};
    const lines = campaign.metrics.flatMap(metric => {
      const value = metric.kind === "custom" ? entry[metric.id] : values[metric.kind];
      if (value === undefined) return [];
      const previous = metric.kind === "custom" ? input.previous?.[campaign.id]?.[metric.id] : before[metric.kind];
      return [`• ${metric.label}: ${formatMetric(value, metric.unit)}${arrow(value, previous, metric.kind === "spend" ? "neutral" : metric.direction)}`];
    });
    if (lines.length) blocks.push(`📌 *${campaign.name}* (${objectiveLabel(campaign.objective)})\n${lines.join("\n")}`);
  }
  const closing = result.level === "otimo" || result.level === "bom"
    ? "Os resultados estão dentro do esperado e seguimos otimizando para manter esse ritmo."
    : result.level ? "Já identificamos os pontos de melhoria e estamos ajustando as campanhas para a próxima semana." : "Seguimos acompanhando de perto e ajustando as campanhas.";
  const destinationIssue = result.campaigns.some(item => (item.campaign.objective === "whatsapp" || item.campaign.objective === "direct") && item.analysis?.insights.some(insight => insight.title.startsWith("O criativo atrai")));
  const tip = destinationIssue ? "\n\nUma dica importante: responder as mensagens nos primeiros minutos aumenta muito a chance de fechar. 😉" : "";
  return `Olá! Tudo bem? 👋\n\nSegue o resumo dos anúncios da ${input.clientName} (${input.periodLabel}):\n\n${blocks.join("\n\n") || "• Sem métricas preenchidas."}\n\n${closing}${tip}\n\nQualquer dúvida, estou à disposição!`;
}

export function renewalMessage(clientName: string, reason: string): string {
  const cause = reason === "falha_pagamento" ? "o último pagamento da conta de anúncios não foi aprovado" : "o saldo da conta de anúncios acabou";
  return `Olá! Tudo bem? 👋\n\nPassando para avisar que os anúncios da ${clientName} estão pausados porque ${cause}.\n\nPara voltarmos a rodar, é só realizar o pagamento/recarga dos anúncios. Assim que confirmar, reativamos as campanhas na mesma hora.\n\nQualquer dúvida, estou à disposição!`;
}

/** wa.me link for a Brazilian phone; null when the number is not usable. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  let digits = (phone || "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = "55" + digits;
  if (digits.length < 12 || digits.length > 13) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
