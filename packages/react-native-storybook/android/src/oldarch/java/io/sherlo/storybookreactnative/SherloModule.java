package io.sherlo.storybookreactnative;

// Android Framework Imports
import android.app.Activity;
import android.util.Log;

// React Native Bridge Imports
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.Promise;

import io.sherlo.mocking.SherloRequestAnswers;

// Java Utility and IO Imports
import java.util.Map;

/**
 * Legacy implementation of SherloModule for React Native for old architecture.
 * Native module that exposes Sherlo functionality to JavaScript.
 * Acts as a thin wrapper around SherloModuleCore which contains the actual implementation.
 */
public class SherloModule extends ReactContextBaseJavaModule {
    public static final String NAME = "SherloModule";
    private static final String TAG = "SherloModule:Construct";
    private final SherloModuleCore moduleCore;

    /**
     * Initializes the module with the React context and creates the core implementation.
     *
     * @param reactContext The React Native application context
     */
    public SherloModule(ReactApplicationContext reactContext) {
        super(reactContext);
        Log.i(TAG, "constructor fired tid=" + Thread.currentThread().getName());
        this.moduleCore = new SherloModuleCore(reactContext);
    }

    /**
     * Returns the name of this module for React Native.
     *
     * @return The module name ("SherloModule")
     */
    @Override
    public String getName() {
        return NAME;
    }

    /**
     * Exposes constants to JavaScript, including mode, config, and state information.
     *
     * @return A map of constants for the JavaScript side
     */
    @Override
    public Map<String, Object> getConstants() {
        return moduleCore.getSherloConstants().toHashMap();
    }

    /**
     * The sealed JS core native code picked, as JSON. Synchronous: JavaScript evaluates it on import.
     */
    @ReactMethod(isBlockingSynchronousMethod = true)
    public String loadCore() {
        return SherloModuleCore.loadCore(getReactApplicationContext());
    }

    // ==== The Connection ====

    /**
     * Sends one message over the app's connection.
     */
    @ReactMethod
    public void sendMessage(String messageJson) {
        moduleCore.sendMessage(messageJson);
    }

    /**
     * Opens the connection to the bundler's Sherlo address, unless one is open.
     */
    @ReactMethod
    public void dialBundler(String address) {
        moduleCore.dialBundler(address);
    }

    /**
     * The memory the app's process uses, in MB.
     */
    @ReactMethod
    public void getMemoryMb(Promise promise) {
        moduleCore.getMemoryMb(promise);
    }

    /**
     * Starts the app's JavaScript again in the same process.
     */
    @ReactMethod
    public void reloadJavaScript() {
        moduleCore.reloadJavaScript();
    }

    /**
     * NativeEventEmitter's call: the connection raises its events whether or not anyone listens.
     */
    @ReactMethod
    public void addListener(String eventName) {
    }

    /**
     * NativeEventEmitter's call: the connection raises its events whether or not anyone listens.
     */
    @ReactMethod
    public void removeListeners(double count) {
    }

    // ==== Storybook Methods ====

    /**
     * Toggles between Storybook and default mode.
     */
    @ReactMethod
    public void toggleStorybook() {
        moduleCore.toggleStorybook(getCurrentActivity());
    }

    /**
     * Explicitly switches to Storybook mode.
     */
    @ReactMethod
    public void openStorybook() {
        moduleCore.openStorybook(getCurrentActivity());
    }

    /**
     * Explicitly switches to default mode.
     */
    @ReactMethod
    public void closeStorybook() {
        moduleCore.closeStorybook(getCurrentActivity());
    }

    /**
     * Explicitly switches to testing mode, by reloading the JavaScript.
     *
     * @param storyId    the story to land the reloaded app on directly, or empty when there is none.
     * @param configJson the settings to hand the reloaded app over as `config`.
     */
    @ReactMethod
    public void openTesting(String storyId, String configJson) {
        moduleCore.openTesting(storyId, configJson);
    }

    // ==== Error Reporting ====

    /**
     * Sends a NATIVE_ERROR over the app's connection.
     *
     * @param errorCode The error code
     * @param message Human-readable error description
     */
    @ReactMethod
    public void sendNativeError(String errorCode, String message, String dataJson) {
        moduleCore.sendNativeError(errorCode, message, dataJson);
    }

    /**
     * Sends a JS_ERROR for module-eval errors caught by the metro __r polyfill, and waits until the
     * socket took it.
     */
    @ReactMethod(isBlockingSynchronousMethod = true)
    public boolean reportEarlyJsError(String name, String message, String stack) {
        return moduleCore.reportEarlyJsError(name, message, stack);
    }

    /** Puts a story's request rules in effect in native code (SherloRequestAnswers). */
    @ReactMethod(isBlockingSynchronousMethod = true)
    public boolean setNativeRequestAnswers(String rulesJson) {
        return SherloRequestAnswers.setRulesJson(getReactApplicationContext(), rulesJson);
    }

    // ==== Inspector Methods ====

    /**
     * Gets UI inspector data from the current view hierarchy.
     *
     * @param promise Promise to resolve with the inspector data
     */
    @ReactMethod
    public void getInspectorData(Promise promise) {
        Activity activity = getCurrentActivity();
        moduleCore.getInspectorData(activity, promise);
    }

    /**
     * The labeled views of every window shown, as JSON: always empty on Android.
     *
     * @param promise Promise to resolve with the JSON list
     */
    @ReactMethod
    public void getWindowViews(Promise promise) {
        moduleCore.getWindowViews(promise);
    }

    /**
     * Touches the screen at (x, y), in points, for holdMs, as a finger does: a scene's tap.
     *
     * @param promise Promise to resolve with whether React took the touch, the hit view's tag and class
     */
    @ReactMethod
    public void tap(double x, double y, double holdMs, Promise promise) {
        moduleCore.tap(getCurrentActivity(), x, y, holdMs, promise);
    }

    /**
     * Touches (x, y) in only the window at windowIndex of getWindowViews' list. Android's
     * getWindowViews answers [], so there is one window: this taps as tap does and ignores windowIndex.
     *
     * @param promise Promise to resolve as tap does
     */
    @ReactMethod
    public void tapInWindow(double x, double y, double holdMs, double windowIndex, Promise promise) {
        moduleCore.tap(getCurrentActivity(), x, y, holdMs, promise);
    }

    /**
     * Drags a finger from (fromX, fromY) to (toX, toY), in points, over durationMs: a scene's swipe.
     *
     * @param promise Promise to resolve with whether React took the touch, the hit view's tag and class
     */
    @ReactMethod
    public void swipe(double fromX, double fromY, double toX, double toY, double durationMs,
            Promise promise) {
        moduleCore.swipe(getCurrentActivity(), fromX, fromY, toX, toY, durationMs, promise);
    }

    /**
     * Whether each view named by testID is drawn, from the native view tree.
     *
     * @param testIDsJson A JSON list of testIDs
     * @param promise Promise to resolve with a JSON object of visible, invisible, absent or unreached by testID
     */
    @ReactMethod
    public void getViewVisibility(String testIDsJson, Promise promise) {
        Activity activity = getCurrentActivity();
        moduleCore.getViewVisibility(activity, testIDsJson, promise);
    }

    /**
     * Checks if the UI is stable by comparing consecutive screenshots.
     *
     * @param requiredMatches The number of consecutive matching screenshots needed
     * @param minScreenshotsCount The minimum number of screenshots to take when checking for stability
     * @param intervalMs The interval between each screenshot in milliseconds
     * @param timeoutMs The overall timeout in milliseconds
     * @param saveScreenshots Ignored: the app keeps no Sherlo file, screenshots included
     * @param threshold Matching threshold (0.0 to 1.0); smaller values are more sensitive
     * @param includeAA If false, ignore anti-aliased pixels when counting differences
     * @param promise Promise to resolve with true if UI becomes stable, false if timeout occurs
     */
    @ReactMethod
    public void stabilize(int requiredMatches, int minScreenshotsCount, int intervalMs, int timeoutMs, boolean saveScreenshots, double threshold, boolean includeAA, Promise promise) {
        Activity activity = getCurrentActivity();
        moduleCore.stabilize(activity, requiredMatches, minScreenshotsCount, intervalMs, timeoutMs, threshold, includeAA, promise);
    }

    /**
     * Native paint barrier: resolves once a real frame is committed,
     * or false if timeoutMs elapses first.
     *
     * @param timeoutMs Cap on how long to wait for a frame commit (ms)
     * @param promise Promise to resolve with true on frame commit, false on timeout
     */
    @ReactMethod
    public void awaitFrameCommit(double timeoutMs, Promise promise) {
        Activity activity = getCurrentActivity();
        moduleCore.awaitFrameCommit(activity, (int)timeoutMs, promise);
    }

    /**
     * Holds nothing and resolves false: the animator scale of 0 that a test run and a local
     * capture's clean device set already ends every Lottie and native loop on one frame.
     */
    @ReactMethod
    public void holdAnimationsStill(Promise promise) {
        promise.resolve(false);
    }

    /**
     * Detects if the currently visible screen can be vertically scrolled for long-screenshot capture.
     *
     * @param promise Promise to resolve with boolean (true if scrollable, false otherwise)
     */
    @ReactMethod
    public void isScrollable(Promise promise) {
        Activity activity = getCurrentActivity();
        moduleCore.isScrollable(activity, promise);
    }

    /**
     * Deterministically scrolls to a checkpoint index.
     *
     * @param index The checkpoint index (0-based)
     * @param offset The vertical offset per checkpoint (in pixels)
     * @param maxIndex The maximum allowed index
     */
    @ReactMethod
    public void scrollToCheckpoint(double index, double offset, double maxIndex, Promise promise) {
        Activity activity = getCurrentActivity();
        moduleCore.scrollToCheckpoint(activity, index, offset, maxIndex, promise);
    }

    /**
     * Cancel signal for the native NOT_DISPLAYED watchdog timer.
     * Called from JS getStorybook() to indicate Storybook is being used.
     */
    @ReactMethod
    public void notifyGetStorybookCalled() {
        SherloInitProvider.setGetStorybookCalled();
        SherloInitProvider.cancelStorybookNotDisplayedTimer();
    }

}
