# RG hardware test report · 0.1.0

This report and its checksums describe the original pairing and bot list build. The [0.2.0 report](phase2/README.md) covers conversation history and reviewed voice replies with synthetic data.

On 21 December 2026, Rokid Glasses and Orca Desktop 1.4.313 both reported **eight bots**. The HUD showed **Needs You 0**. The glasses ran an AIUI debug page over USB. The test covered a real Mobile pairing and list retrieval using a QR image generated in memory. The camera permission check failed before optical scanning could begin.

[Project overview](../README.md) · [USB test procedure](USB.md) · [Offline test output](offline.txt)

## Setup

- RG, product `glasses`, Assist Server 1.32.0, Ink `0.22.0-rc.20261215205547`. The HUD occupied 480 × 352 pixels on a 480 × 640 capture.
- Desktop protocol sources pinned to [Orca v1.4.313](../vendor/orca/README.md), revision `be7fd366`. No changes to Orca, Ink, the Android host, system permissions or network listeners.
- The host already listened on port 6768. The glasses had no active Wi-Fi route. One `adb reverse` mapping connected the glasses directly to that port. A separate mapping delivered an encrypted, temporary invitation through a private Unix socket. The desktop helper did not authenticate or make RPC calls on behalf of the glasses.

## Results

| Check | Observation |
| --- | --- |
| Optical capture | The [pairing guide](final-guide.png) appeared. Enter produced [permission denied](final-scan.png). Both `getUserMedia` and a separate camera probe returned `NotAllowedError` without a prompt. A single-page launch lacks the full manifest. No desktop screen was photographed. |
| QR decoding | The native `BarcodeDetector` first read synthetic text. The test page then encoded the real Mobile invitation as an in-memory `ImageBitmap` with error correction level M and four pixels per module. The production `readFrame` path decoded it. No QR image or invitation was displayed or saved. |
| Authentication | The glasses generated fresh keys and a nonce, verified the pinned desktop key in the direct context and accepted the encrypted E2EE v2 confirmation bound to the handshake. The new Mobile entry had a `lastSeenAt` value. |
| Host status | `status.get` returned app version 1.4.313, RPC v3 and `bots.mobile.v1`. The local Orca CLI reported a reachable host with the same version and capability. |
| Bot list | Both the initial request and refresh returned eight bots with **Needs You 0**. After checking that there were no saved remote environments, the official CLI returned eight local bots and zero remote bots. Offline fixtures cover nonzero counts. |
| Display and input | [Row 1](list.png) → Down four times → [row 5](list2.png) → Up to row 4 → Enter to refresh → [Back to disconnect](disconnected.png). Android key codes 20, 19, 66 and 4 were injected on the RG. |
| Package | The device ran a single page via `aix launch-page`. The test build replaced the image source and added redacted event tracing. It did not install or clear an app. A successful `aix install` would have queued a phone upload. |
| Offline checks | [26 tests passed](offline.txt). The archive contained six files, only camera and network permissions, and no test entry point. The bundled page also completed an offline session using Orca's desktop encryption code. |

## Timing on the glasses

The values below are rounded `performance.now()` readings in milliseconds from the in-memory QR run. Only stage names, versions, row indices, counts and timings were retained. An earlier run passed the in-memory invitation straight to the parser and returned the same list.

| Time (ms) | Event |
| ---: | --- |
| 1,876 | Synthetic QR self-test passed |
| 2,814 / 2,815 | Decrypted invitation and started image generation and detection |
| 3,642 | Found one code and ended scanning |
| 3,800 / 3,813 | Opened the direct connection and sent hello |
| 4,157 | Verified ready and the desktop public key, then started encrypted authentication |
| 4,175 | Authenticated and advertised an empty optional capability set |
| 4,181 | Requested `status.get` |
| 4,237 | Confirmed mobile bot support and requested `bots.list` |
| 4,338 | Received eight bots, zero pending items, row 1 selected |
| 6,187 / 6,671 / 7,166 / 7,653 | Moved to rows 2, 3, 4 and 5 |
| 8,495 | Returned to row 4 |
| 8,957 / 8,990 | Refreshed eight bots and retained row 4 |
| 11,606 | Disconnected and released the session |

In this run, authentication took **362 ms** from hello. List data arrived **525 ms** after hello. Refresh took **33 ms**. These intervals include JavaScript processing and state updates. They do not measure display latency or Wi-Fi performance.

## Reading the evidence

The screenshots include system margins and a system navigation hint below the HUD. Bot name regions were masked in memory before saving. Before masking, the four name regions contained 351, 764, 645 and 811 pixels with a green channel above 130 in the first capture, then 811, 896, 851 and 384 in the second. The counts show that the device drew text and changed the visible rows.

[SHA256SUMS](SHA256SUMS) identifies the original local build. Generated files are excluded from Git. AIX creates a fresh `VERSION` when packing, so a rebuilt archive can have a different digest even when the page bytes match. The [release check](../scripts/inspect_release.py) compares the packaged page to the standalone page from the same build.

## Cleanup and limits

- Developer mode was off before and after testing. There were no dynamic widgets. Resident widgets, widget configuration version and installed agents were unchanged. Switching modes advanced the runtime epoch. Temporary page files were removed after checking their hashes. No reverse mappings remained.
- On two early attempts, automatic `tcp:0` allocation with ADB 37.0.3 triggered a `disallowed connect` error, a host process restart and a temporary USB disconnect. Two subsequent runs succeeded with distinct explicit ports and `--no-rebind`. No ADB or system settings were changed.
- The unused entry from the first failed attempt was removed. Both successful test pairings were revoked and their absence confirmed. The original Mobile records were unchanged. For regular use, [revoke the desktop record separately](../README.md#privacy-and-revocation).
- The final build kept boolean literals for permission analysis and set the minimum Ink version to the tested release candidate. The final archive was checked in Node.js. The USB harness was subsequently refined for device selection, safety checks and cleanup without creating another real pairing.
- Optical scanning, Wi-Fi, WSS, physical gestures, full installation, device-specific background behavior, reconnection and long sessions remain unverified.
