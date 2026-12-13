"use client";

/**
 * S2 담은 장소 지도 (F-03). 공통 TripMap에 list_no 번호 마커를 넘긴다(연결선 없음).
 * 마커는 목록과 같은 getListedMarkers 결과라 장소를 담거나 삭제하면 목록과 함께 바뀐다.
 * '크게 보기'는 같은 마커를 세로가 긴 지도로 대화상자에 띄운다.
 */
import { useRef } from "react";
import { TripMap } from "@/components/trip/TripMap";
import type { MapMarker } from "@/lib/map";
import type { LatLng } from "@/types";

interface PlaceMapProps {
  markers: MapMarker[];
  /** 마커가 없을 때의 중심 (trips.city_lat·city_lng) */
  center: LatLng;
}

const LABEL = "담은 장소 지도";
const EMPTY_MESSAGE = "장소를 담으면 지도에 번호로 표시됩니다.";

export function PlaceMap({ markers, center }: PlaceMapProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <section className="place-map" aria-labelledby="place-map-title">
      <div className="place-map-header">
        <h2 id="place-map-title">지도</h2>
        <button
          type="button"
          className="text-button"
          onClick={() => dialogRef.current?.showModal()}
          aria-haspopup="dialog"
        >
          크게 보기
        </button>
      </div>
      <TripMap markers={markers} center={center} label={LABEL} emptyMessage={EMPTY_MESSAGE} />

      <dialog
        ref={dialogRef}
        className="map-dialog"
        aria-labelledby="map-dialog-title"
        // 대화상자 바깥(배경)을 누르면 닫는다. dialog 자체에는 padding이 없고 내용은 모두
        // .map-dialog-body 안에 있으므로, target이 dialog인 클릭은 배경(::backdrop) 클릭뿐이다.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="map-dialog-body">
          <div className="map-dialog-header">
            <h2 id="map-dialog-title">
              {LABEL} <span className="muted">{markers.length}곳</span>
            </h2>
            <button type="button" className="text-button" onClick={() => dialogRef.current?.close()}>
              닫기
            </button>
          </div>
          <TripMap markers={markers} center={center} label={LABEL} emptyMessage={EMPTY_MESSAGE} size="large" />
        </div>
      </dialog>
    </section>
  );
}
