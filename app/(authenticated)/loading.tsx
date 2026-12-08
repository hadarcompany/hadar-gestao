import { TaskLoading } from "@/components/tasks/task-loading";

export default function LoadingPage() {
  return <div className="space-y-5 py-3"><TaskLoading compact label="Carregando página…" /><div aria-hidden="true" className="h-6 w-44 animate-pulse rounded bg-gray-200 motion-reduce:animate-none" /><div aria-hidden="true" className="h-11 w-full animate-pulse rounded-lg bg-gray-100 motion-reduce:animate-none" /><div aria-hidden="true" className="h-48 w-full animate-pulse rounded-xl border border-gray-200 bg-white motion-reduce:animate-none" /></div>;
}
