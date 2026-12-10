import { getStats } from "@/server/stats";
import { authed, searchParamsObject } from "@/server/http";

export const GET = authed(async (req, _p, user) => getStats(user.id, searchParamsObject(req)));
