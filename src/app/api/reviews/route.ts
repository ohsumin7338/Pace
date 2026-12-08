import { createReview, listReviews } from "@/server/reviews";
import { handler, json, readJson, searchParamsObject } from "@/server/http";

export const GET = handler(async (req) => ({ items: await listReviews({ planId: searchParamsObject(req).planId }) }));
export const POST = handler(async (req) => json(await createReview(await readJson(req)), 201));
