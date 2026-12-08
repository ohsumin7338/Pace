import { zUuid } from "@/lib/validation";
import { listRevisions } from "@/server/plans";
import { handler } from "@/server/http";

export const GET = handler<{ id: string }>(async (_req, { id }) => ({ items: await listRevisions(zUuid.parse(id)) }));
