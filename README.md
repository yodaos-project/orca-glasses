# Orca Glasses

Read an Orca chat on **Rokid Glasses**. Say **“乐奇”**, wait for **Listening** and speak a reply in Mandarin. The glasses send the text when you finish.

An independent, experimental AIUI client for the 480 × 352 monochrome HUD. The interface is in English. Bot names, chat titles and messages stay in their original language.

[Quick start](#quick-start) · [Build](#build-the-aix-package) · [Hardware results](#hardware-results)

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/screens/wake.png">
    <img src="docs/screens/walkthrough.gif" width="480" alt="Animated Ink demo of pairing, bot selection and a hands-free reply">
  </picture>
</p>

*Ink preview with an illustrated camera view, fictional chats and simulated speech. LAN pairing has run on RG. Wake-word delivery and live recognition still need a hardware test. [See the hardware results](#hardware-results).*

## Pair and navigate

1. Connect the glasses and desktop to the same LAN. In **Settings → Mobile** on your trusted desktop, choose **Local only** and select the computer’s reachable LAN address. Orca Glasses cannot use [Orca Relay](https://orca.dev/docs/mobile#pairing), even when the code also includes a direct address.
2. Tap **Scan**, center the entire code and hold still. The preview stays live while you move. A live scan ends after a match, an error or 16 seconds. Double tap to cancel.
3. If the code looks small, move closer or enlarge it on the desktop. Where available, tap **Wide** once in the viewfinder for a high-quality, single-frame scan. The preview closes for this shot. Hold still until it finishes.
4. The five icons track code recognition, the desktop connection, authentication, compatibility checks and bot loading. A check mark means the step succeeded. If a step fails, the HUD shows where it stopped. Tap **Retry** to scan again.

<p>
  <a href="docs/screens/pair.png"><img src="docs/screens/pair.png" width="376" alt="Pairing guide for a local Orca Mobile invitation"></a>
  <a href="docs/screens/scan.png"><img src="docs/screens/scan.png" width="376" alt="Viewfinder with a placeholder icon inside the scan brackets"></a>
</p>

*The viewfinder illustration uses a static icon to keep pairing codes private. On the glasses, the brackets sit over the camera feed.*

<p>
  <a href="docs/screens/connect.png"><img src="docs/screens/connect.png" width="376" alt="Code scanned. Connecting to the desktop at step two"></a>
  <a href="docs/screens/authenticate.png"><img src="docs/screens/authenticate.png" width="376" alt="Desktop key verified. Authenticating at step three"></a>
</p>

Read the controls along the bottom edge. **One ring** means tap, **two rings** mean double tap and **chevrons** indicate swipe. The adjacent icon shows what the gesture does. The corresponding keys are **Enter**, **Backspace** and **Up / Down**.

<p>
  <a href="docs/screens/bots.png"><img src="docs/screens/bots.png" width="376" alt="Bot list with Atlas selected and three items needing attention"></a>
  <a href="docs/screens/history.png"><img src="docs/screens/history.png" width="376" alt="Latest assistant message in the Friday demo chat, page one of two"></a>
</p>

- **Choose a bot.** The **Needs you** badge totals the items that need attention. Each bot has its own count. Tap to see the selected bot’s chats. Move up from the first bot to select **Refresh**. Double tap on the bot list to disconnect.
- **Read a chat.** Start at the newest message. Move up for earlier pages and down for later ones. Tap the three dots and choose **Refresh** to check for a reply. In a read-only chat, tap to refresh directly.
- **Go back.** Double tap to return to the chat list. During a pending read, going back disconnects. Hiding or closing the app ends the session.

The reader uses Ink’s native [Streamdown](https://open.rokid.com/aiui/components/basic-content/streamdown?lang=en-US&version=latest) component for user, assistant and system messages. It lays out each message as a single Markdown document. Pages overlap so you can read a line that falls across the screen edge.

<p>
  <a href="docs/screens/code.png"><img src="docs/screens/code.png" width="376" alt="An assistant message with bold text and a fenced code block"></a>
  <a href="docs/screens/table.png"><img src="docs/screens/table.png" width="376" alt="An equipment checklist rendered as a two-column Markdown table"></a>
</p>

Messages load on open or refresh. The reader skips attachments, image-only messages and tool activity. It flags shortened text and never marks a chat as read. Hosts without structured sessions offer list refresh only.

## Reply by voice

**Hands-free send.** Open a writable chat and check the chat and bot names at the top. When the microphone hint appears, say **“乐奇”**. Wait for **Listening**, then speak one message in Mandarin. The bot receives the final text **without a review step** and may act on it. Double tap while listening to cancel, or say **“取消”** on its own.

<p>
  <a href="docs/screens/wake.png"><img src="docs/screens/wake.png" width="376" alt="Listening in the Friday demo chat with a reminder that the message sends when you finish"></a>
  <a href="docs/screens/reply.png"><img src="docs/screens/reply.png" width="376" alt="The refreshed conversation shows the latest assistant reply"></a>
</p>

Once the desktop accepts or queues a hands-free message, the app refreshes the chat once. You can speak again when the microphone hint returns. If the reply is still pending, use **Refresh**.

**Prefer to review first?** Tap the three dots and choose **Dictate**. This also works when the host does not forward the [voice wakeup event](https://open.rokid.com/aiui/framework/open-agent-format/page/events?lang=en-US&version=latest). Tap to stop or double tap to cancel.

<details>
<summary>Review and send a manual draft</summary>

<p>
  <a href="docs/screens/voice.png"><img src="docs/screens/voice.png" width="376" alt="Mandarin voice input with controls to stop or cancel"></a>
  <a href="docs/screens/review.png"><img src="docs/screens/review.png" width="376" alt="Unsent transcript with chat and bot names visible"></a>
</p>

**Review.** Check the chat on the left and the bot on the right. Read every page of the draft. Drafts show the exact text, including Markdown punctuation. Double tap to discard it, or tap and choose **Dictate again** to start over.

**Send.** Tap on the last page. The menu opens on **Review draft**. Move down to **Send message** and tap to send. A real bot may act on the message. After the receipt appears, tap to refresh.

<p>
  <a href="docs/screens/review-end.png"><img src="docs/screens/review-end.png" width="376" alt="Final page of a manual draft"></a>
  <a href="docs/screens/confirm.png"><img src="docs/screens/confirm.png" width="376" alt="Send message selected below Review draft"></a>
</p>

</details>

An accepted or queued message may still be waiting for a reply. If delivery is uncertain or the host only reports a record, **check the desktop before sending anything else**. The client never resends automatically.

<details>
<summary>More screens · desktop checks, connection errors, chat navigation and delivery</summary>

<p>
  <a href="docs/screens/status.png"><img src="docs/screens/status.png" width="376" alt="Authenticated. Reading desktop status at step four"></a>
  <a href="docs/screens/loading.png"><img src="docs/screens/loading.png" width="376" alt="Desktop ready. Loading bots at step five"></a>
</p>

<p>
  <a href="docs/screens/relay.png"><img src="docs/screens/relay.png" width="376" alt="Relay code rejected with instructions to choose Local only"></a>
  <a href="docs/screens/unreachable.png"><img src="docs/screens/unreachable.png" width="376" alt="Unreachable desktop with a reminder to check Wi-Fi and the LAN address"></a>
</p>

<p>
  <a href="docs/screens/refresh.png"><img src="docs/screens/refresh.png" width="376" alt="Refresh selected above the first bot"></a>
  <a href="docs/screens/wide.png"><img src="docs/screens/wide.png" width="376" alt="Wide scan in progress with a reminder to hold still"></a>
</p>
<p>
  <a href="docs/screens/chats.png"><img src="docs/screens/chats.png" width="376" alt="Existing conversations with Friday demo selected and a closed chat below"></a>
  <a href="docs/screens/empty.png"><img src="docs/screens/empty.png" width="376" alt="A bot with no existing chats"></a>
</p>

<p>
  <a href="docs/screens/user.png"><img src="docs/screens/user.png" width="376" alt="An earlier user message asking about Friday’s agenda"></a>
  <a href="docs/screens/continued.png"><img src="docs/screens/continued.png" width="376" alt="Second page of the original assistant message"></a>
</p>

<p>
  <a href="docs/screens/actions.png"><img src="docs/screens/actions.png" width="376" alt="Dictate selected below Refresh"></a>
</p>

<p>
  <a href="docs/screens/sending.png"><img src="docs/screens/sending.png" width="376" alt="Waiting for the desktop to acknowledge the message"></a>
  <a href="docs/screens/receipt.png"><img src="docs/screens/receipt.png" width="376" alt="Host acceptance with a prompt to refresh the conversation"></a>
</p>

<p>
  <a href="docs/screens/permission.png"><img src="docs/screens/permission.png" width="376" alt="Camera access denied with an option to retry"></a>
  <a href="docs/screens/recovery.png"><img src="docs/screens/recovery.png" width="376" alt="Waiting for the system camera to return with scanning paused"></a>
</p>

<p>
  <a href="docs/screens/retry.png"><img src="docs/screens/retry.png" width="376" alt="Camera detected with a prompt to tap Retry"></a>
  <a href="docs/screens/disconnected.png"><img src="docs/screens/disconnected.png" width="376" alt="Disconnected and ready to pair again"></a>
</p>

</details>

## Quick start

From the repository root, use Node.js 22.13+ and npm. After dependency installation, the tests run offline without glasses, an Orca account or the AIX CLI.

```sh
npm ci --no-audit --no-fund
npm test
```

Expect **101 passed, 0 failed**. The suite covers motion gating, preview cleanup, camera recovery, pairing, encryption, Markdown paging, wake-word handling, cancellation, speech errors, draft cleanup and duplicate prevention.

## Build the AIX package

Use Python 3 and AIX CLI 0.13.0. The full check ran on macOS with Node.js 26.13.1, npm 11.20.0 and Python 3.9.6. If needed, install the CLI locally.

```sh
npm install --prefix .local/tools --no-audit --no-fund @yodaos-pkg/aix-cli@0.13.0
export PATH="$PWD/.local/tools/node_modules/.bin:$PATH"
```

```sh
npm run verify
aix list dist/orca-glasses.aix
```

Look for `0 diagnostic(s)`, `Packed setup passed` and six archive entries. The [packed test](test/packed.js) checks hands-free and reviewed replies in separate encrypted fixtures. Each accepts one synthetic text message and returns a fixed reply. For a build alone, `npm run build` creates `dist/orca-glasses.aix` and `dist/orca-glasses.ink`.

To regenerate the gallery, put the desktop `ink-open` binary on your `PATH` or set `INK_OPEN` to its path. Run `npm run screenshots` for stills or `npm run motion` for the [animated walkthrough](docs/screens/walkthrough.gif) and `dist/orca-glasses.mp4`. Motion capture also requires FFmpeg with libx264. Both use [fictional events](scripts/screenshots.mjs) and Ink’s headless renderer. The [replay](scripts/motion.mjs) slows the animation clock for capture and restores playback speed during encoding.

> **Upload warning.** A successful `aix install` with CLI 0.13.0 queues the app for upload through the paired phone. The commands above stay local. A local-only installation path for the full package remains unverified.

## Privacy and revocation

The app targets an interactive AIUI host running Ink `>=0.22.0-rc.20261215205547`. Its [manifest](app/app.json) requests three permissions.

| Permission | Purpose |
| --- | --- |
| `CAMERA` | Show a live viewfinder and sample frames for QR detection. An explicit **Wide** tap stops that track and requests one image in memory. No image is saved or uploaded. |
| `INTERNET` | Connect directly to the desktop. The host’s speech service may also use the network. |
| `RECORD_AUDIO` | Start one recognition session on a spoken “乐奇” wakeup in a writable chat or when you choose manual dictation. The system detects the wake word. The recognition provider may process audio remotely. |

During scanning, the [motion check](src/scanner.js) uses the glasses’ gyroscope to pause decoding as you turn. It keeps no motion history and stops when scanning ends. Missing or stale readings fall back to timed scanning.

Keep invitations, conversations and raw logs out of issue reports. The app keeps credentials, drafts and history in memory. It cancels recognition when hidden. JavaScript cannot guarantee immediate erasure of every copy. Sent text can remain on the desktop and with the bot’s provider.

**Disconnecting leaves the desktop pairing in place.** In **Settings → Mobile**, match the device name and pairing time, then revoke just that record.

## How it works

The HUD adapts [Orca Mobile’s type and spacing](https://github.com/stablyai/orca/tree/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e/mobile/src/ui/theme) to a single green channel. Initials stand in for bot avatars. [Short transitions](https://github.com/stablyai/orca/blob/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e/mobile/src/ui/motion/motion-tokens.ts) move the selection while message text stays still.

- [The page](src/page.js) handles the foreground session and [Ink layout](app/pages/home.ink). [The reader](src/reader.js) binds each [speech session](src/speech.js) to one bot, chat and history checkpoint. Touch wakeups never start a hands-free send.
- The native video preview runs separately from detection. When available, a 20 Hz gyroscope checks for 200 ms of steady aim. Automatic scans start at least 650 ms apart, with one decode at a time. The canvas fallback can draw new frames during a slow decode. **Wide** uses the separate AIUI camera context because [Ink 0.22’s Android video track](https://github.com/jsar-project/ink/blob/3a8471a88bf3247e26af78e5c40fa5c30269aa90/android/ink/src/main/java/com/rokid/jsui/ink/impl/DefaultMediaCapability.kt#L452-L495) forwards only the quality setting for track photos.
- [The protocol adapter](src/protocol.js) pins the desktop key from the Mobile invitation. It requires secure randomness and E2EE v2 over WebSocket. [The client](src/client.js) negotiates capabilities, reads status and lists bots. Browsing uses `bots.chatTree` and `agentSession.history`.
- [Each text reply](src/sessions.js) uses `agentSession.send` with one operation ID, payload fingerprint and runtime fence. After an ambiguous response, a supporting host can receive one `agentSession.sendRecorded` query for that ID. The app never creates a chat, approves requests or drives a terminal.

## Hardware results

| Test | What ran on RG |
| --- | --- |
| **Local only over LAN** | The wearer scanned the QR code in Orca Desktop and confirmed that pairing worked on the updated RG app. The desktop recorded a new authenticated Mobile connection. This test used no USB forwarding. |
| [Pairing and discovery](evidence/README.md) | The original build read an in-memory QR image, authenticated over USB via `adb reverse` and matched all eight bots on Orca Desktop 1.4.313. |
| [History and replies](evidence/phase2/README.md) | An earlier layout ran with simulated speech and an isolated host. It accepted one confirmed write, displayed a scripted reply and disconnected. |
| Installed release (`dcb2a90`) | The wearer scanned a real Orca Mobile code from a Mac display. The desktop confirmed authentication over USB. The temporary pairing was revoked after disconnect. |
| Viewfinder and pairing progress | After the AIX update, RG again scanned a real code and authenticated over USB. The connection later closed. The desktop confirmed use of the new pairing, which was then revoked. No live screen was recorded. |
| Motion and QR density | An isolated RG page received gyroscope events. In a 1280 × 720 memory-only image, a 105-module test symbol failed at 130 pixels wide (737 ms) and decoded at 240 pixels (110 ms). These single observations measure decoder time only. Optical performance depends on distance, focus and lighting. |
| Camera availability | During RG testing, all ten observed camera provider exits followed an ADB camera service diagnostic query by less than 300 ms. The camera disappeared for about ten seconds each time. Two retries during the first outage failed before a video track could open. Avoid querying the camera service while testing. |
| Updated viewfinder | After the video event fix, RG requested one frame per second for four consecutive seconds, then stopped the video track and requested a **Wide** shot. These counts measure frame requests across the Ink bridge. They do not measure the display frame rate. |

<details>
<summary>Earlier RG captures · simulated history and confirmation</summary>

<p>
  <a href="evidence/phase2/history.png"><img src="evidence/phase2/history.png" width="300" alt="Previous layout on RG with a simulated assistant message"></a>
  <a href="evidence/phase2/confirm.png"><img src="evidence/phase2/confirm.png" width="300" alt="Previous confirmation menu on RG with a synthetic destination"></a>
</p>

The SIM mark identifies the isolated test. The white hint below the HUD belongs to the system.

</details>

The standalone debug page lacked camera permission. The installed AIX could use the camera. The [packed test](test/packed.js) checked preview cleanup and all five steps offline. Desktop Ink rendered Markdown across pages and ran a synthetic wakeup, cancellation, text send and refresh. RG Markdown layout, wake-word delivery, live dictation, real desktop chat reads and writes, preview frame rate, the cause of the earlier USB disconnect, WSS and the full gesture set remain unverified.

The [isolated RG test](evidence/phase2/README.md#repeat-the-isolated-rg-test) uses fictional data. The separate [pairing procedure](evidence/USB.md) creates and revokes a real Mobile pairing. Both require an authorized idle device.

## Troubleshooting

- **Blank screen after an update** — If Ink reports `AgentConflict: package generation is still in use`, close the previous app view and its workers before reopening. A successful installation can still leave an older version active. See [Ink’s package lifecycle notes](https://github.com/jsar-project/ink/blob/3a8471a88bf3247e26af78e5c40fa5c30269aa90/crates/ink-process/README.md).
- **Camera or microphone denied** — Use a host with normal permission prompts. A standalone debug page can lack manifest permissions.
- **Waiting for camera** — The app has stopped capture and checks the system device list for up to 12.5 seconds. Tap **Retry** when **Camera detected** appears. If the camera stays unavailable, close the view and wait for the system camera to recover. The app never reopens it automatically.
- **Relay isn’t supported** — Generate a fresh **Local only** code in **Settings → Mobile**. Keep public access disabled.
- **Can’t reach desktop** — Check that the glasses have a Wi-Fi address and can reach the selected desktop interface. Guest networks may isolate clients. The USB test uses a separate temporary port mapping and its own code.
- **No preview** — If the host cannot play live video, the app draws sampled camera frames instead. If neither preview works, detection can still run until the scan times out.
- **No chats** — Check `bots.mobile.v1` and negotiated `agent-session.structured.v1`. Create an ordinary chat on the desktop if needed.
- **No voice option** — Refresh the latest history. Only open, unshared home or side chats with a current runtime fence allow replies. For recognition errors, try a shorter utterance. Drafts over 2,048 UTF-16 code units are rejected in full.

## License

[MIT](LICENSE) © 2026 Orca Glasses contributors. See [source provenance and third-party notices](vendor/orca/README.md) and the [upstream MIT license](vendor/orca/LICENSE).
