import { z } from "zod";
import { zUuid } from "@/lib/validation";
import { deleteTask, getTask, updateTask } from "@/server/tasks";
import { listLogs } from "@/server/logs";
import { authed, readJson } from "@/server/http";

type P = { id: string };
export const GET = authed<P>(async (_req, { id }, user) => {
  const tid = zUuid.parse(id);
  const detail = await getTask(user.id, tid);
  return { ...detail, logs: await listLogs(user.id, { taskId: tid }) };
});
export const PATCH = authed<P>(async (req, { id }, user) => updateTask(user.id, zUuid.parse(id), await readJson(req)));
export const DELETE = authed<P>(async (req, { id }, user) => {
  const v = new URL(req.url).searchParams.get("expectedVersion");
  return deleteTask(user.id, zUuid.parse(id), v === null ? undefined : z.coerce.number().int().min(1).parse(v));
});
