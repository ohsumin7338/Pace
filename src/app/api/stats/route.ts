import { getStats } from "@/server/stats";
import { handler, searchParamsObject } from "@/server/http";

export const GET = handler(async (req) => getStats(searchParamsObject(req)));
