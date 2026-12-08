import { zUuid } from "@/lib/validation";
import { completeTask } from "@/server/completion";
import { handler, json, readJson } from "@/server/http";

export const POST = handler<{ id: string }>(async (req, { id }) => {
  const r = await completeTask(zUuid.parse(id), req.headers.get("idempotency-key"), await readJson(req));
  return json(r.body, r.status, r.body.replayed ? { "Idempotent-Replayed": "true" } : {});
});
