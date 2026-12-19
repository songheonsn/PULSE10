/**
 * 좌표 사이 직선거리와 개발용 어림 규칙. 브라우저·서버 공용 순수 함수.
 *
 * - estimateDevLeg는 실제 이동 정보가 아니다. 서버가 TRAVEL_TIME_PROVIDER=dev(개발 서버 전용)일 때만 응답에 쓰고,
 *   응답 source를 "dev_estimate"로 표시한다. 화면은 이 값을 실제 소요시간처럼 안내하지 않는다.
 * - 동선 계획 단계(plan-itinerary)는 조회하지 않은 후보 밖 구간의 순서 비교용으로만 직선거리를 쓴다.
 *   그 값은 일정에 저장되거나 화면에 나오지 않는다. 확정 일정의 구간은 모두 실제 조회 값이다.
 */
import type { LatLng, TravelLeg } from "@/types";

/** 두 좌표 사이 직선거리(km) */
export function distanceKm(from: LatLng, to: LatLng): number {
  const R = 6371;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 직선거리를 실제 길 거리로 어림하는 배수 */
const ROAD_FACTOR = 1.3;

/**
 * 개발용 어림 규칙 (실제 이동 정보 아님). 같은 입력이면 항상 같은 값을 돌려준다.
 * - 길 거리 1.5km 이하: 도보 4.5km/h
 * - 8km 이하: 버스 18km/h + 대기·환승 10분
 * - 25km 이하: 지하철 30km/h + 대기·환승 12분
 * - 그보다 멀면: 자동차 40km/h + 주차 등 5분
 * 분은 5분 단위로 올리고, 도보는 최소 5분이다.
 */
export function estimateDevLeg(from: LatLng, to: LatLng): TravelLeg {
  const roadKm = distanceKm(from, to) * ROAD_FACTOR;
  const roundUp5 = (minutes: number) => Math.max(5, Math.ceil(minutes / 5) * 5);
  if (roadKm <= 1.5) return { travel_mode: "walk", travel_minutes: roundUp5((roadKm / 4.5) * 60) };
  if (roadKm <= 8) return { travel_mode: "bus", travel_minutes: roundUp5(10 + (roadKm / 18) * 60) };
  if (roadKm <= 25) return { travel_mode: "subway", travel_minutes: roundUp5(12 + (roadKm / 30) * 60) };
  return { travel_mode: "car", travel_minutes: roundUp5(5 + (roadKm / 40) * 60) };
}
