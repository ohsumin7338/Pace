import { createTask, listTasks } from "@/server/tasks";
import { handler, json, readJson, searchParamsObject } from "@/server/http";

export const GET = handler(async (req) => listTasks(searchParamsObject(req)));
export const POST = handler(async (req) => json(await createTask(await readJson(req)), 201));
