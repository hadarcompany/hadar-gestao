"use client";

import { ExternalLink } from "lucide-react";
import { InlineCell, InlineField } from "@/components/ui/inline-cell";
import { InlineDateCalendar } from "@/components/ui/inline-date-calendar";
import { ReviewStatusPicker } from "@/components/clients/review-status-picker";
import { apiJson } from "@/components/workflows/controls";
import { AD_CHANNELS, operationFields, operationReviewState, safeOperationLink, selectedChannels, type OperationFields } from "@/lib/client-operations";
import type { OperationRow } from "./shared";

const labels: Record<string, string> = { cartao: "Cartão", pix: "PIX", boleto: "Boleto", regular: "Em dia", pendente: "Pendente", vencido: "Vencido", otimo: "Ótimo", bom: "Bom", ruim: "Ruim" };
const choices = (values: string[]) => [{ value: "", label: "Não informado" }, ...values.map(value => ({ value, label: labels[value] }))];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 border-b border-gray-100 py-2.5 last:border-0">
    <dt className="text-sm text-gray-600">{label}</dt><dd className="min-w-0 text-sm text-gray-900">{children}</dd>
  </div>;
}

/** Existing follow-up fields (same API and history as the old table), grouped per section. */
export function OperationFieldsPanel({ group, clientId, clientName, operation, editable, onSaved }: {
  group: "traffic" | "relationship"; clientId: string; clientName: string; operation: OperationRow | null;
  editable: boolean; onSaved: (operation: OperationRow) => void;
}) {
  const fields = operationFields(operation?.fields), review = operationReviewState(operation);
  async function save(patch: Partial<OperationFields>) {
    const { cycle: _cycle, ...saved } = await apiJson("/api/clients/operations", "PATCH", { clientId, version: operation?.version || 0, fields: patch });
    onSaved(saved);
  }
  const field = (key: "observation" | "creditDueDay" | "paymentMethod" | "creditStatus" | "budgetCents" | "temperature", label: string, type: "text" | "textarea" | "number" | "select", display: React.ReactNode, options?: { value: string; label: string }[]) => {
    const value = key === "budgetCents" ? String(fields.budgetCents / 100) : String(fields[key] ?? "");
    return <InlineField label={`${label} — ${clientName}`} value={value} type={type} display={display || "—"} editable={editable} options={options}
      min={key === "creditDueDay" ? 1 : key === "budgetCents" ? 0 : undefined} max={key === "creditDueDay" ? 31 : undefined} maxLength={key === "observation" ? 4000 : 200}
      onSave={value => save({ [key]: key === "budgetCents" ? Math.round(Number(value) * 100) : key === "creditDueDay" ? value ? Number(value) : null : value })} />;
  };
  const link = (key: "mentalMapUrl" | "googleBusinessUrl", label: string) => {
    const href = safeOperationLink(fields[key]);
    return <div className="flex items-center gap-2">
      <InlineField label={`${label} — ${clientName}`} value={fields[key]} display={fields[key] ? "Alterar link" : "Adicionar link"} editable={editable} maxLength={2000} onSave={url => save({ [key]: url })} />
      {href && <a href={href} target="_blank" rel="noreferrer" aria-label={`Abrir ${label}`} className="rounded p-1 text-accent-dark hover:bg-gray-100"><ExternalLink size={16} /></a>}
    </div>;
  };

  if (group === "traffic") return <dl>
    <Row label="Conferência"><div className="flex flex-wrap items-center gap-2">
      <ReviewStatusPicker value={review.reviewStatus} clientName={clientName} editable={editable} onSave={reviewStatus => save({ reviewStatus })} />
      <InlineDateCalendar label={`Data de conferência — ${clientName}`} value={review.reviewDate} editable={editable} onSave={reviewDate => save({ reviewDate })} />
    </div></Row>
    <Row label="Canais"><InlineCell label={`Canais — ${clientName}`} value={selectedChannels(fields.channels)} editable={editable}
      display={selectedChannels(fields.channels).length ? <span className="flex flex-wrap gap-1">{selectedChannels(fields.channels).map(channel => <span key={channel} className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-900">{channel}</span>)}</span> : "—"}
      onSave={channels => save({ channels: channels.join(", ") })}>{(channels, change, saving) => <fieldset disabled={saving} className="space-y-2">
        {[...AD_CHANNELS, ...channels.filter(channel => !AD_CHANNELS.includes(channel))].map(channel => <label key={channel} className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-accent" checked={channels.includes(channel)} onChange={e => change(e.target.checked ? [...channels, channel] : channels.filter(item => item !== channel))} />{channel}
        </label>)}
      </fieldset>}</InlineCell></Row>
    <Row label="Verba (ADS)">{field("budgetCents", "Orçamento (R$)", "number", (fields.budgetCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))}</Row>
    <Row label="Vencimento do crédito">{field("creditDueDay", "Dia de vencimento do crédito", "number", fields.creditDueDay ? `Dia ${fields.creditDueDay}` : "—")}</Row>
    <Row label="Forma de pagamento">{field("paymentMethod", "Forma de pagamento dos anúncios", "select", labels[fields.paymentMethod], choices(["cartao", "pix", "boleto"]))}</Row>
    <Row label="Situação dos créditos"><span className={fields.creditStatus === "vencido" ? "font-medium text-red-700" : ""}>{field("creditStatus", "Situação dos créditos", "select", labels[fields.creditStatus], choices(["regular", "pendente", "vencido"]))}</span></Row>
    <Row label="Temperatura dos anúncios">{field("temperature", "Temperatura dos anúncios", "select", labels[fields.temperature], choices(["otimo", "bom", "ruim"]))}</Row>
  </dl>;

  return <dl>
    <Row label="Temperatura do cliente"><InlineField label={`Temperatura do cliente — ${clientName}`} type="select" value={String(fields.relationship)} editable={editable}
      display={fields.relationship ? <span className="font-medium text-amber-800">Acompanhar</span> : "Regular"}
      options={[{ value: "false", label: "Regular" }, { value: "true", label: "Acompanhar e criar tarefa de relacionamento" }]}
      onSave={value => save({ relationship: value === "true" })} /></Row>
    <Row label="Observação"><div className="whitespace-pre-wrap break-words">{field("observation", "Observação", "textarea", fields.observation)}</div></Row>
    <Row label="Mapa mental">{link("mentalMapUrl", "Mapa mental")}</Row>
    <Row label="Google Meu Negócio">{link("googleBusinessUrl", "Google Meu Negócio")}</Row>
  </dl>;
}
