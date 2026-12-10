import { createTask, listTasks } from "@/server/tasks";
import { authed, json, readJson, searchParamsObject } from "@/server/http";

export const GET = authed(async (req, _p, user) => listTasks(user.id, searchParamsObject(req)));
export const POST = authed(async (req, _p, user) => json(await createTask(user.id, await readJson(req)), 201));
