/**
 * Google 지도 JavaScript API 불러오기 (해외 여행지의 S3 F-08 일정 지도, S4 F-11 담은 장소 지도, S6 F-15 수정 결과 지도).
 *
 * 키는 NEXT_PUBLIC_GOOGLE_MAPS_API_KEY(.env.example 참고)로만 받는다. 키를 코드나 저장소에 넣지 않는다.
 * 이 키는 브라우저 번들에 들어가므로 Google Cloud Console의 HTTP 리퍼러 제한으로 보호하고,
 * 키에 Maps JavaScript API 사용 설정이 되어 있어야 한다.
 *
 * - SDK는 한 번만 불러오고 여러 지도가 같은 Promise를 함께 쓴다. 실패하면 다음 호출에서 다시 시도한다.
 * - 응답이 없으면 시간 제한(기본 10초)으로 실패 처리한다.
 * - 키 거부(리퍼러 미등록·API 미사용 설정 등)는 SDK가 불러진 뒤에 window.gm_authFailure로 알려 온다.
 *   이때는 onGoogleMapsAuthFailure 구독자에게 알리고, 이후 호출은 바로 실패한다(키를 바꾸려면 새로고침).
 * 지도를 그리지 못해도 일정 확인과 저장은 지도와 무관하게 동작해야 하므로, 호출부는 실패 시 좌표 배치도로 그린다.
 */

/** 이 앱이 쓰는 Google 지도 API의 일부 형태 */
export interface GoogleLatLng {
  lat(): number;
  lng(): number;
}

export interface GoogleLatLngBounds {
  extend(latlng: GoogleLatLng): GoogleLatLngBounds;
}

export interface GooglePoint {
  x: number;
  y: number;
}

export interface GoogleProjection {
  /** 지도 영역 안의 화면 위치(px) */
  fromLatLngToContainerPixel(latlng: GoogleLatLng): GooglePoint | null;
  /** 오버레이 층 안의 위치(px) */
  fromLatLngToDivPixel(latlng: GoogleLatLng): GooglePoint | null;
}

export interface GoogleMapsEventListener {
  remove(): void;
}

export interface GooglePadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface GoogleMap {
  setCenter(latlng: GoogleLatLng): void;
  setZoom(zoom: number): void;
  fitBounds(bounds: GoogleLatLngBounds, padding?: number | GooglePadding): void;
}

export interface GoogleMapPanes {
  overlayLayer: HTMLElement;
}

/** google.maps.OverlayView. 상속해서 HTML 마커를 그린다. */
export interface GoogleOverlayView {
  setMap(map: GoogleMap | null): void;
  getPanes(): GoogleMapPanes | null;
  getProjection(): GoogleProjection | null;
  onAdd?(): void;
  draw?(): void;
  onRemove?(): void;
}

export interface GoogleMapOverlay {
  setMap(map: GoogleMap | null): void;
}

export interface GoogleMapOptions {
  center: GoogleLatLng;
  zoom: number;
  /** "cooperative": 모바일에서 한 손가락 스크롤은 화면을 넘기고, 두 손가락으로 지도를 움직인다. */
  gestureHandling?: "cooperative" | "greedy" | "none" | "auto";
  disableDefaultUI?: boolean;
  zoomControl?: boolean;
  clickableIcons?: boolean;
}

export interface GoogleMaps {
  Map: new (container: HTMLElement, options: GoogleMapOptions) => GoogleMap;
  LatLng: new (lat: number, lng: number) => GoogleLatLng;
  LatLngBounds: new () => GoogleLatLngBounds;
  OverlayView: new () => GoogleOverlayView;
  Polyline: new (options: {
    path: GoogleLatLng[];
    strokeColor: string;
    strokeOpacity: number;
    strokeWeight: number;
    clickable?: boolean;
    map?: GoogleMap;
  }) => GoogleMapOverlay;
  event: {
    addListener(target: GoogleMap, type: "idle", handler: () => void): GoogleMapsEventListener;
  };
}

/** SDK가 window.google.maps에 두는 부트스트랩 형태 (loading=async) */
interface GoogleMapsBootstrap {
  importLibrary(name: "core" | "maps"): Promise<Record<string, unknown>>;
}

declare global {
  interface Window {
    google?: { maps?: Partial<GoogleMapsBootstrap> };
    gm_authFailure?: () => void;
    __pulse10GoogleMapsReady?: () => void;
  }
}

const SDK_URL = "https://maps.googleapis.com/maps/api/js";
const CALLBACK_NAME = "__pulse10GoogleMapsReady";
/** 키가 틀리거나 네트워크가 막히면 SDK가 끝까지 준비되지 않을 수 있어 시간 제한을 둔다. */
const DEFAULT_TIMEOUT_MS = 10_000;

let pending: Promise<GoogleMaps> | null = null;
let authFailed = false;
const authFailureListeners = new Set<() => void>();

/** 빌드 때 넣어 둔 Google 지도 브라우저 키. 없으면 빈 문자열. */
export function getGoogleMapKey(): string {
  // Next.js는 NEXT_PUBLIC_ 값을 이 표현 그대로 있을 때만 번들에 넣는다.
  return process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";
}

/** 키가 거부되었는지 (gm_authFailure를 받은 뒤 true) */
export function hasGoogleMapsAuthFailed(): boolean {
  return authFailed;
}

/** 키 거부 알림을 구독한다. 돌려준 함수로 구독을 끊는다. */
export function onGoogleMapsAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

/** Google 지도 API를 불러와 이 앱이 쓰는 클래스 묶음을 돌려준다. */
export function loadGoogleMaps(apiKey: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<GoogleMaps> {
  if (typeof window === "undefined") return Promise.reject(new Error("브라우저에서만 지도를 불러올 수 있습니다."));
  if (!apiKey) return Promise.reject(new Error("Google 지도 키가 없습니다."));
  if (authFailed) return Promise.reject(new Error("Google 지도 키가 거부되었습니다."));
  if (pending) return pending;

  pending = new Promise<GoogleMaps>((resolve, reject) => {
    const script = document.createElement("script");
    let settled = false;
    const finish = (error: Error | null, maps?: GoogleMaps) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      delete window[CALLBACK_NAME];
      if (error || !maps) {
        pending = null;
        script.remove();
        reject(error ?? new Error("Google 지도를 불러오지 못했습니다."));
      } else {
        resolve(maps);
      }
    };
    const timer = window.setTimeout(() => finish(new Error("Google 지도 응답 시간이 지났습니다.")), timeoutMs);

    // 키 거부는 SDK가 이 전역 함수를 불러 알린다. 다른 코드가 먼저 둔 함수가 있으면 함께 부른다.
    const previousAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      authFailed = true;
      finish(new Error("Google 지도 키가 거부되었습니다."));
      authFailureListeners.forEach((listener) => listener());
      previousAuthFailure?.();
    };

    window[CALLBACK_NAME] = () => {
      const bootstrap = window.google?.maps;
      if (typeof bootstrap?.importLibrary !== "function") {
        finish(new Error("Google 지도 SDK 형식이 올바르지 않습니다."));
        return;
      }
      Promise.all([bootstrap.importLibrary("core"), bootstrap.importLibrary("maps")]).then(
        ([core, mapsLibrary]) => {
          const maps = pickGoogleMaps(core, mapsLibrary);
          finish(maps ? null : new Error("Google 지도 SDK 형식이 올바르지 않습니다."), maps ?? undefined);
        },
        (error: unknown) => finish(error instanceof Error ? error : new Error("Google 지도 라이브러리를 받지 못했습니다.")),
      );
    };

    const params = new URLSearchParams({
      key: apiKey,
      v: "weekly",
      loading: "async",
      callback: CALLBACK_NAME,
      // 지도 위 지명은 화면 언어(한국어)로 표시한다.
      language: "ko",
    });
    script.src = `${SDK_URL}?${params.toString()}`;
    script.async = true;
    script.onerror = () => finish(new Error("Google 지도 SDK를 받지 못했습니다."));
    document.head.appendChild(script);
  });
  return pending;
}

/** importLibrary 결과에서 이 앱이 쓰는 클래스만 골라 형태를 확인한다. */
function pickGoogleMaps(core: Record<string, unknown>, mapsLibrary: Record<string, unknown>): GoogleMaps | null {
  const maps = {
    Map: mapsLibrary.Map,
    OverlayView: mapsLibrary.OverlayView,
    Polyline: mapsLibrary.Polyline,
    LatLng: core.LatLng,
    LatLngBounds: core.LatLngBounds,
    event: core.event,
  };
  const ok =
    typeof maps.Map === "function" &&
    typeof maps.OverlayView === "function" &&
    typeof maps.Polyline === "function" &&
    typeof maps.LatLng === "function" &&
    typeof maps.LatLngBounds === "function" &&
    typeof (maps.event as { addListener?: unknown } | undefined)?.addListener === "function";
  return ok ? (maps as unknown as GoogleMaps) : null;
}

/** 테스트 전용: 모듈 상태를 처음으로 돌린다. */
export function resetGoogleMapsLoaderForTest(): void {
  pending = null;
  authFailed = false;
  authFailureListeners.clear();
}
