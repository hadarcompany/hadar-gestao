export interface ChatPerson { id: string; name: string; image?: string | null; mentionHandle?: string }
export const normalizeChatSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function chatMentionMembers<T extends ChatPerson>(users: T[]): (T & { mentionHandle: string })[] {
  const base = (user: T) => user.name.replace(/[^\p{L}\p{N}._-]/gu, "") || "usuario";
  const counts = new Map<string, number>();
  for (const user of users) { const key = normalizeChatSearch(base(user)); counts.set(key, (counts.get(key) || 0) + 1); }
  return users.map(user => ({ ...user, mentionHandle: base(user) + ((counts.get(normalizeChatSearch(base(user))) || 0) > 1 ? "_" + user.id : "") }));
}
export function chatMentionIds(content: string, users: ChatPerson[]): string[] {
  const handles = new Set((content.match(/(?:^|\s)@[\p{L}\p{N}._-]+/gu) || []).map(value => normalizeChatSearch(value.trim().slice(1))));
  const members = chatMentionMembers(users), firstNames = new Map<string, string[]>();
  for (const user of members) { const first = normalizeChatSearch(user.name.split(/\s+/)[0]); firstNames.set(first, [...(firstNames.get(first) || []), user.id]); }
  return members.filter(user => handles.has(normalizeChatSearch(user.mentionHandle)) || (handles.has(normalizeChatSearch(user.name.split(/\s+/)[0])) && firstNames.get(normalizeChatSearch(user.name.split(/\s+/)[0]))?.length === 1)).map(user => user.id);
}
export function chatNotificationHref(dedupeKey?: string | null) {
  if (dedupeKey?.startsWith("team:")) return "/chat-equipe";
  const direct = /^direct:[^:]+:([a-zA-Z0-9_-]+)$/.exec(dedupeKey || "");
  return direct ? `/chat-equipe?peerId=${encodeURIComponent(direct[1])}` : null;
}
