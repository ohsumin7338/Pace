import { zUuid } from "@/lib/validation";
import { listRevisions } from "@/server/plans";
import { authed } from "@/server/http";

export const GET = authed<{ id: string }>(async (_req, { id }, user) => ({ items: await listRevisions(user.id, zUuid.parse(id)) }));
