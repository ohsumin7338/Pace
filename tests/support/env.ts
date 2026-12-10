import { config } from "dotenv";
config({ path: ".env.test", override: true, quiet: true });
process.env.PG_POOL_MAX = "10";
// 앱 쓰기 요청 제한(인스턴스 메모리)은 테스트 한 파일 안의 수백 건 쓰기와 충돌하므로 테스트에서만 크게 둔다.
// 로그인·가입 제한(Better Auth, DB 저장)은 켜 둔 채 요청마다 다른 테스트용 IP(TEST-NET 203.0.113.0/24 등)를 써서 검증한다.
process.env.PACE_WRITE_LIMIT_PER_MIN = "100000";
