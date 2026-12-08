import { createLog, listLogs } from "@/server/logs";
import { handler, json, readJson, searchParamsObject } from "@/server/http";

export const GET = handler(async (req) => {
  const p = searchParamsObject(req);
  return { items: await listLogs({ taskId: p.taskId, planId: p.planId, running: p.running === "true" }) };
});
export const POST = handler(async (req) => json(await createLog(await readJson(req)), 201));
