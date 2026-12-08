import { zUuid } from "@/lib/validation";
import { getReview, updateReview } from "@/server/reviews";
import { handler, readJson } from "@/server/http";

type P = { id: string };
export const GET = handler<P>(async (_req, { id }) => getReview(zUuid.parse(id)));
export const PATCH = handler<P>(async (req, { id }) => updateReview(zUuid.parse(id), await readJson(req)));
