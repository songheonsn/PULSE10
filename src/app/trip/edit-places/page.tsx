/**
 * S4 장소 추가·삭제 (F-09).
 * 지금은 S3와 같은 부산 샘플 초안에서 시작한다. 화면 사이 초안 전달(F-01의 초안 저장소)이
 * main에 들어오면 S3에서 보던 초안을 받아 열도록 바꾼다.
 */
import type { Metadata } from "next";
import { PlaceEditor } from "@/components/trip/PlaceEditor";
import { busanSample } from "@/lib/sample";

export const metadata: Metadata = {
  title: "장소 추가·삭제 · PULSE10",
};

export default function EditPlacesPage() {
  return <PlaceEditor draft={busanSample.generatedDraft} backHref="/" />;
}
