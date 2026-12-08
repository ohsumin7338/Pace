import { z } from "zod";
import { zUuid } from "@/lib/validation";
import { deleteTask, getTask, updateTask } from "@/server/tasks";
import { listLogs } from "@/server/logs";
import { handler, readJson } from "@/server/http";

type P = { id: string };
export const GET = handler<P>(async (_req, { id }) => {
  const tid = zUuid.parse(id);
  const detail = await getTask(tid);
  return { ...detail, logs: await listLogs({ taskId: tid }) };
});
export const PATCH = handler<P>(async (req, { id }) => updateTask(zUuid.parse(id), await readJson(req)));
export const DELETE = handler<P>(async (req, { id }) => {
  const v = new URL(req.url).searchParams.get("expectedVersion");
  return deleteTask(zUuid.parse(id), v === null ? undefined : z.coerce.number().int().min(1).parse(v));
});
