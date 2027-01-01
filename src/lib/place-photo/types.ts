/** 사진에서 장소 읽기 API(/api/places/photo)가 브라우저와 주고받는 형태 (F-02) */
import type { SearchFailure } from "@/lib/places/types";

/** 사진에서 읽은 장소 하나. 사진에 적힌 그대로이며, 검색으로 확인하기 전이다. */
export interface PhotoPlace {
  name: string;
  /** 사진에 주소가 없으면 null */
  address: string | null;
}

/** POST /api/places/photo 응답. 장소가 없는 사진이면 places가 빈 배열이다. */
export type PlacePhotoResponse = { ok: true; places: PhotoPlace[] } | SearchFailure;

/** 사진 한 장에서 읽는 장소 수. 장소마다 검색을 한 번 하므로 검색 한도(1분 30회) 안에 넉넉히 들어오게 한다. */
export const MAX_PHOTO_PLACES = 5;
/** 한 번에 고를 수 있는 사진 수 */
export const MAX_PHOTOS = 10;
/** 서버가 받는 사진 크기. 브라우저가 줄여 보내므로 보통 1MB보다 작다. */
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
