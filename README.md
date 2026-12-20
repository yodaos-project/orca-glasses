# Orca Glasses

See which Orca bots need attention without opening a chat. Orca Glasses is an independent, read-only AIUI client for **Rokid Glasses (RG)** with a 480 × 352 monochrome green HUD.

**Experimental.** In a USB test, the glasses and Orca Desktop 1.4.313 both reported eight bots. The glasses decoded a QR image in memory. The debug page lacked camera access, so scanning a desktop screen remains unverified.

![Green HUD illustration with bot 5 of 8 selected, three pending items and one paused bot](docs/hud.svg)

*Illustration with sample data and English labels. The [actual RG display](evidence/list2.png) uses Chinese controls. Bot names are redacted in the capture.*

[Quick start](#quick-start) · [Build](#build-the-aix-package) · [Controls](#pair-and-navigate) · [RG tests](#hardware-results)

## Quick start

Run these commands from the repository root with Node.js 22.13+ and npm. No device, desktop session or AIX tools are needed.

```sh
npm ci --no-audit --no-fund
npm test
```

Installation needs network access unless dependencies are cached. The tests run offline. Expect **26 passed, 0 failed**. They exercise the desktop protocol with temporary keys, simulate camera and socket events, and check that the client rejects invalid invitations, key mismatches and late replies.

## Build the AIX package

For the full check, put Python 3 and the AIX CLI on your `PATH`. The build passed on macOS with Node.js 22.13.0 and 26.13.1, npm 11.20.0, Python 3.9.6 and AIX CLI 0.13.0.

If you need the CLI, install it locally and add it to the current shell.

```sh
npm install --prefix .local/tools --no-audit --no-fund @yodaos-pkg/aix-cli@0.13.0
export PATH="$PWD/.local/tools/node_modules/.bin:$PATH"
```

After the quick start, verify the full build.

```sh
npm run verify
aix list dist/orca-glasses.aix
```

Look for `0 diagnostic(s)`, `Packed setup passed` and six archive entries. Verification runs the bundled page offline against Orca's desktop encryption code with a simulated camera and socket. [See sample output](evidence/offline.txt).

For a build alone, use `npm run build`. It bundles imports from outside `app/`, runs `aix check` and writes the package (`dist/orca-glasses.aix`) and standalone debug page (`dist/orca-glasses.ink`).

> **Upload warning.** A successful `aix install` with CLI 0.13.0 queues the app for upload through the paired phone. The commands above stop at local verification. A local-only installation path for the full package remains unverified.

## Pair and navigate

The intended camera flow needs an AIUI host that can load the package and grant camera access. The build targets Ink `>=0.22.0-rc.20261215205547` with `getUserMedia`, `ImageCapture`, `BarcodeDetector`, WebSocket, BigInt and `crypto.getRandomValues`.

1. On your trusted desktop, open **Orca Settings → Mobile**. Choose a local direct connection. The glasses must be able to reach the address in the invitation.
2. Keep Orca Glasses in the foreground. Press **Enter** and hold one QR code steady in view. Scanning stops on a match, after ten frames or after 16 seconds.
3. Browse up to four rows at a time. The header shows your position and the list size. **Needs You** shows the total when the host supplies counts. Each row can show a paused state and a `+N` count.

| Key | Intended gesture | Action |
| --- | --- | --- |
| Enter | Tap | Scan, retry or refresh the list |
| Up / Down | Swipe | Move one row |
| Backspace | Double tap | Cancel or disconnect. Press again at the start screen to exit. |

The list is a snapshot. Refresh to see changes. Hiding or closing the page ends the session. Scan again to reconnect.

## Privacy and revocation

Treat each invitation like a password. Keep QR codes, screenshots of invitations and raw logs out of chats and issue reports.

The [manifest](app/app.json) requests only `CAMERA` and `INTERNET`. The page captures no audio, releases each frame and stops the camera before connecting. The glasses keep session data in memory only. JavaScript cannot guarantee immediate erasure of every copy.

**Disconnecting leaves the desktop pairing in place.** This client is read-only, but Orca grants a regular Mobile pairing. In **Settings → Mobile**, match the device name and pairing time, then revoke just that record.

## How it works

- [The page](src/page.js) handles the camera, key events and [Ink layout](app/pages/home.ink). It discards late callbacks from previous sessions.
- [The protocol adapter](src/protocol.js) accepts direct Mobile v2 invitations, pins the desktop key from the QR code and authenticates using end-to-end encryption (E2EE v2) over WebSocket. It refuses downgrades and requires secure randomness.
- [The client](src/client.js) sends only `runtime.clientCapabilities.update`, `status.get` and `bots.list`. It checks for `bots.mobile.v1` before reading the list. Refresh repeats only `bots.list`.

There are no chat, approval, read receipt or terminal actions. See the [Orca source provenance](vendor/orca/README.md) and [upstream MIT license](vendor/orca/LICENSE).

## Hardware results

| Check | RG result |
| --- | --- |
| Pairing | Native `BarcodeDetector` decoded an in-memory image. E2EE v2 authentication passed over USB via `adb reverse`. |
| Host and list | RPC v3, eight bots before and after refresh, **Needs You 0**. Offline fixtures cover nonzero counts. |
| Injected keys | [Row 1](evidence/list.png) → [row 5](evidence/list2.png) → row 4 → refresh → [disconnect](evidence/disconnected.png). |
| Camera | The [debug page](evidence/final-guide.png) showed [permission denied](evidence/final-scan.png) without a prompt. |
| Unverified | Optical scanning, Wi-Fi, WSS, physical gestures and full-package installation. |

The [RG test report](evidence/README.md) covers timing and cleanup. The optional [USB procedure](evidence/USB.md) creates and revokes a real pairing. It runs separately from the offline checks.

## Troubleshooting

- **Camera denied** — Stop and use a host that grants camera access through its normal permission flow.
- **QR rejected** — Show one fresh, local Mobile invitation. Runtime codes, relay links and mixed-mode invitations are unsupported.
- **Host verification failed** — Check the desktop and invitation source. Never bypass the key check.
- **No connection or no list** — Check the direct route and desktop support for `bots.mobile.v1`. Keep public network access disabled.
