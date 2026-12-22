/**
 * Google 지도 위의 번호 마커 지도 (해외 여행지의 S2 F-03·S4 F-11 담은 장소 지도, S3 F-08 일정 지도, S6 F-15 수정 결과 지도).
 *
 * KakaoTripMap·TripMap과 같은 props를 받아 같은 규칙으로 그린다(docs/design.md "지도 핀·마커").
 * - 마커 번호는 넘겨받은 label(S3·S6은 seq, S2·S4는 list_no). 핀은 --pin, 일반 마커는 --accent로 채운다.
 * - dashed(S4 '새로 추가')면 번호 원 바깥에 점선을 그린다.
 * - showRoute면 마커를 넘겨받은 순서(seq 순)대로 --accent 선으로 잇는다.
 * - 마커가 모두 보이도록 범위를 맞추고, 마커가 없으면 center(trips.city_lat·city_lng)에서 시작한다.
 * - 날짜 탭을 바꾸면 지도는 그대로 두고 마커·연결선만 다시 그린다.
 * - size="large"는 S2 '크게 보기' 대화상자의 세로가 긴 지도다. 대체 표시도 같은 크기의 좌표 배치도로 그린다.
 * - 이름표 겹침 정리(@/lib/map-labels)와 화면 읽기용 figcaption은 카카오 지도와 같다.
 *
 * 키(NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)가 없거나, SDK를 불러오지 못했거나, 키가 거부되면(gm_authFailure)
 * 좌표 배치도(TripMap)로 그린다. 지도 실패는 일정 확인·저장에 영향을 주지 않는다.
 * 지도 위 마커·연결선·이름표와 정리(dispose)는 google-trip-map-view.ts가 맡는다. 키가 거부되면 그 자리에서 모두 정리한다.
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LatLng } from "@/types";
import type { MapMarker } from "@/lib/map";
import { getGoogleMapKey, hasGoogleMapsAuthFailed, loadGoogleMaps, onGoogleMapsAuthFailure, type GoogleMaps } from "@/lib/google-map-loader";
import { createGoogleTripMapView, type GoogleTripMapClassNames, type GoogleTripMapView } from "./google-trip-map-view";
import { TripMap, type TripMapSize } from "./TripMap";
import styles from "./GoogleTripMap.module.css";

interface GoogleTripMapProps {
  markers: MapMarker[];
  /** 마커가 없을 때의 중심 (trips.city_lat·city_lng) */
  center: LatLng;
  /** 방문 순서 연결선 표시 */
  showRoute?: boolean;
  /** 화면 읽기 프로그램용 지도 제목. 예: "1일차 방문 순서 지도" */
  label: string;
  emptyMessage?: string;
  /** 기본(default)은 목록 위 작은 지도, large는 크게 보기용 세로가 긴 지도 (TripMap과 같다) */
  size?: TripMapSize;
}

const CLASS_NAMES: GoogleTripMapClassNames = {
  marker: styles.marker,
  dot: styles.dot,
  pinned: styles.pinned,
  dashed: styles.dashed,
  name: styles.name,
  hidden: styles.hidden,
};

type Status = "loading" | "ready" | "fallback";

export function GoogleTripMap({
  markers,
  center,
  showRoute = false,
  label,
  emptyMessage = "표시할 장소가 없어요.",
  size = "default",
}: GoogleTripMapProps) {
  const apiKey = getGoogleMapKey();
  const [maps, setMaps] = useState<GoogleMaps | null>(null);
  const [failed, setFailed] = useState(() => hasGoogleMapsAuthFailed());
  const status: Status = !apiKey || failed ? "fallback" : maps ? "ready" : "loading";

  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<GoogleTripMapView | null>(null);

  // markers는 렌더마다 새 배열이라 내용으로 비교한다.
  const markersKey = JSON.stringify(markers);
  const stableMarkers = useMemo<MapMarker[]>(() => JSON.parse(markersKey), [markersKey]);
  const centerLat = center.lat;
  const centerLng = center.lng;

  const routeText = stableMarkers.map((m) => `${m.label} ${m.name}${m.pinned ? "(핀)" : ""}`).join(" → ");

  // SDK 불러오기. 키 거부는 불러온 뒤에도 올 수 있어 구독한다.
  useEffect(() => {
    if (!apiKey) return;
    let active = true;
    const unsubscribe = onGoogleMapsAuthFailure(() => active && setFailed(true));
    loadGoogleMaps(apiKey).then(
      (loaded) => active && setMaps(loaded),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [apiKey]);

  // 지도 만들기 (한 번). 날짜 탭을 바꿔도 지도는 유지하고 마커만 다시 그린다.
  // failed가 되면 cleanup에서 지도 위 모든 것을 정리한다(키 거부는 view가 먼저 스스로 정리한다).
  useEffect(() => {
    const container = containerRef.current;
    if (!maps || !container || failed) return;
    let view: GoogleTripMapView;
    try {
      // 중심 좌표는 처음 만들 때만 쓴다. 이후에는 마커 범위 맞추기가 중심을 정한다.
      view = createGoogleTripMapView(maps, container, {
        center: { lat: centerLat, lng: centerLng },
        classNames: CLASS_NAMES,
      });
    } catch {
      setFailed(true);
      return;
    }
    viewRef.current = view;
    return () => {
      view.dispose();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [maps, failed]);

  // 마커·연결선 그리기
  useEffect(() => {
    const view = viewRef.current;
    const container = containerRef.current;
    if (!maps || !view || !container || failed) return;
    view.setMarkers({
      markers: stableMarkers,
      showRoute,
      center: { lat: centerLat, lng: centerLng },
      // 색은 globals.css 변수에서 읽는다.
      routeColor: getComputedStyle(container).getPropertyValue("--accent").trim(),
    });
    return () => view.clearMarkers();
  }, [maps, failed, stableMarkers, showRoute, centerLat, centerLng]);

  if (status === "fallback") {
    return (
      <TripMap
        markers={markers}
        center={center}
        showRoute={showRoute}
        label={label}
        emptyMessage={emptyMessage}
        size={size}
        variant="fallback"
      />
    );
  }

  return (
    <figure className={styles.map}>
      <figcaption className="visually-hidden">
        {stableMarkers.length > 0 ? `${label}: ${routeText}` : `${label}: ${emptyMessage}`}
      </figcaption>
      {/* 캔버스는 숨기지 않는다. 확대·축소 버튼은 키보드 초점을 받으므로 화면 읽기 프로그램에도 보여야 한다.
          마커·연결선 정보는 figcaption에 있으니 마커 DOM만 숨긴다(createMarkerElement). */}
      <div ref={containerRef} className={size === "large" ? `${styles.canvas} ${styles.large}` : styles.canvas} />
      {status === "loading" && (
        <p className={styles.status} aria-hidden="true">
          지도를 불러오는 중…
        </p>
      )}
      {status === "ready" && stableMarkers.length === 0 && <p className={styles.status}>{emptyMessage}</p>}
    </figure>
  );
}
