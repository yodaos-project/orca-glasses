# Orca Glasses

Read an existing Orca bot conversation, dictate a reply in Mandarin and review every page before sending. Orca Glasses is an independent AIUI client for **Rokid Glasses (RG)** with a 480 × 352 monochrome green display and Chinese controls.

**Experimental · 0.2.0** — RG hardware tests covered real USB pairing and bot discovery in the first release. The new conversation and reply flow ran on the glasses with synthetic speech and an isolated test server. Live dictation, camera scanning and full-package installation remain unverified.

![Green HUD illustration with bot 5 of 8 selected, three pending items and one paused bot](docs/hud.svg)

*Illustration with sample data and English labels. See the actual RG screens for [history](evidence/phase2/history.png), [draft review](evidence/phase2/review.png) and [confirmation](evidence/phase2/confirm.png). The SIM label identifies fictional content.*

[Quick start](#quick-start) · [Build](#build-the-aix-package) · [Controls](#pair-and-navigate) · [Privacy](#privacy-and-revocation) · [Test results](#hardware-results)

## Quick start

From the repository root, use Node.js 22.13+ and npm. No glasses, Orca account or AIX tools are needed.

```sh
npm ci --no-audit --no-fund
npm test
```

Installation needs network access unless dependencies are cached. The tests run offline. Expect **56 passed, 0 failed**. They cover encryption, capability checks, history navigation, speech failures, draft disposal and duplicate prevention. All test conversations are fictional.

## Build the AIX package

Put Python 3 and the AIX CLI on your `PATH`. The full check ran on macOS with Node.js 26.13.1, npm 11.20.0, Python 3.9.6 and AIX CLI 0.13.0.

If needed, install the CLI locally and add it to the current shell.

```sh
npm install --prefix .local/tools --no-audit --no-fund @yodaos-pkg/aix-cli@0.13.0
export PATH="$PWD/.local/tools/node_modules/.bin:$PATH"
```

After the quick start, verify the full build.

```sh
npm run verify
aix list dist/orca-glasses.aix
```

Look for `0 diagnostic(s)`, `Packed setup passed` and six archive entries. Verification checks the packaged page byte for byte, then exercises it in Node.js against an encrypted test endpoint. The endpoint accepts one synthetic message and returns a fixed reply. [See sample output](evidence/phase2/offline.txt).

For a build alone, use `npm run build`. It bundles imports from outside `app/`, runs `aix check` and writes `dist/orca-glasses.aix` and the standalone debug page `dist/orca-glasses.ink`.

> **Upload warning.** A successful `aix install` with CLI 0.13.0 queues the app for upload through the paired phone. The commands above stop at local verification. A local-only installation path for the full package remains unverified.

## Pair and navigate

Use a trusted desktop and an AIUI host that can load the package and grant permissions. The build targets Ink `>=0.22.0-rc.20261215205547` with camera capture, QR detection, WebSocket, BigInt, secure randomness and `SpeechRecognition`.

**Controls** — Use **Up / Down** to move, **Enter** to select and **Backspace** to go back. The intended gestures are swipe, tap and double tap. Hardware tests used injected Android keys.

1. Open **Orca Settings → Mobile** on the desktop. Choose a local direct connection reachable from the glasses.
2. With the page in the foreground, press **Enter** and hold one QR code steady in view. Scanning stops on a match, after ten frames or after 16 seconds.
3. Select a bot. Its menu offers **查看已有对话** (existing chats), **刷新 Bot 列表** (refresh) and **断开连接** (disconnect). On a host without structured sessions, Enter just refreshes the list. **Needs You** shows counts when available.
4. Select an existing conversation. The reader opens at the newest message. Move up for earlier text and down for later text. The role, message position within the current batch and page number appear above the text. Press **Enter** and choose **刷新到最新** to fetch the latest reply.

Backspace returns to the previous screen, disconnects from the bot list or exits from the start screen. During a pending read it disconnects. Hiding or closing the page ends the session. Scan again to reconnect.

### Dictate a reply

1. In the latest batch of an eligible chat, press **Enter**, move down to **语音回复 · 中文** and press **Enter**. Only this action or an explicit re-record starts recognition. Speak Mandarin. Press **Enter** to finish or **Backspace** to cancel.
2. Check the bot and chat at the top. Page through the **entire draft**. Nothing has been sent. Backspace discards the draft. Press Enter for options including **重新录音** (re-record) and **丢弃草稿** (discard).
3. On the last page, press **Enter** to open the menu. Its default returns to review. Move down to **确认发送** (confirm send) and press **Enter** to send the reviewed text to that chat. A real bot may act on your message.
4. Wait for the result, then press **Enter** to refresh. A host acceptance or queue entry does not guarantee a reply. If the result is unknown or only recorded, check the desktop before doing anything else. **Do not resend an uncertain message.**

The reader shows user, assistant and system messages. Images appear as placeholders. It skips tools, reasoning and nested agents. Host-shortened text is marked. Replies require an open, unshared home or side chat and a current runtime fence from the host. Older history batches are read-only.

## Privacy and revocation

Treat each invitation like a password. Keep QR codes, private conversations, recordings and raw logs out of chats and issue reports. The [manifest](app/app.json) requests three permissions.

| Permission | Use |
| --- | --- |
| `CAMERA` | Read QR frames in memory. Release each frame and stop the camera before connecting. |
| `INTERNET` | Connect directly to the desktop. The host’s recognition service may also use the network. |
| `RECORD_AUDIO` | Let Ink capture speech during user-initiated dictation. The recognition provider may process audio remotely. Check its privacy terms before speaking. |

The client sends only confirmed text to Orca. It does not save audio, credentials, drafts or history to local storage. Hiding the page cancels recognition and clears session references. JavaScript cannot guarantee immediate erasure of every copy. A message already sent can remain on the desktop and with the bot’s provider.

**Disconnecting leaves the desktop pairing in place.** In **Settings → Mobile**, match the device name and pairing time, then revoke just that record.

## How it works

- [The page](src/page.js) owns the camera, foreground lifecycle and [Ink layout](app/pages/home.ink). [The reader](src/reader.js) binds the selected bot and chat to one connection. [Speech input](src/speech.js) accepts only final results from the current recognition run.
- [The protocol adapter](src/protocol.js) pins the desktop key from a direct Mobile v2 invitation and authenticates over an end-to-end encrypted WebSocket. It rejects downgrades and requires secure randomness.
- [The client](src/client.js) negotiates capabilities and reads `status.get` and `bots.list`. Chat browsing uses `bots.chatTree` and `agentSession.history`. It never creates chats, marks them read, approves requests or drives terminals.
- [Each confirmed send](src/sessions.js) consumes one history checkpoint. `agentSession.send` carries a unique operation ID, payload fingerprint and runtime fence. If delivery is ambiguous, a supporting host may receive one `agentSession.sendRecorded` query for the same ID. The client never retries a write automatically.

## Hardware results

| Check | RG result |
| --- | --- |
| [Pairing and list, 0.1.0](evidence/README.md) | Native QR detection from an in-memory bitmap, E2EE v2 over USB via `adb reverse`, real Orca Desktop 1.4.313, eight bots before and after refresh, **Needs You 0**. |
| [History and reply, 0.2.0](evidence/phase2/README.md) | 23 injected keys, two sample chats, paged history and draft, one confirmed write to an isolated endpoint, [fixed reply](evidence/phase2/reply.png), list refresh and disconnect. |
| Media | The standalone page showed [camera permission denied](evidence/final-scan.png). RG exposed the speech API and advertised audio formats. No microphone was opened during testing. |
| Unverified | Optical scanning, live ASR and permission prompts, real desktop chat reads and writes, Wi-Fi, WSS, physical gestures and full-package installation. |

The [isolated USB procedure](evidence/phase2/README.md#repeat-the-isolated-rg-test) uses synthetic data. The separate [pairing procedure](evidence/USB.md) creates and revokes a real Mobile pairing. Both require an authorized idle device.

## Troubleshooting

- **Camera or microphone denied** — Use a host with normal permission prompts. A standalone debug page can lack manifest permissions.
- **QR or host verification failed** — Confirm the desktop source and use one fresh local Mobile invitation. Relay, runtime and mixed-mode invitations are unsupported. Never bypass the key check.
- **No list or chat** — Check the direct route, `bots.mobile.v1` and negotiated `agent-session.structured.v1`. Open an existing ordinary chat on the desktop. Keep public network access disabled.
- **No voice option** — Refresh the latest history. Closed, shared, automation and connector chats are read-only. For recognition errors, check the host service and try a shorter utterance. Drafts over 2,048 UTF-16 code units are rejected in full.

## License

[MIT](LICENSE) © 2026 Orca Glasses contributors. See [Orca source provenance and third-party notices](vendor/orca/README.md) and the [upstream MIT license](vendor/orca/LICENSE).
