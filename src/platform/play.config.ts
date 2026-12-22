/**
 * 구글 플레이 버전 설정값. 모두 공개돼도 되는 ID다(비밀값은 여기에 두지 않는다).
 * 콘솔에서 받은 값으로 채운다. 비어 있으면 아래처럼 동작한다.
 * - 광고 단위: 그 광고를 불러오지도 띄우지도 않는다(토스 버전과 같다). 개발 서버(npm run dev)에서는 늘 Google 테스트 광고 단위를 쓴다.
 * - 리더보드 ID: 랭킹 버튼을 누르면 '열 수 없어요' 안내를 띄운다.
 * - 서버 클라이언트 ID: 서버 로그인(동기화)을 하지 않고 기기 저장소만 쓴다.
 *
 * 앱 ID(AdMob 앱 ID, Play 게임즈 프로젝트 ID)는 `android/app/src/main/res/values/play_ids.xml`에 넣는다.
 */
export const PLAY_CONFIG = {
  /** AdMob 보상형 광고 단위(ca-app-pub-…/…) */
  admob: {
    /** 들켰을 때 광고 보고 이어하기 */
    rewardedContinue: "ca-app-pub-1490442534114049/1041601301",
    /** 게임 시작 전 '애교부리기' 지급 */
    rewardedItem: "",
    /** 결과 화면 코인 2배 */
    rewardedDouble: "ca-app-pub-1490442534114049/1313064049",
  },
  /** Play 게임즈 서비스 리더보드 ID(새치기한 사람 수) */
  leaderboardId: "",
  /** Google Cloud OAuth '웹 애플리케이션' 클라이언트 ID(…apps.googleusercontent.com). 서버가 인증 코드를 교환할 때 같은 ID를 쓴다 */
  serverClientId: "",
  /** 스토어 주소(공유 문구에 붙인다). 패키지 이름과 같게 맞춘다 */
  storeUrl: "https://play.google.com/store/apps/details?id=com.wevery.ssokssokcut",
};

/** Google이 공개한 Android 보상형 테스트 광고 단위 */
export const ADMOB_TEST_REWARDED = "ca-app-pub-3940256099942544/5224354917";
