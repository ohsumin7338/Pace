import { exportAll } from "@/server/export";
import { authed } from "@/server/http";
import { todayKst } from "@/lib/time";

// 본인 데이터만: 범위는 세션 사용자로 서버가 결정
export const GET = authed(async (_req, _p, user) => {
  const data = await exportAll(user.id);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="pace-export-${todayKst()}.json"`,
    },
  });
});
