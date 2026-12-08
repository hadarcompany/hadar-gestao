"use client";
import { useBrand } from "@/contexts/brand-context";
interface LogoProps { className?: string; width?: number; height?: number; inverse?: boolean }

export function Logo({ className = "text-accent-dark", width = 140, height = 42, inverse = false }: LogoProps) {
  const brand = useBrand();
  if (brand === "insider") return <svg viewBox="143 141 1633 409" width={width} height={height} className={className} role="img" aria-label="Insider"><image href="/brand/insider-logo.png" width="1920" height="706" /></svg>;
  if (inverse) return <img src="/brand/navy/navy-logo-horizontal-branco.svg" width={width} height={height} className={`${className} object-contain`} alt="Navy App" />;
  return <span role="img" aria-label="Navy App" className={`inline-flex shrink-0 ${className}`} style={{ width, height }}><img src="/brand/navy/navy-logo-horizontal-escuro.svg" width={width} height={height} className="navy-logo-light object-contain" alt="" /><img src="/brand/navy/navy-logo-horizontal-branco.svg" width={width} height={height} className="navy-logo-dark object-contain" alt="" /></span>;
}
