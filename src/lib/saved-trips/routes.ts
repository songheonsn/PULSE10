/** S7 내 일정. 저장(F-16)에 성공하면 이리로 간다. */
export const SAVED_TRIPS_PATH = "/trips";

/** S3 일정 확인. S7에서 카드를 고르면 저장본을 초안 저장소에 쓰고 이리로 간다(F-17). */
export const TRIP_REVIEW_PATH = "/trip/review";

/** S1 여행 정보. 첫 화면과 S7의 '새 여행 만들기'가 이리로 간다. 빈 입력으로 시작해 새 여행을 만든다. */
export const NEW_TRIP_PATH = "/trip/new";

/** S1을 다시 여는 값(?from=places). 이 값이 있으면 지금 초안의 여행 정보를 채워 같은 여행을 고친다. */
export const TRIP_INFO_EDIT_FROM = "places";

/** S2 '← 여행 정보 다시 입력'이 여는 S1. 지금 초안의 여행지·기간·인원을 채운다. */
export const EDIT_TRIP_INFO_PATH = `${NEW_TRIP_PATH}?from=${TRIP_INFO_EDIT_FROM}`;

/** 첫 화면 */
export const HOME_PATH = "/";
