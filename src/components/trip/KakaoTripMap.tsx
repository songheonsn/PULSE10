/**
 * 카카오 지도 위의 번호 마커 지도 (S3 F-08 일정 지도, S4 F-11 담은 장소 지도, S6 F-15 수정 결과 지도).
 *
 * TripMap과 같은 props를 받아, 실제 지도 위에 같은 규칙으로 그린다(docs/design.md "지도 핀·마커").
 * - 마커 번호는 넘겨받은 label(S6은 seq). 핀은 --pin, 일반 마커는 --accent로 채운다.
 * - showRoute면 마커를 넘겨받은 순서대로 --accent 선으로 잇는다.
 * - 마커가 모두 보이도록 범위를 맞추고, 마커가 없으면 center(trips.city_lat·city_lng)에서 시작한다.
 * - 장소가 모여 이름표가 겹치거나 다른 마커의 번호 원을 가리면 그 이름표를 숨긴다(@/lib/map-labels). 확대하면 다시 보인다.
 * - 마커·연결선 정보는 화면 읽기용 figcaption에 두고 마커 DOM은 숨긴다. SDK의 확대·축소 버튼은 숨기지 않는다.
 *
 * 키(NEXT_PUBLIC_KAKAO_MAP_JS_KEY)가 없거나 SDK를 불러오지 못하면 기존 TripMap 좌표 배치도로 그린다.
 * 여행지(center)가 국내가 아니어도 좌표 배치도로 그린다. 해외는 카카오 지도 정보가 적고, Google 장소 데이터를
 * Google이 아닌 지도에 표시하는 것은 약관상 제한될 수 있다. 국내 판정은 장소 검색 제공자 선택과 같은 기준(isInSouthKorea)을 쓴다.
 * S2·S3·S4·S6은 RegionTripMap을 거쳐 해외면 GoogleTripMap으로 그린다.
 * size="large"는 S2(F-03) '크게 보기' 대화상자의 세로가 긴 지도다. 대체 표시도 같은 크기의 좌표 배치도로 그린다.
 * 이 지도는 처음 연 뒤 대화상자를 닫아도 남아 있다(크기 0). 숨어 있는 동안에는 범위 맞추기와 이름표 정리를 미루고,
 * 다시 보여 크기가 생기면(ResizeObserver) 지도 크기를 다시 계산하고 그때의 마커로 범위와 이름표를 맞춘다.
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LatLng } from "@/types";
import type { MapMarker } from "@/lib/map";
import { getKakaoMapKey, loadKakaoMaps, type KakaoMap, type KakaoMaps, type KakaoOverlay } from "@/lib/kakao-map-loader";
import { isInSouthKorea } from "@/lib/places/region";
import { pickVisibleLabels } from "@/lib/map-labels";
import { TripMap, type TripMapSize } from "./TripMap";

interface KakaoTripMapProps {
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

/** 도시 전체가 보이는 확대 수준 (카카오 지도 level, 작을수록 확대) */
const CITY_LEVEL = 7;
/** 장소가 하나일 때의 확대 수준 */
const SINGLE_PLACE_LEVEL = 4;
/** 범위를 맞출 때 가장자리 여백(px). 마커 아래 장소 이름이 잘리지 않게 아래를 더 둔다. */
const BOUNDS_PADDING = { top: 40, right: 48, bottom: 56, left: 48 };
const ROUTE_WEIGHT = 3;
/** 번호 원 지름(px). globals.css .kakao-map-dot과 같다. */
const DOT_SIZE = 28;
/** 원 중심에서 이름표 위쪽까지(px). globals.css .kakao-map-name의 top과 같다. */
const NAME_OFFSET_Y = 16;

type Status = "loading" | "ready" | "fallback";

export function KakaoTripMap({
  markers,
  center,
  showRoute = false,
  label,
  emptyMessage = "표시할 장소가 없어요.",
  size = "default",
}: KakaoTripMapProps) {
  // 해외 여행지는 키가 없을 때처럼 SDK를 요청하지 않는다. S2·S3·S4·S6의 해외 지도는 RegionTripMap이 GoogleTripMap으로 그린다.
  const appKey = isInSouthKorea(center) ? getKakaoMapKey() : "";
  const [maps, setMaps] = useState<KakaoMaps | null>(null);
  const [failed, setFailed] = useState(false);
  const status: Status = !appKey || failed ? "fallback" : maps ? "ready" : "loading";

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KakaoMap | null>(null);
  /** 범위 다시 맞추기 (크기가 바뀔 때도 쓴다) */
  const fitRef = useRef<() => void>(() => {});
  /** 이름표 겹침 다시 정리 (크기가 바뀔 때도 쓴다) */
  const labelsRef = useRef<() => void>(() => {});

  // markers는 렌더마다 새 배열이라 내용으로 비교한다.
  const markersKey = JSON.stringify(markers);
  const stableMarkers = useMemo<MapMarker[]>(() => JSON.parse(markersKey), [markersKey]);
  const centerLat = center.lat;
  const centerLng = center.lng;

  const routeText = stableMarkers.map((m) => `${m.label} ${m.name}${m.pinned ? "(핀)" : ""}`).join(" → ");

  // SDK 불러오기
  useEffect(() => {
    if (!appKey) return;
    let active = true;
    loadKakaoMaps(appKey).then(
      (loaded) => active && setMaps(loaded),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [appKey]);

  // 지도 만들기 (한 번). 날짜 탭을 바꿔도 지도는 유지하고 마커만 다시 그린다.
  useEffect(() => {
    const container = containerRef.current;
    if (!maps || !container) return;
    const map = new maps.Map(container, {
      center: new maps.LatLng(centerLat, centerLng),
      level: CITY_LEVEL,
      // 모바일에서 화면을 스크롤하다 지도가 확대되지 않게 휠 확대는 끈다. 확대·축소 버튼과 두 손가락 확대는 쓸 수 있다.
      scrollwheel: false,
    });
    map.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
    mapRef.current = map;

    const observer = new ResizeObserver(() => {
      if (isHidden(container)) return;
      map.relayout();
      fitRef.current();
      labelsRef.current();
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      mapRef.current = null;
      // SDK에는 지도 해제 함수가 없다. 개발 모드의 effect 재실행에서 지도가 겹치지 않게 비운다.
      container.replaceChildren();
    };
    // 중심 좌표는 처음 만들 때만 쓴다. 이후에는 마커 범위 맞추기가 중심을 정한다.
  }, [maps]);

  // 마커·연결선 그리기
  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!maps || !map || !container) return;

    const positions = stableMarkers.map((m) => new maps.LatLng(m.lat, m.lng));
    const elements = stableMarkers.map(createMarkerElement);
    const overlays: KakaoOverlay[] = stableMarkers.map(
      (_marker, i) =>
        new maps.CustomOverlay({
          position: positions[i],
          content: elements[i],
          xAnchor: 0,
          yAnchor: 0,
          // 뒤 번호가 앞 번호를 덮지 않게 앞 번호를 위에 둔다.
          zIndex: stableMarkers.length - i + 1,
        }),
    );

    if (showRoute && positions.length > 1) {
      overlays.unshift(
        new maps.Polyline({
          path: positions,
          strokeWeight: ROUTE_WEIGHT,
          // 색은 globals.css 변수에서 읽는다.
          strokeColor: getComputedStyle(container).getPropertyValue("--accent").trim(),
          strokeOpacity: 0.8,
          strokeStyle: "solid",
        }),
      );
    }
    overlays.forEach((overlay) => overlay.setMap(map));

    fitRef.current = () => {
      if (isHidden(container)) return;
      if (positions.length === 0) {
        map.setLevel(CITY_LEVEL);
        map.setCenter(new maps.LatLng(centerLat, centerLng));
      } else if (positions.length === 1) {
        map.setLevel(SINGLE_PLACE_LEVEL);
        map.setCenter(positions[0]);
      } else {
        const bounds = new maps.LatLngBounds();
        positions.forEach((p) => bounds.extend(p));
        const { top, right, bottom, left } = BOUNDS_PADDING;
        map.setBounds(bounds, top, right, bottom, left);
      }
    };
    fitRef.current();

    // 지도가 멈출 때마다(처음 그림·확대·이동 뒤) 이름표 겹침을 다시 정리한다.
    const layoutLabels = () => {
      if (isHidden(container)) return;
      const projection = map.getProjection();
      const names = elements.map((el) => el.querySelector<HTMLElement>(".kakao-map-name"));
      const items = positions.map((position, i) => {
        const { x, y } = projection.containerPointFromCoords(position);
        const width = names[i]?.offsetWidth ?? 0;
        const height = names[i]?.offsetHeight ?? 0;
        return {
          dot: { left: x - DOT_SIZE / 2, top: y - DOT_SIZE / 2, width: DOT_SIZE, height: DOT_SIZE },
          label: { left: x - width / 2, top: y + NAME_OFFSET_Y, width, height },
        };
      });
      pickVisibleLabels(items).forEach((visible, i) => names[i]?.classList.toggle("is-hidden", !visible));
    };
    labelsRef.current = layoutLabels;
    maps.event.addListener(map, "idle", layoutLabels);
    layoutLabels();

    return () => {
      labelsRef.current = () => {};
      maps.event.removeListener(map, "idle", layoutLabels);
      overlays.forEach((overlay) => overlay.setMap(null));
    };
  }, [maps, stableMarkers, showRoute, centerLat, centerLng]);

  if (status === "fallback") {
    return (
      <TripMap
        markers={markers}
        center={center}
        showRoute={showRoute}
        label={label}
        emptyMessage={emptyMessage}
        size={size}
      />
    );
  }

  return (
    <figure className="kakao-map">
      <figcaption className="visually-hidden">
        {stableMarkers.length > 0 ? `${label}: ${routeText}` : `${label}: ${emptyMessage}`}
      </figcaption>
      {/* 캔버스는 숨기지 않는다. SDK의 확대·축소 버튼은 키보드 초점을 받으므로 화면 읽기 프로그램에도 보여야 한다.
          마커·연결선 정보는 figcaption에 있으니 마커 DOM만 숨긴다(createMarkerElement). */}
      <div ref={containerRef} className={`kakao-map-canvas${size === "large" ? " is-large" : ""}`} />
      {status === "loading" && (
        <p className="kakao-map-status" aria-hidden="true">
          지도를 불러오는 중…
        </p>
      )}
      {status === "ready" && stableMarkers.length === 0 && (
        <p className="kakao-map-status">{emptyMessage}</p>
      )}
    </figure>
  );
}

/** 크기가 0이면(닫힌 대화상자 안) 범위·이름표를 계산해도 맞지 않는다. */
function isHidden(container: HTMLElement): boolean {
  return container.clientWidth === 0 || container.clientHeight === 0;
}

/** 번호 원형 마커와 장소 이름. 위치 기준점이 원의 가운데가 되도록 CSS에서 옮긴다. */
function createMarkerElement(marker: MapMarker): HTMLElement {
  const root = document.createElement("div");
  root.className = "kakao-map-marker";
  // 같은 내용이 figcaption에 있으므로 두 번 읽히지 않게 숨긴다. 마커는 초점을 받지 않는다.
  root.setAttribute("aria-hidden", "true");

  const dot = document.createElement("span");
  dot.className = `kakao-map-dot${marker.pinned ? " is-pinned" : ""}${marker.dashed ? " is-dashed" : ""}`;
  dot.textContent = String(marker.label);

  const name = document.createElement("span");
  name.className = "kakao-map-name";
  name.textContent = marker.name;

  root.append(dot, name);
  return root;
}
