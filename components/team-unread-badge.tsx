"use client";
import { useEffect, useState } from "react";
export function TeamUnreadBadge() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true, busy = false;
    async function load() { if (busy || document.visibilityState !== "visible") return; busy = true; try { const response = await fetch("/api/team-chat?summary=1", { cache: "no-store" }); if (response.ok) { const data = await response.json(); if (alive) setCount(data.unread); } } catch {} finally { busy = false; } }
    void load(); const timer = setInterval(load, 30000); const read = () => { setCount(0); }; window.addEventListener("hadar:chat-read", read); document.addEventListener("visibilitychange", load);
    return () => { alive = false; clearInterval(timer); window.removeEventListener("hadar:chat-read", read); document.removeEventListener("visibilitychange", load); };
  }, []);
  return count ? <span className="ml-auto rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-accent-dark" aria-label={`${count} mensagens não lidas`}>{count > 99 ? "99+" : count}</span> : null;
}
