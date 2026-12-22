/**
 * Google 지도 위의 번호 마커 지도 (해외 여행지의 S3 F-08 일정 지도, S4 F-11 담은 장소 지도, S6 F-15 수정 결과 지도).
 *
 * KakaoTripMap·TripMap과 같은 props를 받아 같은 규칙으로 그린다(docs/design.md "지도 핀·마커").
 * - 마커 번호는 넘겨받은 label(S3·S6은 seq, S4는 list_no). 핀은 --pin, 일반 마커는 --accent로 채운다.
 * - dashed(S4 '새로 추가')면 번호 원 바깥에 점선을 그린다.
 * - showRoute면 마커를 넘겨받은 순서(seq 순)대로 --accent 선으로 잇는다.
 * - 마커가 모두 보이도록 범위를 맞추고, 마커가 없으면 center(trips.city_lat·city_lng)에서 시작한다.
 * - 날짜 탭을 바꾸면 지도는 그대로 두고 마커·연결선만 다시 그린다.
 * - 이름표 겹침 정리(@/lib/map-labels)와 화면 읽기용 figcaption은 카카오 지도와 같다.
 *
 * 키(NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)가 없거나, SDK를 불러오지 못했거나, 키가 거부되면(gm_authFailure)
 * 좌표 배치도(TripMap)로 그린다. 지도 실패는 일정 확인·저장에 영향을 주지 않는다.
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LatLng } from "@/types";
import type { MapMarker } from "@/lib/map";
import {
  getGoogleMapKey,
  hasGoogleMapsAuthFailed,
  loadGoogleMaps,
  onGoogleMapsAuthFailure,
  type GoogleLatLng,
  type GoogleMap,
  type GoogleMapOverlay,
  type GoogleMaps,
  type GoogleOverlayView,
} from "@/lib/google-map-loader";
import { pickVisibleLabels } from "@/lib/map-labels";
import { TripMap } from "./TripMap";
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
}

/** 도시 전체가 보이는 확대 수준 (Google zoom, 클수록 확대). 카카오 level 7과 비슷하다. */
const CITY_ZOOM = 12;
/** 장소가 하나일 때의 확대 수준. 카카오 level 4와 비슷하다. */
const SINGLE_PLACE_ZOOM = 15;
/** 범위를 맞출 때 가장자리 여백(px). 마커 아래 장소 이름이 잘리지 않게 아래를 더 둔다. */
const BOUNDS_PADDING = { top: 40, right: 48, bottom: 56, left: 48 };
const ROUTE_WEIGHT = 3;
/** 번호 원 지름(px). GoogleTripMap.module.css .dot과 같다. */
const DOT_SIZE = 28;
/** 원 중심에서 이름표 위쪽까지(px). GoogleTripMap.module.css .name의 top과 같다. */
const NAME_OFFSET_Y = 16;

type Status = "loading" | "ready" | "fallback";

export function GoogleTripMap({
  markers,
  center,
  showRoute = false,
  label,
  emptyMessage = "표시할 장소가 없어요.",
}: GoogleTripMapProps) {
  const apiKey = getGoogleMapKey();
  const [maps, setMaps] = useState<GoogleMaps | null>(null);
  const [failed, setFailed] = useState(() => hasGoogleMapsAuthFailed());
  const status: Status = !apiKey || failed ? "fallback" : maps ? "ready" : "loading";

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GoogleMap | null>(null);
  /** 화면 좌표 계산용 빈 오버레이 */
  const projectorRef = useRef<GoogleOverlayView | null>(null);
  /** 범위 다시 맞추기 (크기가 바뀔 때도 쓴다) */
  const fitRef = useRef<() => void>(() => {});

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
  useEffect(() => {
    const container = containerRef.current;
    if (!maps || !container || failed) return;
    let map: GoogleMap;
    let projector: GoogleOverlayView;
    try {
      map = new maps.Map(container, {
        center: new maps.LatLng(centerLat, centerLng),
        zoom: CITY_ZOOM,
        // 모바일에서 화면을 스크롤하다 지도가 움직이지 않게 두 손가락으로만 움직인다. 확대·축소 버튼은 남긴다.
        gestureHandling: "cooperative",
        disableDefaultUI: true,
        zoomControl: true,
        clickableIcons: false,
      });
      projector = new maps.OverlayView();
      projector.draw = () => {};
      projector.setMap(map);
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    projectorRef.current = projector;

    // Google 지도는 크기 변화를 스스로 반영한다. 범위만 다시 맞춘다.
    const observer = new ResizeObserver(() => fitRef.current());
    observer.observe(container);
    return () => {
      observer.disconnect();
      projector.setMap(null);
      mapRef.current = null;
      projectorRef.current = null;
      // 개발 모드의 effect 재실행에서 지도가 겹치지 않게 비운다.
      container.replaceChildren();
    };
    // 중심 좌표는 처음 만들 때만 쓴다. 이후에는 마커 범위 맞추기가 중심을 정한다.
  }, [maps, failed]);

  // 마커·연결선 그리기
  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!maps || !map || !container) return;

    const positions = stableMarkers.map((m) => new maps.LatLng(m.lat, m.lng));
    const elements = stableMarkers.map(createMarkerElement);
    const HtmlMarker = createHtmlMarkerClass(maps);
    const overlays: GoogleMapOverlay[] = stableMarkers.map(
      // 뒤 번호가 앞 번호를 덮지 않게 앞 번호를 위에 둔다.
      (_marker, i) => new HtmlMarker(positions[i], elements[i], stableMarkers.length - i + 1),
    );

    if (showRoute && positions.length > 1) {
      overlays.unshift(
        new maps.Polyline({
          path: positions,
          strokeWeight: ROUTE_WEIGHT,
          // 색은 globals.css 변수에서 읽는다.
          strokeColor: getComputedStyle(container).getPropertyValue("--accent").trim(),
          strokeOpacity: 0.8,
          clickable: false,
        }),
      );
    }
    overlays.forEach((overlay) => overlay.setMap(map));

    fitRef.current = () => {
      if (positions.length === 0) {
        map.setZoom(CITY_ZOOM);
        map.setCenter(new maps.LatLng(centerLat, centerLng));
      } else if (positions.length === 1) {
        map.setZoom(SINGLE_PLACE_ZOOM);
        map.setCenter(positions[0]);
      } else {
        const bounds = new maps.LatLngBounds();
        positions.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds, BOUNDS_PADDING);
      }
    };
    fitRef.current();

    // 지도가 멈출 때마다(처음 그림·확대·이동 뒤) 이름표 겹침을 다시 정리한다.
    const layoutLabels = () => {
      const projection = projectorRef.current?.getProjection();
      if (!projection) return;
      const names = elements.map((el) => el.querySelector<HTMLElement>(`.${styles.name}`));
      const items = positions.map((position, i) => {
        const { x, y } = projection.fromLatLngToContainerPixel(position) ?? { x: -1e4, y: -1e4 };
        const width = names[i]?.offsetWidth ?? 0;
        const height = names[i]?.offsetHeight ?? 0;
        return {
          dot: { left: x - DOT_SIZE / 2, top: y - DOT_SIZE / 2, width: DOT_SIZE, height: DOT_SIZE },
          label: { left: x - width / 2, top: y + NAME_OFFSET_Y, width, height },
        };
      });
      pickVisibleLabels(items).forEach((visible, i) => names[i]?.classList.toggle(styles.hidden, !visible));
    };
    const idleListener = maps.event.addListener(map, "idle", layoutLabels);

    return () => {
      idleListener.remove();
      overlays.forEach((overlay) => overlay.setMap(null));
    };
  }, [maps, stableMarkers, showRoute, centerLat, centerLng]);

  if (status === "fallback") {
    return <TripMap markers={markers} center={center} showRoute={showRoute} label={label} emptyMessage={emptyMessage} />;
  }

  return (
    <figure className={styles.map}>
      <figcaption className="visually-hidden">
        {stableMarkers.length > 0 ? `${label}: ${routeText}` : `${label}: ${emptyMessage}`}
      </figcaption>
      {/* 캔버스는 숨기지 않는다. 확대·축소 버튼은 키보드 초점을 받으므로 화면 읽기 프로그램에도 보여야 한다.
          마커·연결선 정보는 figcaption에 있으니 마커 DOM만 숨긴다(createMarkerElement). */}
      <div ref={containerRef} className={styles.canvas} />
      {status === "loading" && (
        <p className={styles.status} aria-hidden="true">
          지도를 불러오는 중…
        </p>
      )}
      {status === "ready" && stableMarkers.length === 0 && <p className={styles.status}>{emptyMessage}</p>}
    </figure>
  );
}

/** HTML 요소를 좌표에 붙이는 오버레이. OverlayView는 SDK를 불러온 뒤에만 상속할 수 있어 그때 만든다. */
function createHtmlMarkerClass(maps: GoogleMaps) {
  return class HtmlMarker extends maps.OverlayView {
    private readonly position: GoogleLatLng;
    private readonly element: HTMLElement;
    private readonly zIndex: number;

    constructor(position: GoogleLatLng, element: HTMLElement, zIndex: number) {
      super();
      this.position = position;
      this.element = element;
      this.zIndex = zIndex;
    }

    onAdd() {
      this.element.style.zIndex = String(this.zIndex);
      this.getPanes()?.overlayLayer.appendChild(this.element);
    }

    draw() {
      const point = this.getProjection()?.fromLatLngToDivPixel(this.position);
      if (!point) return;
      this.element.style.left = `${point.x}px`;
      this.element.style.top = `${point.y}px`;
    }

    onRemove() {
      this.element.remove();
    }
  };
}

/** 번호 원형 마커와 장소 이름. 위치 기준점이 원의 가운데가 되도록 CSS에서 옮긴다. */
function createMarkerElement(marker: MapMarker): HTMLElement {
  const root = document.createElement("div");
  root.className = styles.marker;
  // 같은 내용이 figcaption에 있으므로 두 번 읽히지 않게 숨긴다. 마커는 초점을 받지 않는다.
  root.setAttribute("aria-hidden", "true");

  const dot = document.createElement("span");
  dot.className = [styles.dot, marker.pinned && styles.pinned, marker.dashed && styles.dashed].filter(Boolean).join(" ");
  dot.textContent = String(marker.label);

  const name = document.createElement("span");
  name.className = styles.name;
  name.textContent = marker.name;

  root.append(dot, name);
  return root;
}
