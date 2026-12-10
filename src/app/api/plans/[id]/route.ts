import { zUuid } from "@/lib/validation";
import { getPlan, updatePlan } from "@/server/plans";
import { authed, readJson } from "@/server/http";

type P = { id: string };
export const GET = authed<P>(async (_req, { id }, user) => getPlan(user.id, zUuid.parse(id)));
export const PATCH = authed<P>(async (req, { id }, user) => updatePlan(user.id, zUuid.parse(id), await readJson(req)));
