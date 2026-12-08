import { config } from "dotenv";
config({ path: ".env.test", override: true, quiet: true });
process.env.PG_POOL_MAX = "10";
