"use client";

/**
 * S2 장소 검색·담기·삭제 (F-02).
 * 편집한 초안은 바뀔 때마다 sessionStorage에 다시 써서 새로고침·다음 화면에서도 이어진다.
 */
import { useState } from "react";
import { PlaceList } from "@/components/places/PlaceList";
import { PlaceSearch } from "@/components/places/PlaceSearch";
import { saveCurrentDraft } from "@/lib/draft-store";
import { getListedPlaces } from "@/lib/trip";
import { addPlace, findTripPlaceFor, removePlace } from "@/lib/trip-places";
import type { Place, TripDraft, Uuid } from "@/types";

export default function PlacePicker({ initialDraft }: { initialDraft: TripDraft }) {
  const [draft, setDraft] = useState(initialDraft);

  function update(next: TripDraft) {
    if (next === draft) return; // 중복 담기·없는 장소 삭제는 변경 없음
    setDraft(next);
    saveCurrentDraft(next);
  }

  const { trip } = draft;
  const city = { name: trip.city_name, lat: trip.city_lat, lng: trip.city_lng };

  return (
    <>
      <PlaceSearch
        city={city}
        isAdded={(place: Place) => findTripPlaceFor(draft, place) !== undefined}
        onAdd={(place: Place) => update(addPlace(draft, place))}
      />
      <PlaceList
        items={getListedPlaces(draft)}
        onRemove={(tripPlaceId: Uuid) => update(removePlace(draft, tripPlaceId))}
      />
    </>
  );
}
