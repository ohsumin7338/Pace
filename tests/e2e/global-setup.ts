// @ts-ignore — plain ESM script
import { migrate } from "../../scripts/migrate.mjs";
import { e2eDatabaseUrl } from "../support/e2e-db";

export default async function setup() {
  await migrate(e2eDatabaseUrl(), { reset: true, log: () => {} });
}
