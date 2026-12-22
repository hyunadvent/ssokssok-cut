package com.wevery.ssokssokcut;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 앱 안 플러그인(npm 패키지가 아닌 것)은 super.onCreate 전에 등록한다
        registerPlugin(PlayGamesPlugin.class);
        registerPlugin(PlayBillingPlugin.class);
        super.onCreate(savedInstanceState);
        // 게임은 60fps로 그린다. 120Hz 화면을 계속 켜 두면 배터리와 발열만 늘어 60Hz를 요청한다
        WindowManager.LayoutParams attrs = getWindow().getAttributes();
        attrs.preferredRefreshRate = 60f;
        getWindow().setAttributes(attrs);
    }
}
