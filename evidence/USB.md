# Optional USB test with a real Mobile pairing

For history and reply testing, use the [isolated RG simulator](phase2/README.md#repeat-the-isolated-rg-test). The procedure below checks only pairing, discovery and list refresh.

Use this only for an authorized hardware test. For a check that leaves devices and pairing records untouched, use the [offline quick start](../README.md#quick-start).

This procedure temporarily enables AIUI developer mode, reloads widgets, opens a test page, injects system keys and creates a real Orca Mobile pairing. It attempts to revoke that pairing and restore the initial device state on exit. Keep USB connected until cleanup finishes.

## Before you start

- Complete the [package verification](../README.md#build-the-aix-package). Keep the same shell so `aix` stays on `PATH`.
- Use a Mac with `adb`, `lsof` and the matching Orca 1.4.313 CLI. Set `ORCA_CLI_COMMAND` to its absolute path if it is not available as `orca`.
- The harness expects an existing local Orca 1.4.313 listener on `*:6768`. If it is absent, stop. Do not widen network access for this test. Finish any other Mobile pairing first and confirm there are no unused invitations.
- Connect one authorized, idle RG over USB. Confirm the launcher is foregrounded, developer mode is off, widgets are ready, there are no dynamic widgets or reverse mappings, and nobody is wearing or recording the display.
- Inspect `adb devices -l` locally. Check for `product:glasses` and `model:RG_glasses`. Keep the serial number private. Use the numeric `transport_id` in place of `1` below.

## Run one test

```sh
npm run test:rg -- --transport 1 --pair-and-revoke
```

The [harness](../scripts/rg.py) checks the device and uses two temporary `adb reverse` mappings with distinct ports. The [delivery helper](../scripts/rg-offer.mjs) calls the official local `pair --mobile` command. It encrypts the resulting invitation for the test page and delivers it through a private Unix socket.

The [test page](../test/device-entry.js) checks the cryptographic primitives and detector with synthetic data first. It then renders the invitation into an in-memory bitmap and passes it to the native QR detector. The glasses perform the full desktop handshake, authenticate and request the list directly through the other USB mapping. The delivery helper and test page are excluded from the AIX package.

Expect stage names, counts and timings followed by disconnect, revocation and restoration checks. The harness takes no screenshots. A successful run exercises the detector and protocol over USB. It cannot verify the camera, Wi-Fi or physical gestures.

## Check cleanup

Confirm the new record is gone in **Orca Settings → Mobile**. Inspect `aix device` and `adb reverse --list` locally. Compare developer mode, widgets, installed agents and mappings with the initial state. Do not share raw output.

Power loss, forced termination or unplugging the cable can interrupt cleanup. Remove only mappings created by this run. If developer mode was originally off and is still enabled, use `aix device unset-dev` on the sole connected test device, then check it again. Revoke only the newly created Mobile entry after confirming its identity. Never rotate existing invitations or revoke other devices.

For a UI-only check on a separate, already authorized development setup, `aix launch-page dist/orca-glasses.ink` opens the standalone page. It can lack camera access. Stop if permission is denied. A successful `aix install` can queue an upload through the paired phone.

See the [RG test report](README.md) for the original run, including the ADB port allocation issue and the limits of the evidence.
