import { Avatar } from "@/components/ui/avatar";
import type { ClientSummary } from "@/lib/types";

export function ClientIdentity({ client, size = 20, wrap = false }: { client: Pick<ClientSummary, "name" | "logoUrl">; size?: number; wrap?: boolean }) {
  return <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 align-middle" title={client.name}>
    <Avatar name={client.name} image={client.logoUrl} size={size} className="shrink-0 object-contain" />
    <span className={wrap ? "min-w-0 break-words" : "truncate"}>{client.name}</span>
  </span>;
}
