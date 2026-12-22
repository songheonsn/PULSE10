/**
 * 카카오 지도 JavaScript SDK 불러오기 (S3 F-08, S4 F-11, S6 F-15에서 사용).
 *
 * 앱 키는 NEXT_PUBLIC_KAKAO_MAP_JS_KEY(.env.example 참고)로만 받는다. 키를 코드나 저장소에 넣지 않는다.
 * 이 키는 브라우저 번들에 들어가므로 Kakao Developers의 도메인 제한으로 보호한다.
 * (내 애플리케이션 > 앱 > 플랫폼 키 > JavaScript 키 > JavaScript SDK 도메인에 http://localhost:3000 등록)
 * SDK는 한 번만 불러오고, 여러 지도가 같은 Promise를 함께 쓴다. 실패하면 다음 호출에서 다시 시도한다.
 */

/** 이 앱이 쓰는 카카오 지도 SDK의 일부 형태 */
export interface KakaoLatLng {
  getLat(): number;
  getLng(): number;
}

export interface KakaoLatLngBounds {
  extend(latlng: KakaoLatLng): void;
}

export interface KakaoPoint {
  x: number;
  y: number;
}

export interface KakaoProjection {
  /** 좌표를 지도 영역 안의 화면 위치(px)로 바꾼다. */
  containerPointFromCoords(latlng: KakaoLatLng): KakaoPoint;
}

export interface KakaoMap {
  setCenter(latlng: KakaoLatLng): void;
  setLevel(level: number): void;
  setBounds(bounds: KakaoLatLngBounds, top?: number, right?: number, bottom?: number, left?: number): void;
  relayout(): void;
  addControl(control: unknown, position: number): void;
  getProjection(): KakaoProjection;
}

export interface KakaoOverlay {
  setMap(map: KakaoMap | null): void;
}

export interface KakaoMaps {
  load(callback: () => void): void;
  LatLng: new (lat: number, lng: number) => KakaoLatLng;
  LatLngBounds: new () => KakaoLatLngBounds;
  Map: new (
    container: HTMLElement,
    options: { center: KakaoLatLng; level: number; scrollwheel?: boolean; disableDoubleClickZoom?: boolean },
  ) => KakaoMap;
  CustomOverlay: new (options: {
    position: KakaoLatLng;
    content: HTMLElement;
    xAnchor?: number;
    yAnchor?: number;
    zIndex?: number;
    clickable?: boolean;
  }) => KakaoOverlay;
  Polyline: new (options: {
    path: KakaoLatLng[];
    strokeWeight: number;
    strokeColor: string;
    strokeOpacity: number;
    strokeStyle: "solid";
  }) => KakaoOverlay;
  ZoomControl: new () => unknown;
  ControlPosition: { RIGHT: number };
  event: {
    addListener(target: KakaoMap, type: "idle", handler: () => void): void;
    removeListener(target: KakaoMap, type: "idle", handler: () => void): void;
  };
}

declare global {
  interface Window {
    kakao?: { maps?: KakaoMaps };
  }
}

const SDK_URL = "https://dapi.kakao.com/v2/maps/sdk.js";
/** 키가 틀리거나 도메인이 등록되지 않으면 SDK가 끝까지 준비되지 않을 수 있어 시간 제한을 둔다. */
const DEFAULT_TIMEOUT_MS = 10_000;

let pending: Promise<KakaoMaps> | null = null;

/** 빌드 때 넣어 둔 카카오 지도 JavaScript 키. 없으면 빈 문자열. */
export function getKakaoMapKey(): string {
  // Next.js는 NEXT_PUBLIC_ 값을 이 표현 그대로 있을 때만 번들에 넣는다.
  return process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY?.trim() ?? "";
}

/** 카카오 지도 SDK를 불러와 kakao.maps를 돌려준다. */
export function loadKakaoMaps(appKey: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<KakaoMaps> {
  if (typeof window === "undefined") return Promise.reject(new Error("브라우저에서만 지도를 불러올 수 있습니다."));
  if (!appKey) return Promise.reject(new Error("카카오 지도 키가 없습니다."));

  const ready = window.kakao?.maps;
  if (ready?.Map) return Promise.resolve(ready);
  if (pending) return pending;

  pending = new Promise<KakaoMaps>((resolve, reject) => {
    const script = document.createElement("script");
    let settled = false;
    const finish = (error: Error | null, maps?: KakaoMaps) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (error || !maps) {
        pending = null;
        script.remove();
        reject(error ?? new Error("카카오 지도를 불러오지 못했습니다."));
      } else {
        resolve(maps);
      }
    };
    const timer = window.setTimeout(() => finish(new Error("카카오 지도 응답 시간이 지났습니다.")), timeoutMs);

    script.src = `${SDK_URL}?appkey=${encodeURIComponent(appKey)}&autoload=false`;
    script.async = true;
    script.onload = () => {
      const maps = window.kakao?.maps;
      if (!maps?.load) return finish(new Error("카카오 지도 SDK 형식이 올바르지 않습니다."));
      maps.load(() => finish(null, maps));
    };
    script.onerror = () => finish(new Error("카카오 지도 SDK를 받지 못했습니다."));
    document.head.appendChild(script);
  });
  return pending;
}
