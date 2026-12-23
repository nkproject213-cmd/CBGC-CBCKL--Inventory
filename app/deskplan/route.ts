import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { renderDeskplan } from "@/lib/deskplan";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) redirect("/admin/login");

  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  };

  // The floor plan and control points are server configuration. Never place
  // them in the public assets, a NEXT_PUBLIC variable or a static response.
  const room = process.env.INVENTORY_DESKPLAN_ROOM;
  if (!room) {
    return new Response("<!doctype html><html lang='ko'><meta charset='utf-8'><title>3D 책상 배치</title><p>도면 설정을 불러올 수 없습니다. 관리자에게 문의해 주세요.</p></html>", { status: 503, headers });
  }
  return new Response(renderDeskplan(room), { headers });
}
