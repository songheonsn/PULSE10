"use client";

/**
 * S2 담은 장소 지도 (F-03). S3·S4·S6과 같은 RegionTripMap으로, 국내는 카카오 지도·해외는 Google 지도에
 * list_no 번호 마커를 그린다(연결선 없음). 키가 없거나 지도를 불러오지 못하면(키 거부 포함) 좌표 배치도로 그린다.
 * 지도 실패는 장소 검색·담기·삭제·핀·동선 만들기에 영향을 주지 않는다.
 * 마커는 목록과 같은 getListedMarkers 결과라 장소를 담거나 삭제하면 목록과 함께 바뀐다.
 * '크게 보기'는 같은 마커를 세로가 긴 지도(size="large")로 대화상자에 띄운다. 큰 지도는 처음 열 때 만들고
 * 닫아도 남겨 두어 다시 쓴다. 열 때마다 보이는 크기에 맞춰 범위와 이름표를 다시 맞춘다(place-map-dialog.ts).
 */
import { useRef, useState } from "react";
import { RegionTripMap } from "@/components/trip/RegionTripMap";
import type { MapMarker } from "@/lib/map";
import type { LatLng } from "@/types";
import { createBackdropCloser, openMapDialog, returnFocusToOpener } from "./place-map-dialog";

interface PlaceMapProps {
  markers: MapMarker[];
  /** 마커가 없을 때의 중심 (trips.city_lat·city_lng) */
  center: LatLng;
}

const LABEL = "담은 장소 지도";
const EMPTY_MESSAGE = "장소를 담으면 지도에 번호로 표시됩니다.";

export function PlaceMap({ markers, center }: PlaceMapProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const [backdropCloser] = useState(createBackdropCloser);
  /** 대화상자를 한 번이라도 열었는지. 연 뒤에야 큰 지도를 만든다. */
  const [dialogMapCreated, setDialogMapCreated] = useState(false);

  return (
    <section className="place-map" aria-labelledby="place-map-title">
      <div className="place-map-header">
        <h2 id="place-map-title">지도</h2>
        <button
          ref={openButtonRef}
          type="button"
          className="text-button"
          onClick={() => openMapDialog(dialogRef.current, () => setDialogMapCreated(true))}
          aria-haspopup="dialog"
        >
          크게 보기
        </button>
      </div>
      <RegionTripMap markers={markers} center={center} label={LABEL} emptyMessage={EMPTY_MESSAGE} />

      <dialog
        ref={dialogRef}
        className="map-dialog"
        aria-labelledby="map-dialog-title"
        // 닫기 버튼·Esc·배경 누르기 모두 close 이벤트로 모인다.
        onClose={() => returnFocusToOpener(openButtonRef.current)}
        // 배경을 누르고 배경에서 뗐을 때만 닫는다. 지도를 끌다가 대화상자 밖에서 놓으면 닫지 않는다.
        onPointerDown={(e) => backdropCloser.onPointerDown(e.target, e.currentTarget)}
        onClick={(e) => {
          if (backdropCloser.shouldClose(e.target, e.currentTarget)) e.currentTarget.close();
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
          {dialogMapCreated && (
            <RegionTripMap markers={markers} center={center} label={LABEL} emptyMessage={EMPTY_MESSAGE} size="large" />
          )}
        </div>
      </dialog>
    </section>
  );
}
