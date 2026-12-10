// contracts/pds-schema-v3.json(T07) 이 실제 migration 으로 만든 DB 구조와 일치하는지 검증
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
// @ts-ignore — plain ESM script without types
import { introspect, CONTRACT_TABLES } from "../../scripts/introspect.mjs";

const contract = JSON.parse(fs.readFileSync("contracts/pds-schema-v3.json", "utf8"));

describe("schema contract", () => {
  it("T06 계약서 v2 는 그대로 보존된다", () => {
    const v2 = JSON.parse(fs.readFileSync("contracts/pds-schema-v2.json", "utf8"));
    expect(v2.schemaVersion).toBe("2.0.0");
  });

  it("유효한 JSON 이며 필수 섹션을 가진다", () => {
    for (const k of ["schemaVersion", "database", "timeRules", "units", "relationships", "deletionPolicy", "planRevisionPolicy", "completionPolicy", "idempotencyPolicy", "aggregationRules", "exportRules", "authPolicy", "accessControl", "observationPolicy", "tables"]) {
      expect(contract, k).toHaveProperty(k);
    }
    expect(contract.schemaVersion).toBe("3.0.0");
  });

  it("tables 섹션이 실제 DB 카탈로그와 정확히 일치한다", async () => {
    const actual = await introspect(process.env.DATABASE_URL);
    const stripped = Object.fromEntries(
      Object.entries(contract.tables).map(([k, v]: [string, any]) => {
        const { description: _d, ...rest } = v;
        return [k, rest];
      }),
    );
    expect(stripped).toEqual(actual);
  });

  it("Drizzle 스키마의 테이블·컬럼이 계약서와 일치한다", () => {
    const drizzleTables = Object.values(schema).filter((v: any) => v && typeof v === "object" && Symbol.for("drizzle:IsDrizzleTable") in v);
    const names = drizzleTables.map((t: any) => getTableConfig(t).name).sort();
    expect(names).toEqual([...CONTRACT_TABLES].sort());
    for (const t of drizzleTables) {
      const cfg = getTableConfig(t as any);
      const cols = cfg.columns.map((c) => c.name).sort();
      expect(cols, cfg.name).toEqual(contract.tables[cfg.name].columns.map((c: any) => c.name).sort());
    }
  });
});
