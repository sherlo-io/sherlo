package io.sherlo.storybookreactnative;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class SherloRunGateTest {

    private static final String RUNNER_ADDRESS = "ws://127.0.0.1:39123/sherlo/line";

    @Test
    public void aLaunchCarryingTheRunnersAddressInstallsTheAnswers() {
        assertTrue(SherloRunGate.runCanFollow(true, RUNNER_ADDRESS));
    }

    @Test
    public void aReleaseLaunchWithNoAddressAndDefaultModeInstallsNothing() {
        assertFalse(SherloRunGate.runCanFollow(true, null));
        assertFalse(SherloRunGate.runCanFollow(true, ""));
    }

    @Test
    public void anAddressOffThisDevicesLoopbackInstallsNothingInARelease() {
        assertFalse(SherloRunGate.runCanFollow(true, "ws://192.168.1.20:39123/sherlo/line"));
    }

    @Test
    public void aReleaseOutsideDefaultModeInstallsTheAnswers() {
        assertTrue(SherloRunGate.runCanFollow(false, null));
    }
}
