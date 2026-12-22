<div align="center">

<img src="assets/logo.svg" alt="RennZSync Baileys" width="220">

# @rennzsync/baileys

Library WhatsApp Multi-Device untuk bot. Berbasis Baileys 7 (rc14), hemat RAM dan fokus multimedia.

[English](README.md)

Copyright (c) 2026 RennZSync. Lisensi MIT.

</div>

## Instal

```bash
npm i @rennzsync/baileys@latest
```

Butuh Node.js 20 ke atas. Versi berakhiran `-rz` adalah prerelease, jadi tulis versi persisnya kalau butuh versi tertentu.

Paket opsional, pasang yang dipakai saja:

| Paket | Untuk |
|---|---|
| `audio-decode` | gelombang suara voice note |
| `sharp` / `jimp` | ubah ukuran gambar dan thumbnail |
| `fluent-ffmpeg` | konversi video dan audio |
| `link-preview-js` | link preview |
| `node-datachannel` | call (VoIP) |

## Mulai cepat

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

## Fitur

- Mapping username dan LID: `getLIDForUsername`, `getUsernameForLID`, `setUsername`, `removeUsername`, PIN
- Tombol dan poll: `interactiveButtons`, `flowReply`, `pollResult`, opsi poll `hideVoter`, `canAddOption`, kuis
- `getInteractiveResponse()` membaca balasan tombol, list, dan native flow
- Status saluran: `sendNewsletterStatus`, `getNewsletterStatuses`, `revokeNewsletterStatus`
- Call: `@rennzsync/baileys/voip` (call pribadi dan call link) dan helper audio di `@rennzsync/baileys/voip-audio`
- Auth state untuk MongoDB, MySQL, PostgreSQL, Redis, dan satu file
- Helper: `findUserId`, `newsletterId`, `newsletterSubscribed`, `sendHD`, `captureEventStream`
- Pemrosesan media dengan ffmpeg, sharp, dan audio-decode yang dimuat saat dibutuhkan
- Metadata + kirim teks/media channel (`newsletterMetadata`, `sendNewsletterText`), status akun (`getAccountStatus`), location request, sound sticker, voice chat, callplay lewat relay UDP — contoh exec siap coba di [docs/WA-EXEC.md](docs/WA-EXEC.md)

## Contoh

```js
// Tombol
await sock.sendMessage(jid, {
  text: 'Pilih satu',
  interactiveButtons: [
    { name: 'quick_reply', buttonParamsJson: { display_text: 'Ya', id: 'ya' } }
  ]
})

// Baca balasan tombol
import { getInteractiveResponse } from '@rennzsync/baileys'
const reply = getInteractiveResponse(msg.message)   // { id, text, ... }

// Username
const lid = await sock.getLIDForUsername('@nama')

// Status saluran
await sock.sendNewsletterStatus(newsletterJid, { text: 'Halo' })
```

Audio untuk call (audionya kamu unduh atau scrape sendiri):

```js
import { createCallManager } from '@rennzsync/baileys/voip'
import { bufferToPcmAudioSource, playAudioOnCall, waitForCallActive } from '@rennzsync/baileys/voip-audio'

const calls = createCallManager(sock)
const call = await calls.place(jid)
await waitForCallActive(call, 45000)
playAudioOnCall(call, await bufferToPcmAudioSource(buffer, 'audio/mpeg', 'Judul'))
```

Butuh `ffmpeg`. Call grup bisa gagal dengan error 427 di sebagian akun; `placeGroupCall(jid, { linkFallback: true })` beralih ke call link.

## Peta repo

- [lib/](lib/README.md) — library runtime ([Socket](lib/Socket/README.md), [Utils](lib/Utils/README.md), [MessageBuilder](lib/MessageBuilder/README.md), [Features](lib/Features/README.md), [Voip](lib/Voip/README.md))
- [WAProto/](WAProto/README.md) — definisi protobuf WhatsApp gabungan
- [docs/](docs/README.md) — [katalog fitur](docs/WA-FEATURES.md) dan [audit akar](docs/WA-ROOT-AUDIT.md) (terkonfirmasi vs eksperimental)
- [CHANGELOG.md](CHANGELOG.md) · [NOTICE.md](NOTICE.md) · [LICENSE](LICENSE)

Fitur baru rz20: A2UI+audio satu pesan mode `footer` ([lib/Utils/a2ui.js](lib/Utils/a2ui.js)), history grup ke member baru `sock.shareHistoryMessage(groupJid, memberJid, messages)` ([lib/Utils/group-history.js](lib/Utils/group-history.js), eksperimental), `sock.newsletterMarkViewed`, decode rich `gzipData`.

## Catatan

- WAProto definisi gabungan (1109 interface, 124 field Message) dijaga guard sinkron vs `index.d.ts`; baca [WAProto/README.md](WAProto/README.md) sebelum regenerate.
- Bawaan hemat RAM: `syncFullHistory: false` dan `enableRecentMessageCache: false`.
- Tipe pesan eksperimental (rich menu, A2UI, image poll) mungkin tidak tampil di semua klien.

## Kredit dan lisensi

Dikelola oleh [RennZSync](https://github.com/RennZSync). Berbasis [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys), dengan sebagian (proto dan fitur turunan) diadaptasi dari [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) oleh RexxHayanasi (MIT), dan distribusi Baileys lain berlisensi MIT. Lihat `NOTICE.md` dan `LICENSE`.

MIT. Paket ini memakai `libsignal` (GPL-3.0) saat dijalankan, jadi periksa dulu implikasinya sebelum didistribusikan ulang.

- [Fitur region luar/dalam Indo](docs/WA-REGION.md) — UPI, Pix, Meta Pay, Meta AI, username.
- [Audit gap WA](docs/WA-GAP.md) — fitur WA yang belum / sebagian ada.
- [Fitur WA tambahan](docs/WA-PLUS.md) — sticker pack, broadcast, history sink, hemat RAM.
