import { createLog, listLogs } from "@/server/logs";
import { authed, json, readJson, searchParamsObject } from "@/server/http";

export const GET = authed(async (req, _p, user) => {
  const p = searchParamsObject(req);
  return { items: await listLogs(user.id, { taskId: p.taskId, planId: p.planId, running: p.running === "true" }) };
});
export const POST = authed(async (req, _p, user) => json(await createLog(user.id, await readJson(req)), 201));
