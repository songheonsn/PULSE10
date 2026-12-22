/**
 * 국내 버스·지하철 이동시간 안내 (S3·S5·S6 타임라인 공용, 브라우저·서버 공용 순수 함수).
 *
 * 국내 대중교통 이동시간은 카카오맵 대중교통 경로 조회로 얻는다. 이 API는 출발 시각을 받지 않아
 * 조회한 시점의 대중교통 기준 값이고, 여행 당일 시간표·배차를 반영하지 않는다.
 * 그 사실을 사용자가 오해하지 않도록 국내 버스·지하철 구간이 있는 날의 타임라인 끝에 안내한다.
 * 해외 대중교통(Google Routes)은 여행 당일 출발 시각으로 조회하므로 안내하지 않는다.
 */
import { isInSouthKorea } from "@/lib/places/region";
import type { DaySchedule } from "@/lib/trip";

export const DOMESTIC_TRANSIT_NOTICE = "버스·지하철 이동시간은 조회한 때의 대중교통 기준이에요. 여행 당일 시간표·배차와 다를 수 있어요.";

/** 그날 타임라인에 국내(출발·도착 모두 대한민국) 버스·지하철 구간이 있는지 */
export function hasDomesticTransitLeg(day: DaySchedule): boolean {
  return day.entries.some((entry, k) => {
    const mode = entry.item.travel_mode;
    if (k === 0 || (mode !== "bus" && mode !== "subway")) return false;
    return isInSouthKorea(day.entries[k - 1].place) && isInSouthKorea(entry.place);
  });
}
