import { listTags } from "@/server/tasks";
import { authed } from "@/server/http";

export const GET = authed(async (_req, _p, user) => ({ items: await listTags(user.id) }));
