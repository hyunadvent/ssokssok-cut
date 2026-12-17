export interface Env {
  DB: D1Database;
  /** 파트너 API 호출용. 배포에서는 mtls_certificates 바인딩, 로컬에서는 가짜 워커 서비스 바인딩 */
  TOSS_MTLS: Fetcher;
  /** 로컬 전용: Access 공개키를 가짜 워커에서 받는다. 배포에는 없다(전역 fetch로 팀 도메인에서 받음) */
  ACCESS_CERTS?: Fetcher;
  ALLOWED_ORIGINS: string;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  ADMIN_EMAILS: string;
  /** 구글 플레이 버전(없으면 /v1/auth/play는 503). 클라이언트 ID·패키지 이름은 vars, 나머지는 secret */
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  /** 서비스 계정 JSON 키 전체(구매 확인용, Play Console에서 '주문 보기' 권한) */
  GOOGLE_SERVICE_ACCOUNT_KEY?: string;
  PLAY_PACKAGE_NAME?: string;
  /** 테스트 전용: Google API를 가짜 워커로 부른다. 배포에는 없다(전역 fetch) */
  GOOGLE_API?: Fetcher;
}

export const now = () => Date.now();

/** 한국 날짜(YYYY-MM-DD) */
export function kstDate(ms: number) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
