import { zUuid } from "@/lib/validation";
import { stopLog } from "@/server/logs";
import { authed, readJson } from "@/server/http";

export const POST = authed<{ id: string }>(async (req, { id }, user) => stopLog(user.id, zUuid.parse(id), await readJson(req)));
