import { planDay } from "@/server/observation";
import { authed, json, readJson } from "@/server/http";

// 날짜·차수는 서버가 정한다(본문에 날짜를 받지 않음)
export const POST = authed(async (req, _p, user) => json(await planDay(user.id, await readJson(req)), 201));
