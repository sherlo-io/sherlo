package io.sherlo.storybookreactnative;

/**
 * Where the request answering goes on React Native's clients (SherloInitProvider), so a release app
 * outside a Sherlo run keeps React Native's own clients, as on iOS.
 */
final class SherloRunGate {
    private SherloRunGate() {}

    /**
     * Whether a Sherlo run can follow in a release build: outside default mode, or when the launch
     * carried the runner's address on this device's loopback (the only address a run starts from).
     * In a debuggable build one always can, and the answering code sees that itself.
     */
    static boolean runCanFollow(boolean defaultMode, String addressHandedAtLaunch) {
        return !defaultMode
                || (addressHandedAtLaunch != null && SherloSocket.isLoopbackAddress(addressHandedAtLaunch));
    }
}
