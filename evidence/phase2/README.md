# RG conversation and reply tests · 0.2.0

This report records the [original 0.2.0 layout](../../README.md#hardware-results) at revision `a17b033`. The current HUD opens chats directly and has separate [Ink screenshots](../../README.md#pair-and-navigate).

On 21 December 2026 a Rokid Glasses debug page sent **one confirmed synthetic message** to a private fixture over USB. The fixture returned a scripted answer on refresh. No real bot, assistant, user conversation, pairing record or microphone was involved.

[Project overview](../../README.md) · [Offline results](offline.txt) · [Device trace](rg.txt) · [Build digests](SHA256SUMS) · [Earlier desktop pairing test](../README.md)

## What ran on the glasses

The RG ran Ink `0.22.0-rc.20261215205547`. Its native WebSocket connected through one temporary `adb reverse` mapping to a Unix socket on the Mac. The [test page](../../test/rg-sim.js) generated an ephemeral invitation in memory, skipped the camera and replaced speech input with [a fixed Chinese transcript](../../test/synthetic.js). The [server](../../scripts/rg-sim.mjs) used Orca’s pinned desktop E2EE v2 code with fresh keys. It had no connection to Orca Desktop or a model.

The 480 × 352 HUD occupies the upper part of each 480 × 640 capture. The white navigation hint belongs to the system. **SIM** identifies the synthetic page. All names, messages and host responses are fictional. Select any image to inspect it at full resolution.

| Browse | Review | Send and refresh |
| --- | --- | --- |
| [![Long assistant message on the RG](history.png)](history.png) | [![Unsent draft on the RG](review.png)](review.png) | [![Confirm send selected by moving down once](confirm.png)](confirm.png) |
| [Message continued](continued.png) | [Last page of the draft](review-end.png) | [Host acceptance](receipt.png) |

1. Starting from [one sample bot](bots.png), open [two existing chats](chats.png). The second chat is closed. The first has a successor session ID. The fixture rejects requests addressed to the old ID.
2. Read both pages of the assistant response, return to the [earlier user message](user.png), then go forward again. The [voice prompt](voice.png) exercised the recognition controls with a stub.
3. Review both draft pages. Select confirm explicitly. The endpoint checks the active session, runtime fence, operation ID, payload fingerprint and complete text. It rejects any extra write. Refresh to see the [scripted reply](reply.png).
4. Return to the bot list, refresh, [disconnect](disconnected.png) and exit. The harness counted **23 injected Android key events** and eight encrypted RPCs. The two initial `reply-0` events in the trace cover hello and authentication.

Developer mode was initially off, widgets were ready and no dynamic widgets or reverse mappings were present. The harness removed its staged page after checking its digest. Developer mode, widget configuration, dynamic widget count, installed agent list and USB mappings matched the initial checks on exit. No app was installed, published or cleared.

## Speech and permission boundary

AIUI’s `documentation/3-api/ai/speech-recognition.en-US.md` at `43e7832` and Ink’s `docs/api/ai/speech.md` and `crates/ink-script/src/speech/recognition.rs` at `88629717` describe the microphone-owning `SpeechRecognition` API. The app declares `RECORD_AUDIO` and starts a single `zh-CN` run from a key event. It waits for final results and the end event. A run times out after 30 seconds, or eight seconds after Stop. Cleanup removes callbacks, aborts recognition and drops the draft.

On this RG, `SpeechRecognition` was present and `SpeechRecognitionSession.getCapabilities()` returned audio formats. Querying formats does not open a microphone. No live audio, recognition quality, service connectivity or microphone permission prompt was tested. A first simulation exposed Ink’s strict numeric timer handles. A [regression test](../../test/sessions.js) now checks that an unset handle is never cleared.

Optical scanning, real desktop history and sending, live ASR, physical gestures, Wi-Fi, WSS, full installation and long-running sessions remain unverified. The previous [USB pairing result](../README.md) applies to 0.1.0 only. The standalone page lacked camera permission then. A successful `aix install` queues an upload through the paired phone in CLI 0.13.0.

## Offline and source checks

- **56 tests passed.** [Protocol tests](../../test/offline.js) cover key pinning, client and host capabilities, stale targets, timed-out and late messages, socket loss and one optional receipt query. [Interaction tests](../../test/sessions.js) cover history windows, Unicode paging, empty and unavailable sessions, permission refusal, timeout, cancellation, switching chats, re-recording, repeated input, hide and unload.
- **Package verification passed.** The six-entry archive includes the three requested permissions, license notices and a page identical to the standalone build. [The packed test](../../test/packed.js) ran that page’s setup code with synthetic camera, speech and socket APIs. The [endpoint](../../test/desktop.js) independently recomputes the SHA-256 payload fingerprint. AIX generates a new `VERSION` when packing, so the [archive digest](SHA256SUMS) can change between builds.
- **Separate source comparison.** Using [Orca v1.4.313](../../vendor/orca/README.md), a local check validated inputs against `ClientCapabilitiesUpdate`, `BotChatTreeRead`, `HistoryParams` (tail and before), `SendParams` and `SendRecordedParams`. The upstream text body and fingerprint matched Mandarin, emoji, quoted multiline and 2,048-character inputs. The [desktop capability checks](https://github.com/stablyai/orca/blob/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e/src/main/runtime/rpc/methods/structured-sessions/structured-agent-session-policy.ts) require clients to declare structured sessions. The read gate admits Codex and Claude with that declaration. Pi requires additional capabilities. This comparison used a separate source checkout and is independent of `npm run verify`.
- **No implicit writes.** The fixture accepted only capability negotiation, status, bot list, chat tree, history, one send, history and list refresh in that order. No chat creation, read acknowledgement, approval or terminal operation occurred. A [recorded operation](https://github.com/stablyai/orca/blob/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e/src/main/runtime/rpc/methods/structured-sessions/history/structured-agent-session-send-recorded.ts) can include a rejection. The HUD distinguishes that result from acceptance.

## Repeat the isolated RG test

Use an authorized, idle RG on a Mac with `adb`, Python 3 and Pillow. Complete [local verification](../../README.md#build-the-aix-package) first. Use a short checkout path for the private Unix socket. This opt-in test temporarily enables developer mode, reloads widgets, launches a debug page, injects keys and saves screenshots marked SIM. Keep the device idle and connected until cleanup finishes.

1. Inspect `adb devices -l` locally. Connect only one USB device with `product:glasses` and `model:RG_glasses`. Keep its serial private. Check that the launcher is foregrounded, developer mode is off, widgets are ready and no dynamic widgets, recordings or reverse mappings are active.
2. Substitute its numeric `transport_id` for `1` below. The [harness](../../scripts/rg_sim.py) uses a private fixture and requires no Orca listener, live pairing or spoken input. The simplified controls now take 21 key events. The trace above retains the 23 events from the original hardware run.

```sh
npm run test:rg:sim -- --transport 1 --simulate
```

3. Expect `Exactly one isolated write and expected reads` and the restoration message. Inspect `.local/rg-simulation/`. Check `aix device` and `adb reverse --list` locally. If power loss or forced termination interrupted cleanup, remove only the test mapping and restore the original developer mode with `aix device unset-dev` on the sole test device. Verify widgets and installed agents again. Never share raw device logs.
