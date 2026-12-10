import { zUuid } from "@/lib/validation";
import { recordDay } from "@/server/observation";
import { authed, readJson } from "@/server/http";

export const POST = authed<{ id: string }>(async (req, { id }, user) => recordDay(user.id, zUuid.parse(id), await readJson(req)));
