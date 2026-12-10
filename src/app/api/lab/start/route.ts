import { startRun } from "@/server/observation";
import { authed, json } from "@/server/http";

export const POST = authed(async (_req, _p, user) => json(await startRun(user.id), 201));
