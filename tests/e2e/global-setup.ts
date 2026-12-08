// @ts-ignore — plain ESM script
import { migrate } from "../../scripts/migrate.mjs";

export default async function setup() {
  await migrate("postgres://pace:REDACTED_LOCAL_PW@127.0.0.1:54329/pace_e2e", { reset: true, log: () => {} });
}
