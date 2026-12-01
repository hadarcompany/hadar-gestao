export default function LoadingPage() {
  return <div role="status" aria-label="Carregando página" className="space-y-5 py-3"><div className="h-6 w-44 animate-pulse rounded bg-gray-200 motion-reduce:animate-none" /><div className="h-11 w-full animate-pulse rounded-lg bg-gray-100 motion-reduce:animate-none" /><div className="h-48 w-full animate-pulse rounded-xl border border-gray-200 bg-white motion-reduce:animate-none" /><span className="sr-only">Carregando…</span></div>;
}
