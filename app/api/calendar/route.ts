import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { getCalendarWeeks } from "@/lib/calendar";
import { withMedia } from "@/lib/media";
import { getCurrentWeekRange } from "@/lib/dates";

export async function GET(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/calendar");
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId") || null;
  const anchor = searchParams.get("anchor") || getCurrentWeekRange().start;
  const count = Math.min(6, Math.max(1, parseInt(searchParams.get("count") || "4", 10)));

  const dateField = searchParams.get("dateField") === "dueDate" ? "dueDate" : "publishDate";
  const weeks = await getCalendarWeeks({ clientId, anchorWeekStart: anchor, count, dateField });
  return NextResponse.json(await withMedia({ weeks }));
}
