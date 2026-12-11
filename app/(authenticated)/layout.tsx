"use client";

import { useBrand, useInstance } from "@/contexts/brand-context";
import { ThemeToggle } from "@/components/brand/theme-toggle";
import { LoadingScreen } from "@/components/brand/loading-screen";
import { useAuth } from "@/contexts/auth-context";
import { useRouter } from "next/navigation";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Sidebar } from "@/components/sidebar";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { LabelsProvider } from "@/contexts/labels-context";
import { AreasProvider } from "@/contexts/areas-context";
import dynamic from "next/dynamic";
const AssistantPanel = dynamic(() => import("@/components/assistant/assistant-panel").then(module => module.AssistantPanel), { ssr: false });
import { canVisitPage, homeForUser } from "@/lib/page-access";
import Link from "next/link";

export default function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brand = useBrand();
  const instance = useInstance();
  const { user, isLoading, profileError, retryProfile, refreshProfile, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [dataVersion, setDataVersion] = useState(0);
  const teamSettings = brand === "hadar" || pathname.startsWith("/configuracoes") || pathname === "/equipe" || pathname === "/meu-trabalho" || ["/clientes", "/servicos", "/projetos", "/calendario", "/tarefas", "/tarefas-recorrentes", "/chat-equipe"].some(path => pathname.startsWith(path));
  const [teamMenuOpen, setTeamMenuOpen] = useState(false);
  useEffect(() => { setTeamMenuOpen(false); }, [pathname]);
  const pageAllowed = !!user && canVisitPage(user, pathname);
  const pending = user?.weeklyCheckin?.pendingWeek;
  const weeklyBlocked = !!pending && pathname !== "/minha-semana" && !(user?.role === "ADMIN" && pathname === "/configuracoes");

  useEffect(() => {
    if (instance !== "hadar" || !user?.id) return;
    const refresh = () => { if (document.visibilityState === "visible") refreshProfile(); };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [instance, user?.id, refreshProfile]);

  useEffect(() => {
    const refreshPage = () => setDataVersion((version) => version + 1);
    window.addEventListener("hadar:assistant-updated", refreshPage);
    return () => window.removeEventListener("hadar:assistant-updated", refreshPage);
  }, []);

  useEffect(() => {
    if (!isLoading && !user && !profileError) {
      router.push("/login");
    }
  }, [isLoading, user, router, profileError]);

  useEffect(() => {
    if (!isLoading && user && !pageAllowed && !weeklyBlocked) {
      router.replace(homeForUser(user));
    }
  }, [pageAllowed, isLoading, router, user, weeklyBlocked]);

  if (isLoading) {
    return brand === "hadar" ? <LoadingScreen /> : <div className="flex items-center justify-center h-screen bg-[#f5f5f4]"><div className="w-8 h-8 border-2 border-accent-light border-t-transparent rounded-full animate-spin" /></div>;
  }

  if (!user && profileError) return <main className="mx-auto max-w-md p-8"><h1 className="text-xl font-semibold">Não foi possível carregar sua conta</h1><p role="alert" className="mt-3 text-sm text-gray-600">{profileError}</p><button className="mt-5 rounded-lg bg-accent px-4 py-2 text-white" onClick={retryProfile}>Tentar novamente</button></main>;
  if (!user) return null;
  if (weeklyBlocked) return <main className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-10">
    <section className="w-full rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
      <h1 className="text-xl font-semibold text-gray-900">Responda antes de continuar trabalhando</h1>
      <p className="mt-2 text-sm text-gray-600">Sua revisão semanal está pendente. Envie a resposta em Minha semana para liberar o aplicativo.</p>
      <Link className="mt-5 inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white" href="/minha-semana">Responder Minha semana</Link>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        {user.role === "ADMIN" && <Link href="/configuracoes?tab=travamento" className="text-accent-dark underline">Configurar travamento</Link>}
        <button type="button" onClick={() => void signOut()} className="text-gray-600 underline">Sair</button>
      </div>
    </section>
  </main>;
  if (!pageAllowed) return null;

  return (
    <LabelsProvider>
      <AreasProvider>
      <div data-team-menu-open={teamMenuOpen} className={`flex min-h-screen${pathname.startsWith("/publicacoes") ? " social-shell" : pathname.startsWith("/financeiro") ? " finance-shell" : ""}${teamSettings ? " team-settings-shell" : ""}`}>
        {teamSettings && <button type="button" className="team-mobile-menu" aria-label={teamMenuOpen ? "Fechar menu" : "Abrir menu"} aria-expanded={teamMenuOpen} onClick={() => setTeamMenuOpen(open => !open)}>Menu</button>}
        <Sidebar />
        <main className="min-w-0 flex-1 ml-60 px-8 pb-8">
          <header className="app-topbar sticky top-0 z-40 -mx-8 mb-6 px-8 py-3 flex items-center justify-end gap-3 bg-[#f5f5f4]/85 backdrop-blur border-b border-gray-200/70">
            {brand === "hadar" && <div className="navy-location" aria-label="Localização"><span>Navy App</span><span aria-hidden="true">/</span><span>{({ dashboard: "Visão geral", tarefas: "Tarefas", "tarefas-recorrentes": "Recorrências", projetos: "Projetos", "meu-trabalho": "Meu trabalho", "chat-equipe": "Chat da equipe", calendario: "Calendário", publicacoes: "Publicações", "minha-semana": "Minha semana", clientes: "Clientes", financeiro: "Financeiro", pipeline: "Pipeline", configuracoes: "Configurações", onboarding: "Onboarding", equipe: "Equipe", servicos: "Serviços", metas: "Metas", "meta-ads": "Meta Ads", whatsapp: "WhatsApp", nps: "NPS" } as Record<string, string>)[pathname.split("/")[1]] || "Gestão"}</span></div>}
            {brand === "hadar" ? <img className="navy-mobile-product" src="/brand/navy/navy-icone-violeta.svg" width={30} height={30} alt="Navy App" /> : (pathname.startsWith("/publicacoes") || pathname.startsWith("/financeiro")) && <span className="social-mobile-brand">Hadar Gestão</span>}
            <ThemeToggle /><NotificationBell />
          </header>
          <div className={brand === "hadar" ? "navy-app-content" : undefined} key={dataVersion}>{children}</div>
        </main>
        {!pathname.startsWith("/chat-equipe") && <AssistantPanel />}
      </div>
      </AreasProvider>
    </LabelsProvider>
  );
}
