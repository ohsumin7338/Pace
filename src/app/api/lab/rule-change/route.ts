import { changeRule } from "@/server/observation";
import { authed, json, readJson } from "@/server/http";

export const POST = authed(async (req, _p, user) => json(await changeRule(user.id, await readJson(req)), 201));
