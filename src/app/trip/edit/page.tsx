/** S5 동선 직접 수정 (F-12·F-13) */
import type { Metadata } from "next";
import { ManualEditor } from "@/components/manual-edit/ManualEditor";

export const metadata: Metadata = {
  title: "동선 직접 수정 · PULSE10",
};

export default function ManualEditPage() {
  return <ManualEditor />;
}
