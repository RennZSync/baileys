<div align="center">

<img src="assets/logo.svg" alt="RennZSync Baileys" width="220">

# @rennzsync/baileys

WhatsApp Multi-Device library for bots. Based on Baileys 7 (rc14), tuned for low RAM and multimedia.

[Bahasa Indonesia](README.id.md)

Copyright (c) 2026 RennZSync. MIT License.

</div>

## Install

```bash
npm i @rennzsync/baileys@latest
```

Requires Node.js 20 or newer. Versions ending in `-rz` are prereleases, so pin the exact version if you need one.

Optional packages, install only what you use:

| Package | Used for |
|---|---|
| `audio-decode` | voice note waveform |
| `sharp` / `jimp` | image resize and thumbnails |
| `fluent-ffmpeg` | video and audio conversion |
| `link-preview-js` | link previews |
| `node-datachannel` | calls (VoIP) |

## Quick start

```js
import makeWASocket, { useMultiFileAuthState } from '@rennzsync/baileys'

const { state, saveCreds } = await useMultiFileAuthState('auth_info')
const sock = makeWASocket({ auth: state, printQRInTerminal: true })

sock.ev.on('creds.update', saveCreds)
sock.ev.on('messages.upsert', async ({ messages }) => {
  const msg = messages[0]
  if (!msg.message || msg.key.fromMe) return
  await sock.sendMessage(msg.key.remoteJid, { text: 'pong' }, { quoted: msg })
})
```

## Features

- Username and LID mapping: `getLIDForUsername`, `getUsernameForLID`, `setUsername`, `removeUsername`, PIN
- Buttons and polls: `interactiveButtons`, `flowReply`, `pollResult`, poll options `hideVoter`, `canAddOption`, quiz
- `getInteractiveResponse()` reads replies from buttons, lists and native flow
- Channel status: `sendNewsletterStatus`, `getNewsletterStatuses`, `revokeNewsletterStatus`
- Calls: `@rennzsync/baileys/voip` (private and call-link calls) and audio helpers in `@rennzsync/baileys/voip-audio`
- Auth state for MongoDB, MySQL, PostgreSQL, Redis and a single file
- Helpers: `findUserId`, `newsletterId`, `newsletterSubscribed`, `sendHD`, `captureEventStream`
- A2UI + audio in one message: `sendA2UIWithAudio(conn, jid, { url, mode: 'footer' })` ([lib/Utils/a2ui.js](lib/Utils/a2ui.js), render unverified)
- Group history for new members: `sock.shareHistoryMessage(groupJid, memberJid, messages)` ([lib/Utils/group-history.js](lib/Utils/group-history.js), experimental)
- `sock.newsletterMarkViewed(jid, serverIds)`, rich `gzipData` decoding ([lib/MessageBuilder/extras.js](lib/MessageBuilder/extras.js))
- Media processing with lazy-loaded ffmpeg, sharp and audio-decode
- Channel metadata + send text/media (`newsletterMetadata`, `sendNewsletterText`), account health (`getAccountStatus`), location request, voice chat, callplay over UDP relay — try-ready exec examples in [docs/WA-EXEC.md](docs/WA-EXEC.md)

## Examples

```js
// Buttons
await sock.sendMessage(jid, {
  text: 'Choose one',
  interactiveButtons: [
    { name: 'quick_reply', buttonParamsJson: { display_text: 'Yes', id: 'yes' } }
  ]
})

// Read a button reply
import { getInteractiveResponse } from '@rennzsync/baileys'
const reply = getInteractiveResponse(msg.message)   // { id, text, ... }

// Username
const lid = await sock.getLIDForUsername('@name')

// Channel status
await sock.sendNewsletterStatus(newsletterJid, { text: 'Hello' })
```

Call audio (you download or scrape the audio yourself):

```js
import { createCallManager } from '@rennzsync/baileys/voip'
import { bufferToPcmAudioSource, playAudioOnCall, waitForCallActive } from '@rennzsync/baileys/voip-audio'

const calls = createCallManager(sock)
const call = await calls.place(jid)
await waitForCallActive(call, 45000)
playAudioOnCall(call, await bufferToPcmAudioSource(buffer, 'audio/mpeg', 'Title'))
```

Needs `ffmpeg`. Group calls ring group members explicitly (offer peserta eksplisit); on accounts where the server still rejects them (427 / missing group-call integer attribute), `placeGroupCall(jid, { linkFallback: true })` falls back to a call link.

## Repository map

- [lib/](lib/README.md) — runtime library ([Socket](lib/Socket/README.md), [Utils](lib/Utils/README.md), [MessageBuilder](lib/MessageBuilder/README.md), [Features](lib/Features/README.md), [Voip](lib/Voip/README.md))
- [WAProto/](WAProto/README.md) — merged WhatsApp protobuf definitions
- [docs/](docs/README.md) — [feature catalog](docs/WA-FEATURES.md) and [root audit](docs/WA-ROOT-AUDIT.md) (confirmed vs experimental)
- [CHANGELOG.md](CHANGELOG.md) · [NOTICE.md](NOTICE.md) · [LICENSE](LICENSE)

## Notes

- WAProto is a merged definition (1109 interfaces, 124 Message fields) guarded against drift from `index.d.ts`; see [WAProto/README.md](WAProto/README.md) before regenerating.
- Defaults are RAM friendly: `syncFullHistory: false` and `enableRecentMessageCache: false`.
- Experimental message types (rich menu, A2UI, image poll) may not render on every client.

## Credits and license

Maintained by [RennZSync](https://github.com/RennZSync). Based on [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys), with parts (proto and derived features) adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) by RexxHayanasi (MIT), form_message from WhiskeySockets/Baileys PR #3433, poll vote/event RSVP senders, poll V6, catalog/carousel/webview shapes and group member modes adapted from zapo by vinikjkkj (MIT, Copyright (c) 2026 vinikjkkj) and zapo-interactive-examples by jobasfernandes (Unlicense), and other MIT-licensed Baileys distributions. See `NOTICE.md` and `LICENSE`.

MIT. The package depends on `libsignal` (GPL-3.0) at runtime, so check what that means before redistributing.

- [Fitur region luar/dalam Indo](docs/WA-REGION.md) — UPI, Pix, Meta Pay, Meta AI, username.
- [Audit gap WA](docs/WA-GAP.md) — fitur WA yang belum / sebagian ada.
- [Fitur WA tambahan](docs/WA-PLUS.md) — sticker pack, broadcast, history sink, hemat RAM.
