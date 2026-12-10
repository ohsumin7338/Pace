import { getLab } from "@/server/observation";
import { authed } from "@/server/http";

export const GET = authed(async (_req, _p, user) => getLab(user.id));
