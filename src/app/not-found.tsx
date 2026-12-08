import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-6 max-w-xl p-6">
      <h1 className="section-title">찾을 수 없는 페이지입니다</h1>
      <p className="mt-1 text-sm text-muted">주소가 잘못되었거나 삭제된 기록입니다.</p>
      <Link href="/" className="btn-primary mt-4">대시보드로 이동</Link>
    </div>
  );
}
