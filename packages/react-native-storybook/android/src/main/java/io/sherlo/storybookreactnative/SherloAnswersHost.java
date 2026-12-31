package io.sherlo.storybookreactnative;

import com.facebook.react.bridge.ReactApplicationContext;

import io.sherlo.mocking.SherloMockingHost;

/** Raises to JavaScript each request the native answering met that no rule matches. */
final class SherloAnswersHost implements SherloMockingHost {
    private static final String UNANSWERED_REQUEST_EVENT = "SherloUnansweredRequest";

    @Override
    public void emitUnansweredRequest(String requestJson) {
        ReactApplicationContext reactContext = SherloModuleCore.currentReactContext();
        if (reactContext == null || !reactContext.hasActiveReactInstance()) return;
        reactContext.emitDeviceEvent(UNANSWERED_REQUEST_EVENT, requestJson);
    }
}
