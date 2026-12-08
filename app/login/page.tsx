"use client";

import { useState } from "react";
import { Logo } from "@/components/logo";
import Link from "next/link";
import { useBrand } from "@/contexts/brand-context";
import { LoadingScreen } from "@/components/brand/loading-screen";
import { ThemeToggle } from "@/components/brand/theme-toggle";

export default function LoginPage() {
  const brand = useBrand();
  const labelClass = brand === "hadar" ? "mb-2 block text-sm font-medium text-gray-600" : "block text-xs text-gray-500 mb-1.5 uppercase tracking-wider"; // taste-skill-ignore: preserve the existing Insider labels; Navy uses sentence case.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      if (!res.ok) { const data = await res.json().catch(() => ({})); setError(data.error ?? "Email ou senha incorretos"); }
      else window.location.assign("/");
    } catch { setError("Não foi possível entrar. Confira sua conexão e tente novamente."); }
    finally { setLoading(false); }

  }

  return (
    <div className="navy-login min-h-screen flex items-center justify-center bg-background">
      {brand === "hadar" && loading && <LoadingScreen label="Entrando no Navy App…" />}
      {brand === "hadar" && <><div className="absolute right-5 top-5 z-10"><ThemeToggle /></div><aside className="navy-login-visual" aria-label="Navy App"><Logo inverse width={280} height={70} /><p>Navegar a operação da agência.</p></aside></>}
      <div className="navy-login-form w-full max-w-sm">
        <div className={brand === "hadar" ? "mb-8 flex justify-center md:hidden" : "flex justify-center mb-10"}>
          <Logo width={200} height={60} className="text-accent-dark" />
        </div>

        {brand === "hadar" && <><h1 className="text-2xl font-semibold text-gray-900">Acesse sua conta</h1><p className="mt-2 text-sm text-gray-600">Entre para acompanhar a operação da sua agência.</p></>}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className={labelClass}>
              Email
            </label>
            <input
              id="login-email" autoComplete="username" type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-2.5 bg-gray-100 border border-gray-200 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:border-accent-dark/50 focus:ring-1 focus:ring-accent-dark/20 transition-colors"
              placeholder="seu@email.com"
              required
            />
          </div>

          <div>
            <label htmlFor="login-password" className={labelClass}>
              Senha
            </label>
            <input
              id="login-password" autoComplete="current-password" type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 bg-gray-100 border border-gray-200 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:border-accent-dark/50 focus:ring-1 focus:ring-accent-dark/20 transition-colors"
              placeholder="********"
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-red-600 text-sm">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-accent hover:bg-accent-dark disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors"
          >
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>
        <nav aria-label="Informações sobre dados pessoais" className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-gray-600">
          <Link href="/privacidade" className="underline underline-offset-4 hover:text-gray-900">Privacidade</Link>
          <Link href="/exclusao-de-dados" className="underline underline-offset-4 hover:text-gray-900">Exclusão de dados</Link>
        </nav>
      </div>
    </div>
  );
}
