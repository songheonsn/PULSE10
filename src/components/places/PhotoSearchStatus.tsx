/** 사진으로 장소 찾기의 진행·결과 안내 (F-02). 고를 후보 목록은 PlaceSearch가 그린다. */
import { MAX_PHOTOS } from "@/lib/place-photo/types";
import type { Place } from "@/types";
import type { PhotoSearchState } from "./use-photo-search";

const NO_PLACE_MESSAGE = "사진에서 장소 이름을 찾지 못했어요. 이름이 보이는 사진을 넣거나 직접 검색해 주세요.";

const quoted = (places: readonly Place[]) => places.map((place) => `‘${place.name}’`).join(", ");

export function PhotoSearchStatus({ state, isAdded }: { state: PhotoSearchState; isAdded: (place: Place) => boolean }) {
  if (state.status === "idle") return null;
  // 10장을 넘겨 골랐으면 읽는 동안에도 바로 알린다.
  const limitNotice = state.skipped > 0 && (
    <p className="field-error" role="alert">
      사진은 한 번에 {MAX_PHOTOS}장까지만 넣을 수 있어요. 앞의 {MAX_PHOTOS}장만 찾고 나머지 {state.skipped}장은 뺐어요.
    </p>
  );
  if (state.status === "loading") {
    return (
      <>
        {limitNotice}
        <p className="field-hint">
          사진에서 장소를 찾고 있어요…{state.total > 1 && ` (${state.total}장 중 ${state.finished}장 확인)`}
        </p>
      </>
    );
  }
  const { total, toAdd, already, failures } = state.summary;
  // 담은 뒤 아래 목록에서 지운 장소는 안내에서도 뺀다.
  const added = toAdd.filter(isAdded);
  return (
    <>
      {limitNotice}
      {added.length === 1 && <p className="field-ok">{quoted(added)} 장소를 담았어요.</p>}
      {added.length > 1 && (
        <p className="field-ok">
          장소 {added.length}곳을 담았어요: {quoted(added)}
        </p>
      )}
      {already.length > 0 && <p className="field-hint">{quoted(already)} 장소는 이미 담겨 있어요.</p>}
      {failures.map(({ photos, message }) => (
        <p
          key={message ?? ""}
          className={message === null ? "field-hint" : "field-error"}
          role={message === null ? undefined : "alert"}
        >
          {total > 1 && photos.length < total && `${photos.join("·")}번째 사진: `}
          {message ?? NO_PLACE_MESSAGE}
        </p>
      ))}
    </>
  );
}
