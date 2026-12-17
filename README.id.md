<div align="center">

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

## Catatan

- WAProto dibuat di tempat lain. Jangan jalankan `npm run build:proto`, karena akan menimpanya dengan versi lama.
- Bawaan hemat RAM: `syncFullHistory: false` dan `enableRecentMessageCache: false`.
- Tipe pesan eksperimental (rich menu, A2UI, image poll) mungkin tidak tampil di semua klien.

## Kredit dan lisensi

Dikelola oleh [RennZSync](https://github.com/RennZSync). Berbasis [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys), dengan sebagian diadaptasi dari distribusi Baileys lain berlisensi MIT. Lihat `NOTICE.md`.

MIT. Paket ini memakai `libsignal` (GPL-3.0) saat dijalankan, jadi periksa dulu implikasinya sebelum didistribusikan ulang.
