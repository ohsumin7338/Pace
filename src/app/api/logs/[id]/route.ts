import { zUuid } from "@/lib/validation";
import { deleteLog, updateLog } from "@/server/logs";
import { authed, readJson } from "@/server/http";

type P = { id: string };
export const PATCH = authed<P>(async (req, { id }, user) => updateLog(user.id, zUuid.parse(id), await readJson(req)));
export const DELETE = authed<P>(async (_req, { id }, user) => deleteLog(user.id, zUuid.parse(id)));
