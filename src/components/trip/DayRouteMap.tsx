/**
 * 선택한 날짜의 방문 순서 지도 (S3 F-08, S6 F-15).
 * 여행지가 국내면 카카오 지도(KakaoTripMap), 해외면 Google 지도(GoogleTripMap)로 그린다(@/lib/map-provider).
 * 두 지도는 같은 props·같은 표시 규칙을 쓰고, 키가 없거나 불러오지 못하면 각자 좌표 배치도(TripMap)로 그린다.
 */
"use client";

import type { ComponentProps } from "react";
import { getMapProvider } from "@/lib/map-provider";
import { GoogleTripMap } from "./GoogleTripMap";
import { KakaoTripMap } from "./KakaoTripMap";

type DayRouteMapProps = ComponentProps<typeof KakaoTripMap>;

export function DayRouteMap(props: DayRouteMapProps) {
  return getMapProvider(props.center) === "google" ? <GoogleTripMap {...props} /> : <KakaoTripMap {...props} />;
}
