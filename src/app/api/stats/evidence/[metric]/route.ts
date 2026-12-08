import { getEvidence } from "@/server/stats";
import { handler, searchParamsObject } from "@/server/http";

export const GET = handler<{ metric: string }>(async (req, { metric }) => getEvidence(metric, searchParamsObject(req)));
