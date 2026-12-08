export const TASK_COLUMN_OPTIONS = [
  { key: "status", label: "Status" },
  { key: "priority", label: "Prioridade" },
  { key: "labels", label: "Etiquetas" },
  { key: "client", label: "Cliente" },
  { key: "assignee", label: "Responsável" },
  { key: "dueDate", label: "Prazo" },
  { key: "publishDate", label: "Publicação" },
] as const;

export type TaskColumnKey = (typeof TASK_COLUMN_OPTIONS)[number]["key"];

export const DEFAULT_TASK_COLUMNS: TaskColumnKey[] = TASK_COLUMN_OPTIONS.map(({ key }) => key);

/** Shared arithmetic keeps header and rows aligned when columns/breakpoints change. */
export function taskTableWidths(columns: TaskColumnKey[], showClient = true, showLabels = true, reorderable = false) {
  const widths: Record<TaskColumnKey, number> = { status: 176, priority: 88, labels: 200, client: 160, assignee: 160, dueDate: 96, publishDate: 96 };
  function minimum(client: boolean, labels: boolean) {
    const visible = columns.filter(key => (key !== "client" || client && showClient) && (key !== "labels" || labels && showLabels));
    const minimumWidth = 24 + 17 + 320 + 220 + (reorderable ? 36 : 0) + visible.reduce((total, key) => total + widths[key], 0) + 12 * (visible.length + 2);
    return visible.includes("status") ? `calc(${minimumWidth}px + var(--task-status-extra, 0px))` : `${minimumWidth}px`;
  }
  return { "--task-min": minimum(false, false), "--task-min-sm": minimum(true, false), "--task-min-lg": minimum(true, true) } as import("react").CSSProperties;
}

export function isTaskColumnKey(value: unknown): value is TaskColumnKey {
  return TASK_COLUMN_OPTIONS.some(({ key }) => key === value);
}
