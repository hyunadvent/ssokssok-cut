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
        // 게임은 초당 90장까지만 그린다(그래픽 설정의 부드러운 화면). 120Hz 화면을 계속 켜 두면 배터리와 발열만 늘어 90Hz를 요청한다
        WindowManager.LayoutParams attrs = getWindow().getAttributes();
        attrs.preferredRefreshRate = 90f;
        getWindow().setAttributes(attrs);
    }
}
