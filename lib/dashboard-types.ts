import type { TaskData } from "./types";

export interface DashboardData {
  range: { from: string; to: string };
  stats: { pending: number; inProgress: number; overdue: number; completedInRange: number };
  overview?: {
    open: number;
    inReview: number;
    scheduled: number | null;
    week: { total: number; completed: number; types?: Array<{ type: string; total: number; completed: number }> };
    agenda: Array<{ id: string; title: string; status: string; client: { name: string } | null }>;
    trend: Array<{ start: string; completed: number }>;
  };
  nextDeliveries: TaskData[];
  upcomingRenewals: Array<{ id: string; name: string; logoUrl?: string | null; renewalDate: string }>;
  financialSummary: null | {
    synchronization?: { configured: boolean; checked: number; updated: number; failed: number; remaining: number; finishedAt: string };
    month: number; year: number;
    received: number; pending: number; overdue: number; expenses: number; result: number;
    overdueClients: Array<{ id: string; name: string; logoUrl?: string | null; amount: number; dueDate: string }>;
    upcomingCharges: Array<{ id: string; amount: number; dueDate: string; client: { id: string; name: string; logoUrl?: string | null } }>;
  };
}
