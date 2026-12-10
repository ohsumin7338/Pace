import { createPlan, listPlans } from "@/server/plans";
import { authed, json, readJson } from "@/server/http";

export const GET = authed(async (_req, _p, user) => ({ items: await listPlans(user.id) }));
export const POST = authed(async (req, _p, user) => json(await createPlan(user.id, await readJson(req)), 201));
