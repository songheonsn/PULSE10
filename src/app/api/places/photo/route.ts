/**
 * POST /api/places/photo (F-02, S2·S4 공통)
 * 장소가 나온 사진(JPEG)에서 이름과 주소를 읽는다. 장소 검색은 브라우저가 /api/places/search로 이어서 한다.
 * 처리 내용은 @/lib/place-photo/handler, 응답은 PlacePhotoResponse (@/lib/place-photo/types)
 */
import { handlePlacePhotoRequest } from "@/lib/place-photo/handler";
import { getPlacePhotoDeps } from "@/lib/place-photo/server";

export async function POST(request: Request): Promise<Response> {
  return handlePlacePhotoRequest(request, getPlacePhotoDeps());
}
