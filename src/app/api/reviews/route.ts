import { createReview, listReviews } from "@/server/reviews";
import { authed, json, readJson, searchParamsObject } from "@/server/http";

export const GET = authed(async (req, _p, user) => ({ items: await listReviews(user.id, { planId: searchParamsObject(req).planId }) }));
export const POST = authed(async (req, _p, user) => json(await createReview(user.id, await readJson(req)), 201));
