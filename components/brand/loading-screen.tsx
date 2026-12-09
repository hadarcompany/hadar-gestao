"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBrand } from "@/contexts/brand-context";
import { Loader2 } from "lucide-react";

export function LoadingScreen({ label = "Carregando aplicativo…" }: { label?: string }) {
  const brand = useBrand();
  const [mounted, setMounted] = useState(false);
  const screenRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!mounted || brand !== "hadar") return;
    const previous = document.activeElement as HTMLElement | null;
    const focus = () => { if (Array.from(document.querySelectorAll(".navy-loading-screen")).at(-1) !== screenRef.current) return; if (!screenRef.current?.contains(document.activeElement)) screenRef.current?.focus({ preventScroll: true }); };
    focus(); document.addEventListener("focusin", focus);
    return () => { document.removeEventListener("focusin", focus); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [mounted, brand]);
  if (brand === "insider") return <div role="status" className="flex min-h-48 items-center justify-center gap-3 text-sm text-gray-600"><Loader2 className="animate-spin text-accent motion-reduce:animate-none" size={24} aria-hidden="true" />{label}</div>;
  const screen = <div ref={screenRef} tabIndex={-1} onKeyDown={e => { if (e.key === "Tab") e.preventDefault(); }} className="navy-loading-screen" role="status" aria-label="Navy App — carregando" aria-live="polite" aria-busy="true">
    <div className="navy-loading-logo" role="img" aria-label="Navy App"><img src="/brand/navy/navy-logo-horizontal-escuro.svg" className="navy-logo-light" width={256} height={64} alt="" /><img src="/brand/navy/navy-logo-horizontal-branco.svg" className="navy-logo-dark" width={256} height={64} alt="" /></div>
    <p className="mt-6 text-sm text-gray-600">{label}</p><div className="navy-loading-track" aria-hidden="true"><span /></div>
  </div>;
  return mounted ? createPortal(screen, document.body) : screen;
}

/** Loading data stays inside its section, without a portal or a focus trap. */
export function InlineBrandLoading({ label = "Carregando…" }: { label?: string }) {
  return <div className="navy-inline-loading" role="status" aria-live="polite" aria-busy="true">
    <div aria-hidden="true"><img src="/brand/navy/navy-logo-horizontal-escuro.svg" className="navy-logo-light" width={112} height={28} alt="" /><img src="/brand/navy/navy-logo-horizontal-branco.svg" className="navy-logo-dark" width={112} height={28} alt="" /></div>
    <span>{label}</span><span className="navy-inline-loading-track" aria-hidden="true"><span /></span>
  </div>;
}

/** Keeps other instances' exact existing loading markup. */
export function BrandLoading({ label, children }: { label: string; children: React.ReactNode }) {
  return useBrand() === "hadar" ? <InlineBrandLoading label={label} /> : <>{children}</>;
}
