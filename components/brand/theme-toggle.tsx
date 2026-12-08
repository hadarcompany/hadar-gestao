"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useBrand } from "@/contexts/brand-context";



export function ThemeToggle({ className = "" }: { className?: string }) {
  const brand = useBrand();
  const [dark, setDark] = useState(false), [ready, setReady] = useState(false);
  useEffect(() => { setDark(document.documentElement.dataset.theme === "dark"); setReady(true); }, []);
  if (brand !== "hadar") return null;
  return <button type="button" disabled={!ready} className={`navy-theme-toggle inline-flex min-h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 ${className}`}
    aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"} title={dark ? "Ativar modo claro" : "Ativar modo escuro"}
    onClick={() => { const next = !dark; setDark(next); document.documentElement.dataset.theme = next ? "dark" : "light"; document.documentElement.style.colorScheme = next ? "dark" : "light"; try { localStorage.setItem("navy-theme", next ? "dark" : "light"); } catch { /* Preference remains available for this session. */ } }}>
    {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}<span>{dark ? "Modo claro" : "Modo escuro"}</span>
  </button>;
}
