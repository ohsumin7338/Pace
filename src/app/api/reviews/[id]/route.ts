import { zUuid } from "@/lib/validation";
import { getReview, updateReview } from "@/server/reviews";
import { authed, readJson } from "@/server/http";

type P = { id: string };
export const GET = authed<P>(async (_req, { id }, user) => getReview(user.id, zUuid.parse(id)));
export const PATCH = authed<P>(async (req, { id }, user) => updateReview(user.id, zUuid.parse(id), await readJson(req)));
