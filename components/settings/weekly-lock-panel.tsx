"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { apiJson, buttonClass, ErrorNotice, primaryClass } from "@/components/workflows/controls";
import { addDaysToKey, formatDateKeyBR } from "@/lib/dates";

type Settings = { startedWeek: string; enabledSince: string | null };
const url = "/api/weekly-reviews/locking";

export function WeeklyLockPanel() {
  const { refreshProfile } = useAuth();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    apiJson(url)
      .then(result => { if (current) setSettings(result.settings); })
      .catch(error => { if (current) setError(error.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [retry]);

  async function save(enabled: boolean) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiJson(url, "PATCH", { enabled });
      setSettings(result.settings);
      setConfirm(false);
      setNotice(enabled ? "Travamento habilitado." : "Tarefa semanal configurada com o travamento desligado.");
      refreshProfile();
    } catch (error) { setError((error as Error).message); }
    finally { setSaving(false); }
  }

  return <section className="max-w-2xl space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
    <div>
      <h2 className="text-lg font-semibold text-gray-900">Travamento do aplicativo</h2>
      <p className="mt-1 text-sm text-gray-600">Toda sexta-feira a equipe recebe a tarefa de responder em Minha semana, com prazo às 17h (Brasília).</p>
    </div>
    <ErrorNotice error={error} />
    {notice && <p role="status" className="text-sm text-gray-700">{notice}</p>}
    {loading ? <p role="status" className="text-sm text-gray-600">Carregando configuração…</p> :
      error && !settings && !notice ? <button className={buttonClass} onClick={() => setRetry(value => value + 1)}>Tentar novamente</button> :
      <div className="space-y-3 border-t border-gray-200 pt-4">
        <h3 className="font-medium text-gray-900">Exigir a resposta para continuar trabalhando</h3>
        <p className="text-sm text-gray-600">Com o travamento ativo, quem perder o prazo precisa enviar a reflexão para voltar a trabalhar. Isso vale também para administradores.</p>
        {settings?.enabledSince && <p className="text-sm text-gray-700">Primeiro prazo obrigatório em {formatDateKeyBR(addDaysToKey(settings.enabledSince, 4))}.</p>}
        <div className="flex flex-wrap gap-2">
          {settings?.enabledSince
            ? <button className={buttonClass} disabled={saving} onClick={() => void save(false)}>Desativar travamento</button>
            : <>
              {!settings && <button className={buttonClass} disabled={saving} onClick={() => void save(false)}>Configurar só a tarefa</button>}
              <button className={primaryClass} disabled={saving} onClick={() => setConfirm(true)}>Habilitar travamento</button>
            </>}
        </div>
        {confirm && <div className="rounded-lg border border-gray-200 p-3 text-sm text-gray-700">
          <p>Habilitar o travamento para toda a equipe da Hadar, incluindo sua conta?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={buttonClass} disabled={saving} onClick={() => setConfirm(false)}>Voltar</button>
            <button className={primaryClass} disabled={saving} onClick={() => void save(true)}>{saving ? "Salvando…" : "Confirmar"}</button>
          </div>
        </div>}
      </div>}
  </section>;
}
