/** S7 내 일정 (F-17). 저장(F-16) 성공 후 도착하고, 카드를 고르면 S3로 간다. */
import type { Metadata } from "next";
import { SavedTripList } from "@/components/saved-trips/SavedTripList";

export const metadata: Metadata = {
  title: "내 일정 · PULSE10",
};

export default function SavedTripsPage() {
  return <SavedTripList />;
}
