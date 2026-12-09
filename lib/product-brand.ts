import type { InstanceBrand } from "./instance-brand";

/** Product presentation only. Instance IDs, domains and integration credentials stay separate. */
export function productBrand(_instance: InstanceBrand) {
  return {
    name: "Navy App", assistant: "Assistente Navy", legacyName: "Hadar Gestão",
    icon: "/brand/navy/navy-icone-violeta.svg", description: "Gestão da operação da sua agência: equipe, tarefas, clientes e financeiro.",
  };
}
