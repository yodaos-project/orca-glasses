# Orca source provenance

These files come from [stablyai/orca v1.4.313](https://github.com/stablyai/orca/tree/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e) under the [MIT license](LICENSE), copyright 2026 Lovecast Inc. The build includes the license in the page along with the notices for TweetNaCl and @noble/hashes.

| Local files | Pinned upstream source | Use |
| --- | --- | --- |
| mark.js | [resources/logo.svg](https://github.com/stablyai/orca/blob/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e/resources/logo.svg) | Orca mark for the paired service. The group translation is folded into the viewBox. Ink supplies the monochrome tint. |
| mobile-e2ee-v2-contract.ts, mobile-e2ee-v2-framing.ts, paired-e2ee-primitives.ts, paired-e2ee-v2-client-session.ts, paired-e2ee-v2-key-schedule.ts | src/shared/remote-runtime/e2ee/ | Unmodified protocol and type sources |
| base64-byte-codec.ts | mobile/src/transport/encryption/ | Unmodified mobile codec |
| mobile-e2ee-v2-fixtures.ts, node/*.ts | src/shared/remote-runtime/e2ee/ | Unmodified test fixture and desktop primitives |
| mobile-e2ee-v2-desktop-session.ts | src/main/runtime/rpc/mobile/e2ee/ | Test only, adjusted relative imports |
| session-operation.ts | src/shared/agent-session/lifecycle/operations/structured-agent-session-mutation.ts | Extracted canonicalization, payload fingerprint and operation ID functions. SHA-256 comes from @noble/hashes. |
| limits.ts | src/shared/remote-runtime/remote-runtime-memory-limits.ts | Two frame size constants extracted for desktop tests |

The token-only authentication helpers in src/protocol.js adapt paired-e2ee-client-handshake.ts. The client does not import the legacy or device-key handshake. Test assertions follow mobile-e2ee-v2-framing.test.ts and mobile/src/bots/host-bots-operations.ts. The test-only QR encoder is qrcode-generator 1.4.4, MIT, copyright 2009 Kazuhiko Arase. The RG test builder includes its notice.

The text-only request in [sessions.js](../../src/sessions.js) follows the Mobile caller in [mobile-structured-agent-session-send.ts](https://github.com/stablyai/orca/blob/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e/mobile/src/session/native-chat/agent-session/mobile-structured-agent-session-send.ts). Its envelope follows [mobile-structured-agent-session-rpc.ts](https://github.com/stablyai/orca/blob/be7fd3666532d39bb58b0dc59d0b5c0dd1e39e1e/mobile/src/session/native-chat/agent-session/mobile-structured-agent-session-rpc.ts). The authors of the upstream protocol retain their original copyright.
