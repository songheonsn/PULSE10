/** S6 수정 결과 확인 (F-14 결과 표시, F-15·F-16 예정) */
import type { Metadata } from "next";
import { EditResultScreen } from "@/components/edit-result/EditResultScreen";
import { parseEditSource } from "@/lib/edit-result/routes";

export const metadata: Metadata = {
  title: "수정 결과 확인 · PULSE10",
};

export default async function EditResultPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { from } = await searchParams;
  return <EditResultScreen source={parseEditSource(from)} />;
}
