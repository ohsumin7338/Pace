import { exportAll } from "@/server/export";
import { handler } from "@/server/http";
import { todayKst } from "@/lib/time";

export const GET = handler(async () => {
  const data = await exportAll();
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="pace-export-${todayKst()}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
