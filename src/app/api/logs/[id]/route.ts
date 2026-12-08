import { zUuid } from "@/lib/validation";
import { deleteLog, updateLog } from "@/server/logs";
import { handler, readJson } from "@/server/http";

type P = { id: string };
export const PATCH = handler<P>(async (req, { id }) => updateLog(zUuid.parse(id), await readJson(req)));
export const DELETE = handler<P>(async (_req, { id }) => deleteLog(zUuid.parse(id)));
