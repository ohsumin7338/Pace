import { getEvidence } from "@/server/stats";
import { authed, searchParamsObject } from "@/server/http";

export const GET = authed<{ metric: string }>(async (req, { metric }, user) => getEvidence(user.id, metric, searchParamsObject(req)));
