"use client";
// Only small selectors live here, in this tab's memory. Never persist auth or
// cache task/financial responses. Entries are discarded on auth changes.
const entries = new Map<string, { at: number; value: Promise<any> }>();
export function clearLookups() { entries.clear(); }
export function lookupJson(url: string) {
  if (!["/api/users", "/api/clients?view=lookup", "/api/projects?summary=1"].includes(url)) throw new Error("Invalid selector");
  const previous = entries.get(url);
  if (previous && Date.now() - previous.at < 15000) return previous.value;
  const value = fetch(url, { cache: "no-store" }).then(async response => {
    if (!response.ok) throw new Error("Não foi possível carregar as opções.");
    return response.json();
  }).catch(error => { entries.delete(url); throw error; });
  entries.set(url, { at: Date.now(), value });
  return value;
}
