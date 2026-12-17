/**
 * 토스 구현(sdk.ts·iap.ts)과 구글 플레이 구현(sdk.play.ts·iap.play.ts)의 공개 이름·형태가 같은지 타입으로 확인한다.
 * 한쪽에만 함수를 추가하거나 형태를 바꾸면 `tsc`가 여기서 실패한다. 어디에서도 가져오지 않으므로 번들에 들어가지 않는다.
 */
import type * as TossSdk from "./sdk";
import type * as PlaySdk from "./sdk.play";
import type * as TossIap from "./iap";
import type * as PlayIap from "./iap.play";

export const sdkPlayToToss = (m: typeof PlaySdk): typeof TossSdk => m;
export const sdkTossToPlay = (m: typeof TossSdk): typeof PlaySdk => m;
export const iapPlayToToss = (m: typeof PlayIap): typeof TossIap => m;
export const iapTossToPlay = (m: typeof TossIap): typeof PlayIap => m;
