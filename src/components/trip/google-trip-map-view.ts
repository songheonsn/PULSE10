/**
 * Google 지도 한 장의 마커·연결선·이름표 관리 (해외 S3 F-08, S4 F-11, S6 F-15). GoogleTripMap이 쓴다.
 * React 밖에 두어 모의 SDK로 수명 주기를 시험한다(google-trip-map-view.test.ts).
 *
 * - setMarkers: 날짜 탭·핀이 바뀌면 지도는 그대로 두고 마커·연결선만 다시 그린다. 연결선은 넘겨받은 순서(seq 순)로 잇는다.
 * - 이름표 겹침 정리: 지도가 멈출 때(idle)와 오버레이가 그려질 때(draw) 다음 프레임에 다시 계산한다.
 *   같은 범위로 다시 맞추면 idle이 오지 않으므로(S4 핀 토글, 범위가 같은 날짜 탭), 마커가 DOM에 붙고
 *   좌표 투영이 가능해진 시점(draw)에도 계산해야 한다.
 * - 숨은 지도: S2 '크게 보기' 지도는 처음 연 뒤 대화상자를 닫아도 남아 있다(크기 0). 숨어 있는 동안에는 범위 맞추기와
 *   이름표 정리를 미루고, 다시 보여 크기가 생기면(ResizeObserver) 그때의 마커로 범위와 이름표를 맞춘다.
 *   범위는 다음 프레임에 맞춘다. 크기 감시 콜백 시점에는 SDK가 새 크기를 아직 반영하지 않았을 수 있어, 바로 맞추면
 *   크기 0 기준으로 확대 수준이 잡힐 수 있다.
 * - dispose: 마커·연결선·좌표 계산용 오버레이·idle 리스너·예약한 프레임·크기 감시를 모두 정리한다.
 *   키 거부(gm_authFailure)가 오면 좌표 배치도로 바뀌기 전에 스스로 즉시 정리한다.
 */
import type { LatLng } from "@/types";
import type { MapMarker } from "@/lib/map";
import { pickVisibleLabels } from "@/lib/map-labels";
import {
  onGoogleMapsAuthFailure,
  type GoogleLatLng,
  type GoogleMap,
  type GoogleMapOverlay,
  type GoogleMaps,
  type GoogleMapsEventListener,
} from "@/lib/google-map-loader";

/** 도시 전체가 보이는 확대 수준 (Google zoom, 클수록 확대). 카카오 level 7과 비슷하다. */
export const CITY_ZOOM = 12;
/** 장소가 하나일 때의 확대 수준. 카카오 level 4와 비슷하다. */
export const SINGLE_PLACE_ZOOM = 15;
/** 범위를 맞출 때 가장자리 여백(px). 마커 아래 장소 이름이 잘리지 않게 아래를 더 둔다. */
const BOUNDS_PADDING = { top: 40, right: 48, bottom: 56, left: 48 };
const ROUTE_WEIGHT = 3;
/** 번호 원 지름(px). GoogleTripMap.module.css .dot과 같다. */
const DOT_SIZE = 28;
/** 원 중심에서 이름표 위쪽까지(px). GoogleTripMap.module.css .name의 top과 같다. */
const NAME_OFFSET_Y = 16;

/** GoogleTripMap.module.css의 클래스 이름 */
export interface GoogleTripMapClassNames {
  marker: string;
  dot: string;
  pinned: string;
  dashed: string;
  name: string;
  hidden: string;
}

/** 다음 화면 갱신 때 한 번 실행 (기본 requestAnimationFrame) */
export interface FrameScheduler {
  request(callback: () => void): number;
  cancel(id: number): void;
}

export interface GoogleTripMapMarkersInput {
  markers: MapMarker[];
  showRoute: boolean;
  /** 마커가 없을 때의 중심 (trips.city_lat·city_lng) */
  center: LatLng;
  /** 연결선 색 (globals.css --accent 값) */
  routeColor: string;
}

export interface GoogleTripMapView {
  setMarkers(input: GoogleTripMapMarkersInput): void;
  clearMarkers(): void;
  dispose(): void;
  readonly disposed: boolean;
}

export interface GoogleTripMapViewOptions {
  center: LatLng;
  classNames: GoogleTripMapClassNames;
  frames?: FrameScheduler;
}

const browserFrames: FrameScheduler = {
  request: (callback) => window.requestAnimationFrame(callback),
  cancel: (id) => window.cancelAnimationFrame(id),
};

/** 지도를 만든다. SDK가 지도를 만들지 못하면 예외를 던진다(호출부는 좌표 배치도로 그린다). */
export function createGoogleTripMapView(
  maps: GoogleMaps,
  container: HTMLElement,
  { center, classNames, frames = browserFrames }: GoogleTripMapViewOptions,
): GoogleTripMapView {
  const map = new maps.Map(container, {
    center: new maps.LatLng(center.lat, center.lng),
    zoom: CITY_ZOOM,
    // 모바일에서 화면을 스크롤하다 지도가 움직이지 않게 두 손가락으로만 움직인다. 확대·축소 버튼은 남긴다.
    gestureHandling: "cooperative",
    disableDefaultUI: true,
    zoomControl: true,
    clickableIcons: false,
  });

  let disposed = false;
  let frame: number | null = null;
  let overlays: GoogleMapOverlay[] = [];
  let layoutLabels: (() => void) | null = null;
  let fit: () => void = () => {};

  /** 크기가 0이면(닫힌 대화상자 안) 범위·이름표를 계산해도 맞지 않는다. */
  const isHidden = () => container.clientWidth === 0 || container.clientHeight === 0;
  const refit = () => {
    if (!isHidden()) fit();
  };

  const runLayout = () => {
    frame = null;
    layoutLabels?.();
  };
  /** 같은 프레임 안의 여러 요청(마커마다 draw)을 한 번으로 모은다. */
  const scheduleLayout = () => {
    if (disposed || frame !== null || !layoutLabels) return;
    frame = frames.request(runLayout);
  };
  const cancelLayout = () => {
    if (frame !== null) frames.cancel(frame);
    frame = null;
  };
  /** 크기가 바뀐 뒤 범위 다시 맞추기. 한 프레임 안의 여러 크기 변화는 한 번으로 모은다. */
  let resizeFrame: number | null = null;
  const scheduleResizeFit = () => {
    if (disposed || resizeFrame !== null) return;
    resizeFrame = frames.request(() => {
      resizeFrame = null;
      refit();
      scheduleLayout();
    });
  };

  // 화면 좌표 계산용 빈 오버레이. 지도에 붙어 투영이 가능해지면 draw가 불린다.
  const projector = new maps.OverlayView();
  projector.draw = scheduleLayout;
  projector.setMap(map);

  const HtmlMarker = createHtmlMarkerClass(maps, scheduleLayout);
  // 지도가 멈출 때마다(처음 그림·확대·이동 뒤) 이름표 겹침을 다시 정리한다.
  const idleListener: GoogleMapsEventListener = maps.event.addListener(map, "idle", scheduleLayout);

  // Google 지도는 크기 변화를 스스로 반영한다. 범위와 이름표만 다시 맞춘다(숨었다가 다시 보일 때 포함).
  const observer =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(scheduleResizeFit)
      : null;
  observer?.observe(container);

  const view: GoogleTripMapView = {
    get disposed() {
      return disposed;
    },

    setMarkers({ markers, showRoute, center: emptyCenter, routeColor }) {
      if (disposed) return;
      view.clearMarkers();

      const positions = markers.map((m) => new maps.LatLng(m.lat, m.lng));
      const elements = markers.map((m) => createMarkerElement(m, classNames));
      const next: GoogleMapOverlay[] = markers.map(
        // 뒤 번호가 앞 번호를 덮지 않게 앞 번호를 위에 둔다.
        (_marker, i) => new HtmlMarker(positions[i], elements[i].root, markers.length - i + 1),
      );
      if (showRoute && positions.length > 1) {
        next.unshift(
          new maps.Polyline({
            path: positions,
            strokeWeight: ROUTE_WEIGHT,
            strokeColor: routeColor,
            strokeOpacity: 0.8,
            clickable: false,
          }),
        );
      }
      overlays = next;
      overlays.forEach((overlay) => overlay.setMap(map));

      fit = () => {
        if (positions.length === 0) {
          map.setZoom(CITY_ZOOM);
          map.setCenter(new maps.LatLng(emptyCenter.lat, emptyCenter.lng));
        } else if (positions.length === 1) {
          map.setZoom(SINGLE_PLACE_ZOOM);
          map.setCenter(positions[0]);
        } else {
          const bounds = new maps.LatLngBounds();
          positions.forEach((p) => bounds.extend(p));
          map.fitBounds(bounds, BOUNDS_PADDING);
        }
      };
      refit();

      layoutLabels = () => {
        if (isHidden()) return;
        const projection = projector.getProjection();
        // 아직 지도에 붙지 않았으면 붙은 뒤의 draw가 다시 부른다. 너비는 DOM에 붙어야 잴 수 있다.
        if (!projection || !elements.every(({ root }) => root.isConnected)) return;
        const items = positions.map((position, i) => {
          const { x, y } = projection.fromLatLngToContainerPixel(position) ?? { x: -1e4, y: -1e4 };
          const { offsetWidth: width, offsetHeight: height } = elements[i].name;
          return {
            dot: { left: x - DOT_SIZE / 2, top: y - DOT_SIZE / 2, width: DOT_SIZE, height: DOT_SIZE },
            label: { left: x - width / 2, top: y + NAME_OFFSET_Y, width, height },
          };
        });
        pickVisibleLabels(items).forEach((visible, i) => elements[i].name.classList.toggle(classNames.hidden, !visible));
      };
      scheduleLayout();
    },

    clearMarkers() {
      cancelLayout();
      layoutLabels = null;
      const removed = overlays;
      overlays = [];
      removed.forEach((overlay) => overlay.setMap(null));
    },

    dispose() {
      if (disposed) return;
      view.clearMarkers();
      disposed = true;
      if (resizeFrame !== null) frames.cancel(resizeFrame);
      resizeFrame = null;
      fit = () => {};
      unsubscribe();
      idleListener.remove();
      observer?.disconnect();
      projector.setMap(null);
      // 개발 모드의 effect 재실행에서 지도가 겹치지 않게 비운다.
      container.replaceChildren();
    },
  };

  // 지도가 그려진 뒤에 키가 거부되면 화면이 좌표 배치도로 바뀌기 전에 바로 정리한다.
  const unsubscribe = onGoogleMapsAuthFailure(() => view.dispose());
  return view;
}

/** HTML 요소를 좌표에 붙이는 오버레이. OverlayView는 SDK를 불러온 뒤에만 상속할 수 있어 그때 만든다. */
function createHtmlMarkerClass(maps: GoogleMaps, onDraw: () => void) {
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
      // 요소가 DOM에 붙고 투영이 가능해졌다. idle이 오지 않아도 이름표 겹침을 정리한다.
      onDraw();
    }

    onRemove() {
      this.element.remove();
    }
  };
}

/** 번호 원형 마커와 장소 이름. 위치 기준점이 원의 가운데가 되도록 CSS에서 옮긴다. */
function createMarkerElement(marker: MapMarker, classNames: GoogleTripMapClassNames) {
  const root = document.createElement("div");
  root.className = classNames.marker;
  // 같은 내용이 figcaption에 있으므로 두 번 읽히지 않게 숨긴다. 마커는 초점을 받지 않는다.
  root.setAttribute("aria-hidden", "true");

  const dot = document.createElement("span");
  dot.className = [classNames.dot, marker.pinned && classNames.pinned, marker.dashed && classNames.dashed]
    .filter(Boolean)
    .join(" ");
  dot.textContent = String(marker.label);

  const name = document.createElement("span");
  name.className = classNames.name;
  name.textContent = marker.name;

  root.append(dot, name);
  return { root, name };
}
