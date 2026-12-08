"use client";
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";

export function ErrorState({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  return (
    <div role="alert" className="card mx-auto mt-6 max-w-xl p-6">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
        <div>
          <h2 className="section-title">서버 데이터를 불러오지 못했습니다</h2>
          <p className="mt-1 text-sm text-muted">
            데이터베이스 연결 또는 서버 처리 중 문제가 발생했습니다. 임시 데이터나 이전 화면을 대신 보여 주지 않습니다.
            잠시 후 다시 시도하세요.
          </p>
          {error.digest && <p className="mt-2 text-xs text-muted">오류 참조 코드: {error.digest}</p>}
          <button
            type="button"
            className="btn-primary mt-4"
            onClick={() =>
              startTransition(() => {
                router.refresh();
                reset();
              })
            }
          >
            <RotateCw className="size-4" aria-hidden /> 다시 시도
          </button>
        </div>
      </div>
    </div>
  );
}
