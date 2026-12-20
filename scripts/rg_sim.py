"""Run a synthetic, loopback-only session on a single idle RG. No live audio."""
import argparse
import io
import subprocess
import tempfile
import time
from pathlib import Path

from PIL import Image

from rg import Device, command, require


class Simulator(Device):
    def foreground(self):
        focus = self.adb("shell", "dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'")
        require(("com.rokid.os.sprite.assistserver" in focus or "GlassesActivity" in focus) and
                ("com.rokid.os.sprite.launcher/" in focus or "GlassesActivity" in focus),
                "Debug page no longer in foreground")
        events = self.events()
        require("online" in events and "hidden" not in events and not any(
            e.startswith(("error-", "caught-")) for e in events), "Simulation page inactive")

    def press(self, key):
        self.foreground()
        self.adb("shell", "input", "keyevent", str(key))
        time.sleep(.58)

    def capture(self, name):
        self.foreground()
        raw = subprocess.check_output(["adb", "-t", self.transport, "exec-out", "screencap", "-p"],
                                      stderr=subprocess.DEVNULL, timeout=5)
        self.foreground()
        # Only retain the known foreground synthetic screen. Reject overlays.
        screen = Image.open(io.BytesIO(raw)).convert("RGB")
        require(screen.size == (480, 640), "Unexpected display")
        hud = screen.crop((0, 40, 480, 392))
        rgba = hud.getextrema()
        require(rgba[0][1] < 40 and rgba[2][1] < 40 and rgba[1][1] > 180, "Unexpected overlay")
        # Match both rows of our bright SIM glyphs. Never persist another foreground app.
        mark = ["".join("#" if hud.getpixel((x, y))[1] > 100 else " "
                        for x in range(40, 95)).strip() for y in (24, 30)]
        require(mark == ["######     ##   ##           ##", "####        ##   ##  ##   ### ##"],
                "Missing SIM label")
        self.frames[name] = raw
        print("Captured", name, flush=True)

    def exercise(self):
        for _ in range(24):
            time.sleep(.3)
            trace = self.events()
            if "online" in trace or any(e.startswith("error-") for e in trace):
                break
        print("Synthetic startup", trace, flush=True)
        require("online" in trace, "Simulation did not start")
        self.capture("bots")
        enter, up, down, back = 66, 19, 20, 4
        for action in [
            enter, enter, "chats", enter, "history", down, "continued", up, up, "user", down,
            enter, down, enter, "voice", enter, "review", down, "review-end",
            enter, down, "confirm", enter, "receipt", enter, "reply",
            back, back, enter, down, enter, back, "disconnected"
        ]:
            if isinstance(action, int):
                self.press(action)
            else:
                self.capture(action)
        self.press(back)  # Exit our own disconnected page, do not leave it on the host stack.
        keys = sum(s.startswith("key-") for s in self.events())
        print("Injected keys", keys, flush=True)
        require(keys == 23, "Key count changed")

    def run_fixture(self):
        self.frames = {}
        for _ in range(3):
            require("com.rokid.os.sprite.launcher/" in self.adb("shell", "dumpsys window | grep mFocusedApp")
                    and not self.adb("shell", "ps -A -o NAME | grep -E 'dev[.]ink[.]test|mono[.]bench' || true"),
                    "RG is in use")
            time.sleep(1)
        command("node_modules/.bin/esbuild", "scripts/rg-sim.mjs", "--bundle", "--format=esm",
                "--platform=node", "--packages=external", "--outfile=.local/sim.mjs")
        with tempfile.TemporaryDirectory(dir=".local") as private:
            sock = Path(private).resolve() / "s"
            require(len(str(sock).encode()) < 103, "Checkout path too long")
            page = Path(private) / "sim.ink"
            with self.guard(), self.reverse("localfilesystem:" + str(sock)) as port:
                proc = subprocess.Popen(["node", ".local/sim.mjs", self.run, str(sock), port, str(page)],
                                        stdin=subprocess.PIPE, start_new_session=True)
                try:
                    for _ in range(60):
                        if sock.is_socket() or proc.poll() is not None:
                            break
                        time.sleep(.1)
                    require(sock.is_socket() and proc.poll() is None, "Simulation not ready")
                    self.launch(page)
                finally:
                    proc.stdin.close()
                    code = proc.wait(timeout=8)

        require(code == 0, "Unexpected test RPC sequence")
        out = Path(".local/rg-simulation")
        out.mkdir(exist_ok=True)
        for name, raw in self.frames.items():
            (out / (name + ".png")).write_bytes(raw)
        print("Synthetic captures saved in", out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--transport", required=True, type=int)
    parser.add_argument("--simulate", action="store_true", required=True)
    args = parser.parse_args()
    Simulator(str(args.transport)).run_fixture()
