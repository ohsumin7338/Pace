import { listTags } from "@/server/tasks";
import { handler } from "@/server/http";

export const GET = handler(async () => ({ items: await listTags() }));
