import { zUuid } from "@/lib/validation";
import { uncompleteTask } from "@/server/completion";
import { authed, json, readJson } from "@/server/http";

export const POST = authed<{ id: string }>(async (req, { id }, user) => {
  const r = await uncompleteTask(user.id, zUuid.parse(id), req.headers.get("idempotency-key"), await readJson(req));
  return json(r.body, r.status, r.body.replayed ? { "Idempotent-Replayed": "true" } : {});
});
