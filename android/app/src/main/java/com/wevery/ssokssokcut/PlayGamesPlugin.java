package com.wevery.ssokssokcut;

import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;

/**
 * Play 게임즈 서비스 v2: 로그인, 서버 인증 코드, 리더보드.
 * 웹 쪽은 src/platform/sdk.play.ts가 registerPlugin("PlayGames")로 부른다.
 * 프로젝트 ID(res/values/play_ids.xml의 game_services_project_id)가 비어 있으면("0") 쓰지 않는다.
 */
@CapacitorPlugin(name = "PlayGames")
public class PlayGamesPlugin extends Plugin {

    private boolean initialized = false;

    private boolean configured() {
        String id = getContext().getString(R.string.game_services_project_id);
        return id != null && !id.isEmpty() && !"0".equals(id);
    }

    private boolean ensureInit() {
        if (!configured()) return false;
        if (!initialized) {
            PlayGamesSdk.initialize(getContext());
            initialized = true;
        }
        return true;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", ensureInit());
        call.resolve(r);
    }

    /** 자동 로그인 결과를 확인하고, 안 돼 있으면 로그인 화면을 띄운다 */
    @PluginMethod
    public void signIn(PluginCall call) {
        if (!ensureInit()) {
            call.reject("Play Games is not configured", "NOT_CONFIGURED");
            return;
        }
        PlayGames.getGamesSignInClient(getActivity())
            .isAuthenticated()
            .addOnCompleteListener(t -> {
                if (t.isSuccessful() && t.getResult().isAuthenticated()) {
                    resolveAuth(call, true);
                    return;
                }
                PlayGames.getGamesSignInClient(getActivity())
                    .signIn()
                    .addOnCompleteListener(s -> resolveAuth(call, s.isSuccessful() && s.getResult().isAuthenticated()));
            });
    }

    private void resolveAuth(PluginCall call, boolean ok) {
        JSObject r = new JSObject();
        r.put("authenticated", ok);
        call.resolve(r);
    }

    /** 서버가 Google과 교환할 일회용 인증 코드(serverClientId는 OAuth 웹 클라이언트 ID) */
    @PluginMethod
    public void requestServerSideAccess(PluginCall call) {
        String clientId = call.getString("serverClientId");
        if (!ensureInit() || clientId == null || clientId.isEmpty()) {
            call.reject("Play Games is not configured", "NOT_CONFIGURED");
            return;
        }
        PlayGames.getGamesSignInClient(getActivity())
            .requestServerSideAccess(clientId, false)
            .addOnCompleteListener(t -> {
                if (!t.isSuccessful() || t.getResult() == null) {
                    call.reject("requestServerSideAccess failed", "AUTH_CODE_FAILED");
                    return;
                }
                JSObject r = new JSObject();
                r.put("code", t.getResult());
                call.resolve(r);
            });
    }

    @PluginMethod
    public void submitScore(PluginCall call) {
        String id = call.getString("leaderboardId");
        Double score = call.getDouble("score");
        if (!ensureInit() || id == null || id.isEmpty() || score == null) {
            call.reject("bad arguments", "BAD_ARGS");
            return;
        }
        PlayGames.getLeaderboardsClient(getActivity()).submitScore(id, score.longValue());
        call.resolve();
    }

    @PluginMethod
    public void showLeaderboard(PluginCall call) {
        String id = call.getString("leaderboardId");
        if (!ensureInit() || id == null || id.isEmpty()) {
            call.reject("bad arguments", "BAD_ARGS");
            return;
        }
        PlayGames.getLeaderboardsClient(getActivity())
            .getLeaderboardIntent(id)
            .addOnCompleteListener(t -> {
                if (!t.isSuccessful() || t.getResult() == null) {
                    call.reject("leaderboard unavailable", "LEADERBOARD_FAILED");
                    return;
                }
                startActivityForResult(call, t.getResult(), "leaderboardClosed");
            });
    }

    @ActivityCallback
    private void leaderboardClosed(PluginCall call, ActivityResult result) {
        if (call != null) call.resolve();
    }
}
