import { createPlan, listPlans } from "@/server/plans";
import { handler, json, readJson } from "@/server/http";

export const GET = handler(async () => ({ items: await listPlans() }));
export const POST = handler(async (req) => json(await createPlan(await readJson(req)), 201));
