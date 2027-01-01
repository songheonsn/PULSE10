/**
 * 사진으로 장소 찾기 (F-02). 브라우저 전용.
 * 사진을 줄여 서버에서 이름·주소를 읽고, 읽은 이름마다 기존 장소 검색을 한 번씩 한다.
 */
import { PlaceSearchError, readSearchResponse, searchPlacesWithSource } from "@/lib/place-search";
import type { CitySelection } from "@/types";
import { findSamePlace, isOtherRegion } from "./match";
import type { PhotoMatch, PhotoOutcome } from "./summary";
import { MAX_PHOTO_BYTES, type PhotoPlace, type PlacePhotoResponse } from "./types";

/** 긴 변의 길이(px). 휴대폰 캡처의 작은 주소 글자가 읽히는 크기다. */
const MAX_EDGE = 1568;
const JPEG_QUALITY = 0.85;
/** 확실하지 않을 때 보여 줄 후보 수 */
const MAX_CANDIDATES = 3;
/** 동시에 읽는 사진 수. 휴대폰 메모리와 서버 부담을 줄인다. */
const CONCURRENCY = 3;

/** 사진을 줄여 JPEG로 다시 그린다. 이때 촬영 위치 같은 사진 정보(EXIF)가 빠진다. */
async function toJpeg(file: Blob): Promise<Blob> {
  const unreadable = () => new PlaceSearchError("BAD_REQUEST", "읽을 수 없는 사진이에요. 다른 사진을 넣어 주세요.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw unreadable();
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw unreadable();
  // 투명한 PNG가 검게 나오지 않게 한다.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!jpeg || jpeg.size > MAX_PHOTO_BYTES) throw unreadable();
  return jpeg;
}

async function readPhoto(file: Blob, signal: AbortSignal): Promise<PhotoPlace[]> {
  const body = await toJpeg(file);
  let response: Response;
  try {
    response = await fetch("/api/places/photo", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body, signal });
  } catch {
    throw new PlaceSearchError("PROVIDER_ERROR", "네트워크에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
  }
  return (await readSearchResponse<Extract<PlacePhotoResponse, { ok: true }>>(response)).places;
}

/** 읽은 장소가 없으면 빈 배열. 사진을 읽지 못했거나 검색에 실패하면 PlaceSearchError를 던진다. */
async function findPlacesInPhoto(file: Blob, city: CitySelection, signal: AbortSignal): Promise<PhotoMatch[]> {
  const places = await readPhoto(file, signal);
  return Promise.all(
    places.map(async (read) => {
      const { places: found, source } = await searchPlacesWithSource(read.name, city);
      const same = findSamePlace(read, found);
      // 사진 속 주소와 다른 지역의 결과는 이름만 비슷한 곳이다(부산 여행에 넣은 서울 경복궁 사진 → 부산의 식당 '경복궁').
      const nearby = found.filter((place) => !isOtherRegion(read.address, place.address));
      return { read, same, candidates: same ? [same] : nearby.slice(0, MAX_CANDIDATES), source };
    }),
  );
}

/**
 * 사진 여러 장에서 장소를 찾아 넣은 순서대로 돌려준다. 한 장이 실패해도 나머지는 계속한다.
 * onProgress에는 끝난 사진 수를 알린다.
 */
export async function findPlacesInPhotos(
  files: readonly Blob[],
  city: CitySelection,
  signal: AbortSignal,
  onProgress: (finished: number) => void,
): Promise<PhotoOutcome[]> {
  const outcomes: PhotoOutcome[] = new Array(files.length);
  let next = 0;
  let finished = 0;
  async function work() {
    while (next < files.length && !signal.aborted) {
      const index = next++;
      try {
        outcomes[index] = { ok: true, matches: await findPlacesInPhoto(files[index], city, signal) };
      } catch (error) {
        const message = error instanceof PlaceSearchError ? error.message : "사진을 읽지 못했어요. 다시 시도해 주세요.";
        outcomes[index] = { ok: false, message };
      }
      onProgress(++finished);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, work));
  return outcomes;
}
