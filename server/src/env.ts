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
}

export const now = () => Date.now();

/** 한국 날짜(YYYY-MM-DD) */
export function kstDate(ms: number) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
