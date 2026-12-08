"use client";
// select 변경 시 GET 폼 자동 제출 (JS 가 없어도 '적용' 버튼으로 동작)
export function AutoSubmitSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
