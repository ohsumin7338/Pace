import { zUuid } from "@/lib/validation";
import { getPlan, updatePlan } from "@/server/plans";
import { handler, readJson } from "@/server/http";

type P = { id: string };
export const GET = handler<P>(async (_req, { id }) => getPlan(zUuid.parse(id)));
export const PATCH = handler<P>(async (req, { id }) => updatePlan(zUuid.parse(id), await readJson(req)));
