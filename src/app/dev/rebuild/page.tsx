/**
 * /dev/rebuild — F-14 동선 다시 짜기 확인 화면 (부산 샘플, 임시 F-05 연결).
 * 실제 S4·S6 경로가 연결되면 지운다.
 */
import { RebuildCheck } from "./RebuildCheck";

export default function RebuildCheckPage() {
  return (
    <main className="page">
      <p className="sample-note">F-14 확인용 · 부산 샘플 · 임시 F-05 연결</p>
      <RebuildCheck />
    </main>
  );
}
