import { zUuid } from "@/lib/validation";
import { stopLog } from "@/server/logs";
import { handler, readJson } from "@/server/http";

export const POST = handler<{ id: string }>(async (req, { id }) => stopLog(zUuid.parse(id), await readJson(req)));
