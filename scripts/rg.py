"""Explicit RG USB interoperability check. No resident service or installed agent."""
import argparse
import contextlib
import hashlib
import re
import secrets
import signal
import subprocess
import tempfile
import time
from pathlib import Path


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def command(*args, timeout=15):
    # Some tools include the device serial in their output. Never relay raw output/errors.
    try:
        proc = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        raise RuntimeError(args[0] + " unavailable or timed out") from None
    require(proc.returncode == 0, args[0] + " failed")
    return proc.stdout.decode(errors="replace").strip()


class Device:
    def __init__(self, transport):
        self.transport = transport
        self.serial = self.adb("get-serialno")
        devices = command("adb", "devices", "-l").splitlines()[1:]
        require(len(devices) == 1 and re.fullmatch(
            re.escape(self.serial) + r"\s+device usb:\S+ product:glasses model:RG_glasses device:glasses transport_id:"
            + transport, devices[0]), "Need one authorized USB RG with the selected transport ID")
        self.run = secrets.token_hex(4)

    def adb(self, *args):
        return command("adb", "-t", self.transport, *args)

    def aix(self, *args):
        return command("aix", *args, "-s", self.serial)

    def state(self):
        snapshot = self.aix("device")
        for key in ("Developer Mode: disabled", "Widget Runtime: ready", "Dynamic Widget Placements (0):"):
            require(key in snapshot, "Need disabled developer mode, ready widgets and zero dynamic widgets")
        config = re.search(r"Configuration Version: (\S+)", snapshot)
        require(config, "Missing widget configuration")
        print("Developer Mode disabled. Zero dynamic widgets.", flush=True)
        return config.group(1), snapshot.split("Installed Agents", 1)[-1]

    @contextlib.contextmanager
    def guard(self):
        require("com.rokid.os.sprite.launcher/" in self.adb("shell", "dumpsys window | grep mFocusedApp"),
                "Need idle RG launcher")
        require(not self.adb("shell", "pidof screenrecord || true"), "Recording active")
        before = self.state()
        mappings = self.adb("reverse", "--list")
        require(not mappings, "Unexpected existing reverse mapping")

        def interrupt(*_):
            raise SystemExit("Interrupted")

        signals = (signal.SIGINT, signal.SIGHUP, signal.SIGTERM)
        for sig in signals:
            signal.signal(sig, interrupt)
        try:
            self.aix("device", "set-dev")
            yield
        finally:
            for sig in signals:
                signal.signal(sig, signal.SIG_IGN)
            for attempt in range(3):
                try:
                    self.aix("device", "unset-dev")
                    require(before == self.state(), "Widget configuration or installed agent list changed")
                    break
                except RuntimeError:
                    if attempt == 2:
                        raise
                    time.sleep(1)
            require(self.adb("reverse", "--list") == mappings, "Check residual USB mappings")
            print("Developer mode, widgets, agent list and reverse mappings restored")

    @contextlib.contextmanager
    def reverse(self, destination):
        # Explicit distinct ports. tcp:0 did not work reliably with platform-tools 37.0.3.
        port = str(22300 + secrets.randbelow(8000))
        source = "tcp:" + port
        self.adb("reverse", "--no-rebind", source, destination)
        try:
            yield port
        finally:
            if source + " " + destination in self.adb("reverse", "--list"):
                self.adb("reverse", "--remove", source)

    def events(self):
        data = self.adb("logcat", "-d", "-t", "1400", "-v", "brief", "Ink:I", "*:S")
        return re.findall("OGHUD-" + self.run + r"-([A-Za-z0-9.\-]{1,100})", data)

    def exercise(self):
        for _ in range(36):
            time.sleep(.45)
            trace = self.events()
            if any(s.startswith("online-") or "fail" in s or "error" in s for s in trace):
                break
        print("RG", trace, flush=True)
        require(trace and trace[-1].startswith("online-"), "No confirmed list, no keys sent")
        # The regular page can be tested by hand. Send keys only on the traced test page.
        def press(key):
            require(self.events()[-1].startswith("online-"), "Test view no longer online")
            self.adb("shell", "input", "keyevent", str(key))
            time.sleep(.45)

        for key in [20, 20, 20, 20, 19]:
            press(key)
        if "-chats-" in trace[-1]:
            for _ in range(4):
                if "-refresh-" in self.events()[-1]:
                    break
                press(19)
            require("-refresh-" in self.events()[-1], "Refresh not selected, no Enter sent")
        press(66)
        time.sleep(1)
        refreshed = self.events()
        print("Refresh", refreshed[-9:], flush=True)
        require(sum(s.startswith("list-") for s in refreshed) >= 2, "No refresh")
        press(4)
        require(self.events()[-1].startswith("release-"), "Disconnect not confirmed")
        print("Disconnected")

    def launch(self, page):
        name = "aix-debug-" + hashlib.sha256(str(page.resolve()).encode()).hexdigest() + ".ink"
        staged = "/sdcard/aiui/package/.staging/adb/" + name
        self.adb("shell", "test", "!", "-e", staged)
        digest = hashlib.sha256(page.read_bytes()).hexdigest()
        try:
            self.aix("launch-page", str(page))
            self.exercise()
        finally:
            actual = self.adb("shell", "sha256sum " + staged + " 2>/dev/null || true")
            if actual.startswith(digest + " "):
                self.adb("shell", "rm", staged)

    def test(self):
        Path(".local").mkdir(exist_ok=True)
        with self.guard(), tempfile.TemporaryDirectory(dir=".local") as private:
            sock = str(Path(private).resolve() / "d.sock")
            require(len(sock.encode()) < 103, "Checkout path too long for private Unix socket")
            with self.reverse("localfilesystem:" + sock) as delivery, self.reverse("tcp:6768") as direct:
                proc = subprocess.Popen(["node", "scripts/rg-offer.mjs", self.run, sock, delivery,
                                         direct, self.transport], stdin=subprocess.PIPE, start_new_session=True)
                try:
                    for _ in range(50):
                        if Path(sock).is_socket() or proc.poll() is not None:
                            break
                        time.sleep(.1)
                    require(proc.poll() is None and Path(sock).is_socket(), "Offer delivery not ready")
                    self.launch(Path(".local/check.ink"))
                finally:
                    proc.stdin.close()
                    require(proc.wait(timeout=20) == 0, "Verify test device revocation in Orca")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--transport", required=True, type=int, help="adb USB transport ID of the idle RG")
    parser.add_argument("--pair-and-revoke", action="store_true", required=True,
                        help="Temporarily enable AIUI dev mode, create and revoke one test pairing")
    args = parser.parse_args()
    Device(str(args.transport)).test()
