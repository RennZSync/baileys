# Contoh exec rz20

Contoh siap coba di bot yang exec-nya memakai awalan `=>` dan menyediakan
`conn` (socket) + `m` (pesan). Update library dari GitHub lalu restart bot
dulu supaya export terbaru terbaca.

## Socket Android (experimental)

Browser Android dikenali dari folder sendiri lib/Browser, tuple Android maupun tuple lama sama-sama dinormalisasi.
Sesi lama wajib re-pair fresh pakai QR, jangan ganti browser di sesi
yang sudah pairing. Akun Business dan pairing code jalur Android
bisa ditolak server.

```js
const { Browsers, isAndroidBrowser } = await import('baileys')
Browsers.android()
isAndroidBrowser(Browsers.android())
```

Di config socket: `browser: Browsers.android()`.

## Poll vote, RSVP event, katalog, carousel, mode grup (batch zapo)

Poll vote: bot bikin poll dulu, terus vote poll-nya sendiri. Nama opsi
persis seperti di poll, di-hash SHA256 di library. `messageSecret` diambil
dari pesan poll yang kekirim, `authorJid` penulis poll-nya. Buat poll
orang lain, secret-nya harus dari `messageContextInfo.messageSecret`
pesan poll aslinya (mis. dari store), bukan dikarang.

```js
=> (async () => {
 const poll = await conn.sendMessage(m.chat, {
  poll: { name: 'Makan apa?', values: ['Nasi', 'Mie'], selectableCount: 1 }
 })
 return await conn.sendPollVote(m.chat, {
  poll: {
   id: poll.key.id,
   fromMe: true,
   authorJid: conn.user.id,
   messageSecret: poll.message.messageContextInfo.messageSecret
  },
  selectedOptionNames: ['Nasi']
 })
})()
```

Poll yang boleh nambah opsi / voter disembunyikan otomatis jadi
`pollCreationMessageV6`:

```js
=> conn.sendMessage(m.chat, {
 poll: {
  name: 'Usul menu?',
  values: ['Nasi', 'Mie'],
  selectableCount: 1,
  allowAddOption: true,
  hideParticipantName: true
 }
})
```

RSVP event (`going` / `not_going` / `maybe`, `extraGuestCount` opsional).
Sama kayak poll vote: secret + author dari event aslinya.

```js
=> (async () => {
 const ev = await conn.sendMessage(m.chat, {
  event: {
   name: 'Mabar',
   startDate: new Date(Date.now() + 3600000),
   extraGuestsAllowed: true
  }
 })
 return await conn.sendEventResponse(m.chat, {
  event: {
   id: ev.key.id,
   fromMe: true,
   authorJid: conn.user.id,
   messageSecret: ev.message.messageContextInfo.messageSecret
  },
  response: 'going',
  extraGuestCount: 1
 })
})()
```

Katalog bisnis (nomor bisnis digit saja, bukan LID; ganti nomornya):

```js
=> conn.sendCatalogMessage(m.chat, {
 businessPhoneNumber: '6281234567890',
 body: 'Lihat katalog kami',
 footer: 'RennZSync'
})
```

Carousel: tiap kartu wajib header gambar/video. Kartu katalog pasangkan
`cta_url` + `cta_catalog`, jangan `cta_catalog` sendirian (HP bisa
drop kartunya):

```js
=> conn.sendMessage(m.chat, {
 interactive: {
  body: 'Produk pilihan',
  carousel: {
   cards: [
    {
     header: { title: 'Produk 1', image: { url: 'https://placehold.co/600x400/png' } },
     body: 'Deskripsi produk 1',
     buttons: [
      { type: 'cta_url', text: 'Detail', url: 'https://renzsync.my.id' },
      { type: 'cta_catalog', businessPhoneNumber: '6281234567890' }
     ]
    },
    {
     header: { title: 'Produk 2', image: { url: 'https://placehold.co/600x400/png' } },
     body: 'Deskripsi produk 2',
     buttons: [
      { type: 'cta_url', text: 'Detail', url: 'https://renzsync.my.id' },
      { type: 'cta_catalog', businessPhoneNumber: '6281234567890', catalogProductId: 'ID_PRODUK' }
     ]
    }
   ]
  }
 }
})
```

Tombol link yang buka di webview dalam WhatsApp (HP; Web tetap tab baru):

```js
=> conn.sendMessage(m.chat, {
 interactive: {
  body: 'Buka di dalam WhatsApp',
  nativeFlow: {
   buttons: [
    { type: 'cta_url', text: 'Buka', url: 'https://renzsync.my.id', webviewInteraction: true }
   ]
  }
 }
})
```

Mode grup: siapa yang boleh kirim link invite / share history ke member
baru (bot harus admin):

```js
=> conn.setMemberLinkMode(m.chat, 'all_member_link')
```

```js
=> conn.setMemberShareGroupHistoryMode(m.chat, 'all_member_share')
```

## Channel / newsletter

Metadata channel dari kode invite (queryId + decoder argo disamakan baileys
ori, terbukti jalan di WA asli 2026-12-22):

```js
=> conn.newsletterMetadata('invite', '0029VbDQpf48KMqrmeOk7f3P')
```

Kirim teks ke channel (plaintext node, bukan `sendMessage` biasa):

```js
=> (async () => { return await conn.sendNewsletterText('120363432414660296@newsletter', 'tes channel sayang') })()
```

## Status akun

Cek akun sehat / keban / kecap (decoder argo, terbukti `healthy` di WA asli):

```js
=> conn.getAccountStatus()
```

## Location request

Minta lokasi ke lawan chat (terbukti bisa di WA asli):

```js
=> (async () => { const { sendLocationRequest } = await import('baileys'); return await sendLocationRequest(conn, m.chat) })()
```

## Share history grup

Argumen ketiga adalah **array pesan**, bukan jumlah. Cara paling gampang
pakai plugin di grup (maks 100 pesan):

```text
.sharehistory @orangnya 50
```

## Voice chat (swipe)

Bot mulai voice chat di grup (target jangan bot sendiri), kamu join dari
banner voice chat-nya. Status: fix `auth_token_id` relay token-only sudah
masuk, tes WA asli setelah update+restart masih menunggu hasil.

```js
=> (async () => { const { createCallManager } = await import('baileys/voip'); const calls = conn._callManager ||= createCallManager(conn); return await calls.startVoiceChat([m.sender], { group: m.chat }) })()
```

Auto-join voice chat yang dimulai orang lain: jalanin exec ini sekali,
mulai voice chat swipe di grup ada bot, lalu ping/ring bot dari dalam
voice chat (wave awal tidak bisa di-accept, harus invite `joinable`):

```js
=> (async () => { const { createCallManager } = await import('baileys/voip'); const calls = conn._callManager ||= createCallManager(conn); if (!global.vcJoinOn) { global.vcJoinOn = 1; calls.on('voiceChatStarted', i => console.log('[vc] wave', i.groupJid)); calls.on('incoming', async i => { console.log('[vc] incoming', i.isVoiceChat, i.joinable); if (i.isVoiceChat && i.joinable) { const c = await i.accept(); console.log('[vc] joined', c.id) } }) } return 'vc auto-join ON sayang' })()
```

Voice chat grup sudah jalan duluan (kamu yang mulai): bot join yang itu,
tidak bikin banner kedua. Invite `joinable` yang sudah pending langsung
di-accept, wave yang baru datang ditunggu invite-nya sebentar, sisanya
fallback offer lightweight ke peserta. `startVoiceChat` sekarang juga
otomatis join yang sudah aktif dulu sebelum bikin offer baru:

```js
=> (async () => { const { createCallManager } = await import('baileys/voip'); const calls = conn._callManager ||= createCallManager(conn); return calls.getVoiceChat(m.chat) })()
```

```js
=> (async () => { const { createCallManager } = await import('baileys/voip'); const calls = conn._callManager ||= createCallManager(conn); const c = await calls.joinVoiceChat(m.chat, { waitMs: 5000 }); return c ? 'joined ' + c.id : 'belum ada invite joinable sayang, ping bot dari dalam voice chat' })()
```

Antrean lagu radiocall: `playAudioOnCall(call, source, onError, onEnd)`
sekarang manggil `onEnd` sekali pas lagu selesai sendiri (stop manual
tidak manggil), dan silence keepalive jalan lagi di antara lagu supaya
voice chat tidak putus pas lagu berikutnya disiapkan. Plugin radiocall:
request pas lagu jalan masuk antrean, `radiocall queue` lihat list,
`radiocall skip` lompat, lagu berikutnya keprefetch selagi lagu sekarang
jalan.

Kalau gagal, kirim log diagnostiknya:

```js
=> globalThis.__baileysVoipVoiceChatLog
```

## Callplay (audio di call)

Relay token-only tanpa `auth_token` sekarang dial lewat UDP hybrid
(datachannel ICE bind ditolak STUN 431), callplay 1:1 terbukti tersambung
dan memutar audio di WA asli. Pacing anti-loading di tengah call sudah
masuk; cek statistiknya pas lagu jalan:

```js
=> globalThis.__baileysVoipAudioStats
```

```js
=> globalThis.__baileysVoipUdpStats
```

Audio lagu disesuaikan per sumber: codec call WA tetap PCM mono 16 kHz di
dalam engine, jadi opus/aac/mp3 sumber tidak bisa diteruskan mentah.
`bufferToPcmAudioSource` sekarang probe codec/sample rate/channel/bitrate
dan level RMS lagu, downmix stereo, kompresor, gain adaptif ke target RMS
-15 dB (lagu pelan diangkat, lagu keras diturunkan), limiter, lalu resample
soxr ke 16 kHz (fallback swr, lalu chain lama). Voice note mono bitrate
kecil pakai chain ringan speech. Cek penanda fix kepasang setelah
`.updatebaileys` + restart:

```js
=> (async () => { const m = await import('baileys/voip-audio'); return [typeof m.probeCallAudio, m.buildCallAudioFilter({ channels: 2, bitrateKbps: 160 }, 2.3)] })()
```

## CTA copy per device (copyButtonFormat)

`cta_copy` tidak lagi dialihkan ke AiRich `COPY_LINK`; `interactive.aiFlow`
sekarang alias `interactive.nativeFlow`. Format bawaan `auto` menyesuaikan
payload per device di chat 1:1: HP (device 0) menerima offer card
`limited_time_offer`, linked device tetap interactive cta_copy, header media
dibungkus `documentWithCaptionMessage` untuk HP. Pilihan
`copyButtonFormat: 'offer' | 'wrapped' | 'interactive'` memaksa satu format,
dan `limitedTimeOffer: { text, url, copyCode, expirationTime }` digabung ke
`messageParamsJson`. Render iOS belum terkonfirmasi, WA asli belum
terverifikasi:

```js
=> conn.sendMessage(m.chat, { interactive: { body: 'Gunakan kode berikut', footer: 'RennZSync', nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Salin kode', code: 'SAVE10' }] } } })
```

```js
=> conn.sendMessage(m.chat, { interactive: { body: 'Gunakan kode berikut', footer: 'RennZSync', aiFlow: { copyButtonFormat: 'offer', buttons: [{ name: 'cta_copy', display_text: 'Salin kode', copy_code: 'SAVE10' }] } } })
```

## MessageBuilder latex

`MessageBuilder` sekarang class (extends AIRich), jadi bisa langsung
`new MessageBuilder(conn)`. Latex di `addText` memakai sintaks `$$...$$`
(gambar latex dibuatkan otomatis) atau `addLatex(expr, { image })` bila
punya URL gambar sendiri. Key inline entity format asli `IE_0`, `IE_1`, dst.
Render WA asli belum terverifikasi:

```js
=> (async () => { const { MessageBuilder } = await import('baileys'); const rich = new MessageBuilder(conn); rich.addText('Rumus: $$E = mc^2$$'); return await rich.send(m.chat) })()
```

## Tombol klasik sendMessage

Kunci klasik bot lama sekarang langsung jalan di `sendMessage`
(buttons/sections/templateButtons), tidak lagi jadi teks polos:

```js
=> conn.sendMessage(m.chat, { text: 'Pilih menu sayang', footer: 'RennZSync', buttons: [{ buttonId: 'menu', buttonText: { displayText: 'Menu' }, type: 1 }] })
```

```js
=> conn.sendMessage(m.chat, { title: 'Menu', text: 'Pilih satu', buttonText: 'Buka', sections: [{ title: 'Utama', rows: [{ title: 'Ping', rowId: 'ping' }] }] })
```

## Grup besar truncated

`groupFetchAllParticipating` sekarang mengquery ulang grup besar yang
balik `truncated` tanpa participant, batch maks 50rb peserta:

```js
=> (async () => Object.keys(await conn.groupFetchAllParticipating()).length)()
```

## Proto 1060734867 / 1060740457

WA Web fallback naik ke 1060740457. Association baru
`STREAMED_HEVC_VIDEO_DUAL_UPLOAD=25` dan `AVIF_IMAGE_DUAL_UPLOAD=26`
tersedia lewat helper mandiri `WA_ASSOCIATION_TYPES` (enum WAProto
runtime ikut dipatch). `forwardedInteractiveA2UiMessage` (field 144)
di-unwrap `normalizeMessageContent` seperti FutureProof lain.
Field `BusinessMessageForwardInfo.originalMessageId=2` dan TEE
`senderPrimaryIk` (TEEMessage=23, TEEServerInitiatedSendRequest=6)
tersedia sebagai helper wire bounded di wa-gap; WAProto generated
belum di-regen. Tipe TEE/attestation + WasaPairingOffer hanya
registry. Semua belum terverifikasi WA asli:

```js
=> (async () => {
 const b = await import('baileys')
 return {
  avif: b.WA_ASSOCIATION_TYPES.AVIF_IMAGE_DUAL_UPLOAD,
  name: b.getWaAssociationTypeName(26),
  audit: b.WA_PROTO_AUDIT.bundleRevision
 }
})()
```

```js
=> conn.newsletterAdminInfo('120363432414660296@newsletter')
```

## Tema grup + bubble for everyone

Bubble chat berubah lewat `colorSchemeId` (preset native), bukan
solidColor/customImage yang hanya wallpaper. `setThemeGroup` mengirim
protocolMessage CHAT_THEME_SETTING ke grup; belum terverifikasi WA asli:

```js
=> conn.setThemeGroup(m.chat, { theme: 'royal-blue' })
```

```js
=> conn.setThemeGroup(m.chat, { theme: 'pink-tonal', color: '#ff69b4' })
```

```js
=> conn.setThemeGroup(m.chat, { reset: true })
```

Nama warna ramah tanpa angka code juga bisa. Proto tidak punya field
warna bubble/tulisan bebas atau mode gelap-terang: `bubble` nama/hex
dipetakan ke preset native terdekat, `mode: 'gelap'` memakai varian
`@Tonal` + background dark lebih gelap, `mode: 'terang'` varian
`@Minimal` + background light lebih terang, `text: 'putih'/'hitam'`
memilih varian kontrasnya. Tema live = animated wallpaper native
(`aurora`, `gradient`, `iridescent`, `lava-lamp`):

```js
=> conn.setThemeGroup(m.chat, { bubble: 'biru', mode: 'gelap' })
```

```js
=> conn.setThemeGroup(m.chat, { bubble: 'biru-langit', mode: 'terang' })
```

```js
=> conn.setThemeGroup(m.chat, { bubble: 'biru', live: 'aurora' })
```

## Username key, scheduled status lokal, Zaps, view once text

Username key 6 karakter menolak huruf I, O, U (case-insensitive),
sama seperti `isUsernamePin`. Scheduled status di bawah ini scheduler
lokal bot (timer + `sendStatus`), bukan fitur server: bot harus online
saat jadwal tiba, jendela 20 menit sampai 27 hari, maksimal 50 job.
Render Zaps dan view once text belum terverifikasi di WA asli.

```js
=> (async () => {
 const b = await import('baileys')
 return {
  valid: b.validateUsernameKey('AB12CD'),
  tolakI: b.validateUsernameKey('AB12CI'),
  tolakO: b.validateUsernameKey('ab12co'),
  tolakU: b.validateUsernameKey('AB12CU')
 }
})()
```

```js
=> conn.scheduleStatus(
 { text: 'Halo dari RennZSync & Lynna Ai' },
 { scheduleAt: Date.now() + 20 * 60 * 1000 }
)
```

```js
=> conn.listScheduledStatuses()
```

Tes Zaps (instant image), satu exec:

```js
=> (async () => {
 const b = await import('baileys')
 const media = await b.prepareWAMessageMedia(
  { image: { url: 'https://picsum.photos/720/1280' } },
  { upload: conn.waUploadToServer, logger: console }
 )
 return conn.sendMessage(m.chat, b.makeZapContent({
  imageMessage: media.imageMessage,
  caption: 'Tes Zaps RennZSync'
 }))
})()
```

Tes view once text, satu exec:

```js
=> (async () => {
 const b = await import('baileys')
 return conn.sendMessage(m.chat, b.makeViewOnceTextContent({
  text: 'Tes view once text RennZSync'
 }))
})()
```

## Newsletter pin/unpin + followers (Derived, belum terverifikasi WA asli)

Pin/unpin butuh hak admin/owner channel dan serverId pesan channel
(dari `newsletterFetchMessages`). Bentuk respons sukses pin/unpin belum
diketahui, dikembalikan apa adanya. Followers diparse dari
`followers.edges`, `{ raw: true }` untuk respons mentah.

Tes WA asli 2026-12-26: followers channel sendiri ditolak server
`Not Authorized` (403) dari companion bot, padahal variabel dan query id
persis elaina-baileys 5549149. Jadi daftar followers kemungkinan hanya
untuk admin/owner dari aplikasi resmi, atau companion dibatasi server;
belum ada bypass dan tidak dikarang. Error argo sekarang diparse jelas
`GraphQL server error: Not Authorized`, bukan non-JSON mentah. Pin/unpin
format MEX yang sama, belum dites WA asli, bisa kena penolakan serupa.

Tes followers dulu, satu exec:

```js
=> conn.newsletterFollowers('120363432414660296@newsletter', { count: 20 })
```

Ambil serverId pesan terakhir channel:

```js
=> (async () => {
 const msgs = await conn.newsletterFetchMessages('120363432414660296@newsletter', 5)
 return msgs.map(m => m.serverId)
})()
```

Pin pesan (ganti 175 dengan serverId dari exec di atas):

```js
=> conn.newsletterPinMessages('120363432414660296@newsletter', [175])
```

Unpin pesan yang sama:

```js
=> conn.newsletterUnpinMessages('120363432414660296@newsletter', 175)
```

## Forward pesan channel ke chat

Payload-nya terbukti render label Forwarded + View channel di WA asli
2026-12-26: relay `extendedTextMessage` dengan
`contextInfo.forwardedNewsletterMessageInfo` (`newsletterJid`,
`serverMessageId`, `newsletterName`), `isForwarded: true`,
`forwardingScore: 1`, `forwardOrigin: 0`. Helper-nya fetch pesan channel
berdasarkan serverId, ambil teks/media-nya, nama channel dari metadata
kalau bisa, lalu relay ke chat tujuan. Pesan hasil edit bisa ke-fetch
tanpa isi, error-nya jelas; kasih `options.text`/`options.message` kalau
begitu, atau naikkan `options.fetchCount` (default 50) kalau pesannya
lebih lama. Builder murninya `makeNewsletterForwardContent` dari baileys.
Teks terbukti; media (image/video/document/audio/sticker) bentuknya sama
tapi belum terverifikasi render WA asli.

Forward pesan channel serverId 286 ke chat ini:

```js
=> conn.forwardNewsletterMessage(
 m.chat,
 '120363432414660296@newsletter',
 286
)
```

## Scheduled message reveal (sisi menerima, belum terverifikasi WA asli)

Pesan terjadwal orang lain datang sealed (`conditionalRevealMessage`),
disimpan bounded (maks 100 entri / 8 MB / 30 hari), lalu saat notifikasi
MEX `xwa2_notify_scheduled_message_reveal` membawa kuncinya, pesan
didecrypt AES-256-GCM dan di-emit ulang `messages.upsert` type `notify`
dengan key yang sama dan timestamp jadwal. Versi sealed yang pertama
datang ditandai `msg.scheduledMessage.pending`.

## Galaxy message / WhatsApp Flows form (belum terverifikasi WA asli)

Tombol `galaxy_message` membuka form WhatsApp Flows. Bentuk params-nya
terbukti dari dokumentasi upstream/fork: `mode`, `flow_message_version`,
`flow_token`, `flow_id`/`flow_name`, `flow_cta`, `flow_action`
(`navigate`/`data_exchange`), `flow_action_payload` (`screen` + `data`),
`flow_metadata`. Form-nya sendiri TIDAK bisa didefinisikan inline di
payload: definisi form (Flow JSON) harus dibuat dan dipublish dulu di
WhatsApp Business Manager / Flows API, lalu dirujuk pakai `flowId`.
`buildGalaxyFlowJson` membuat Flow JSON siap upload ke sana (semua type
komponen: TextHeading/TextSubheading/TextBody/TextCaption/RichText,
TextInput, TextArea, Dropdown, RadioButtonsGroup, CheckboxGroup,
ChipsSelector, DatePicker, CalendarPicker, OptIn, multi-screen,
navigate antar screen, Footer Submit `complete` di screen terakhir).
Kirimnya pakai `makeGalaxyFormContent` atau tombol typed
`{ type: 'galaxy_message', flowId, screen }` di interactive nativeFlow.
Jawaban submit datang sebagai `interactiveResponseMessage`, parse pakai
`parseGalaxyFormResponse`. Render form dari nomor bot companion belum
terverifikasi WA asli; akun bisnis resmi yang paling mungkin diterima.

Flow JSON survei persis contoh (radio, lalu checkbox + teks, Submit):

```js
=> (async () => {
 const b = await import('baileys')
 return b.buildGalaxyFlowJson({
  title: 'Survei',
  screens: [
   {
    id: 'RATING',
    title: 'Survei',
    fields: [
     {
      type: 'RadioButtonsGroup',
      name: 'rating',
      label: 'How do you like Baileys?',
      required: true,
      options: ['Great', 'Good', 'Not so good']
     }
    ]
   },
   {
    id: 'IMPROVE',
    title: 'Survei',
    fields: [
     {
      type: 'CheckboxGroup',
      name: 'improve',
      label: 'What should we improve?',
      options: ['Docs', 'Speed', 'Buttons']
     },
     { type: 'TextInput', name: 'other', label: 'Tests' }
    ]
   }
  ]
 })
})()
```

Type lain dalam satu screen (dropdown, tanggal, opt-in, teks panjang):

```js
=> (async () => {
 const b = await import('baileys')
 return b.buildGalaxyFlowJson({
  title: 'Form',
  screens: [
   {
    id: 'FORM',
    title: 'Form',
    fields: [
     {
      type: 'Dropdown',
      name: 'paket',
      label: 'Pilih paket',
      options: ['Basic', 'Pro']
     },
     { type: 'DatePicker', name: 'tanggal', label: 'Tanggal' },
     { type: 'TextArea', name: 'catatan', label: 'Catatan' },
     { type: 'OptIn', name: 'setuju', label: 'Saya setuju' }
    ]
   }
  ]
 })
})()
```

Kirim form yang sudah dipublish (ganti flowId dengan punya kamu):

```js
=> (async () => {
 const b = await import('baileys')
 return conn.sendMessage(m.chat, b.makeGalaxyFormContent({
  body: 'Survei RennZSync',
  cta: 'Open form',
  flowId: 'FLOW_ID_KAMU',
  screen: 'RATING',
  flowToken: 'survei-1'
 }))
})()
```

## Form message form_message (belum terverifikasi WA asli)

Form yang definisinya ikut di dalam pesan, tanpa flowId dan tanpa publish
Flow JSON (beda dari galaxy_message di atas). Diadaptasi dari upstream
WhiskeySockets/Baileys PR #3433. Tiga bentuk form jangan ketuker:
galaxy_message = tombol Flows, definisi form dipublish di Meta dan
dirujuk flowId; interactive.form = API kirim di library ini; payload
wire-nya nativeFlow name=form_message dengan messageParamsJson berisi
a2ui_form (komponen ChoicePicker/InputFields). Jadi interactive.form
dan a2ui_form itu satu fitur yang sama, bukan dua varian terpisah.
Bukti payload yang sama juga ada di contoh teruji zapo
(jobasfernandes/zapo-interactive-examples, library vinikjkkj/zapo):
a2ui_form version 2, ChoicePicker mutuallyExclusive/multipleSelection,
jawaban interactiveResponseMessage per ID komponen. Catatan zapo:
Android hanya menjalankan parser form bila node stanza menamai flow-nya
(native_flow name=form_message), WA Web membaca tombol di proto; node
biz library ini sudah menamai form_message tanpa v. Beda kecil contoh
zapo: buttonParamsJson kosong dan tanpa messageVersion; bentuk di sini
mengikuti upstream (display_text + messageVersion 1). Kirim lewat `interactive.form`:
`{ button, steps }`, 1-3 step. Step `choice`: 1-100 opsi
(`multiple` dan `allowCustomAnswer` opsional), step `text`: 1-5 field.
ID pertanyaan/field tidak boleh `response` atau `__proto__` dan tidak
boleh dobel; form invalid ditolak Boom 400 sebelum kekirim. Node biz
otomatis `native_flow name=form_message` tanpa `v`. Jawaban datang
sebagai `interactiveResponseMessage` native_flow, baca pakai
`getInteractiveResponse(msg).answers` per ID pertanyaan/field (yang
kosong tidak ada; `multiple` berupa array). Render dari nomor bot
companion belum terverifikasi WA asli.

Kirim form choice + text:

```js
=> conn.sendMessage(m.chat, {
 interactive: {
  body: 'Survei singkat RennZSync',
  footer: 'RennZSync',
  form: {
   button: 'Isi form',
   steps: [
    {
     type: 'choice',
     id: 'rating',
     label: 'Gimana baileys-nya?',
     multiple: true,
     allowCustomAnswer: true,
     options: [
      { id: 'bagus', title: 'Bagus' },
      { id: 'biasa', title: 'Biasa aja' },
      { id: 'kurang', title: 'Kurang' }
     ]
    },
    {
     type: 'text',
     label: 'Tentang kamu',
     fields: [
      { id: 'nama', label: 'Nama', required: true },
      { id: 'saran', label: 'Saran fitur' }
     ]
    }
   ]
  }
 }
})
```

Bentuk komponen a2ui_form langsung juga bisa, payload-nya sama persis
dengan `interactive.form` di atas (`a2uiChoicePicker` bentuk
`{ label, options: [{ id, title }] }` adalah step form; bentuk
label/value lama tetap buat surface A2UI). Node biz `form_message`
ditambah otomatis sama `relayMessage`, jadi jangan tambah
`additionalNodes` biz manual, nanti dobel:

```js
=> await (async () => {
  let lib = await import('baileys')
  let nativeFlow = lib.a2uiFormNativeFlow([
    lib.a2uiForm('form', ['step_satisfaction', 'step_improve', 'step_feedback']),
    lib.a2uiChoicePicker('step_satisfaction', {
      variant: 'mutuallyExclusive',
      label: 'How satisfied are you with this experience?',
      options: [
        { id: 'very_dissatisfied', title: 'Very dissatisfied' },
        { id: 'dissatisfied', title: 'Dissatisfied' },
        { id: 'neutral', title: 'Neutral' },
        { id: 'satisfied', title: 'Satisfied' },
        { id: 'very_satisfied', title: 'Very satisfied' }
      ]
    }),
    lib.a2uiChoicePicker('step_improve', {
      variant: 'multipleSelection',
      label: 'What should we improve?',
      allowCustomAnswer: true,
      options: [
        { id: 'docs', title: 'Docs' },
        { id: 'speed', title: 'Speed' },
        { id: 'buttons', title: 'Buttons' },
        { id: 'tests', title: 'Tests' }
      ]
    }),
    lib.a2uiInputFields('step_feedback', {
      label: 'Anything else?',
      fields: [{ id: 'feedback', label: 'Your feedback', type: 'text', required: false }]
    })
  ], { button: 'Open form' })
  let msg = lib.generateWAMessageFromContent(m.chat, {
    interactiveMessage: {
      body: { text: 'How was your experience? Tap below to open the form.' },
      nativeFlowMessage: nativeFlow
    }
  }, { userJid: conn.user.id })
  await conn.relayMessage(m.chat, msg.message, { messageId: msg.key.id })
})()
```

Baca jawaban form yang masuk (reply pesan form-nya dulu, atau jalanin di
handler): `answers.rating` array ID opsi terpilih (atau teks bebas kalau
`allowCustomAnswer`), `answers.nama`/`answers.saran` teks field.

```js
=> (async () => {
 const b = await import('baileys')
 return b.getInteractiveResponse(m.quoted ? { message: m.quoted } : m)?.answers
})()
```

## Poll: tambah opsi + keep in chat (belum terverifikasi WA asli)

Tambah opsi ke poll yang sudah ada (poll harus dibuat dengan
`canAddOption: true`). `pollCreationMessageKey` adalah key pesan poll
aslinya; exec ini memakai key pesan yang di-reply:

```js
=> conn.sendMessage(m.chat, {
 pollAddOption: {
  pollCreationMessageKey: m.quoted.key,
  option: 'Opsi baru'
 }
})
```

Keep/unkeep pesan di chat disappearing (reply pesan targetnya):

```js
=> (async () => {
 const b = await import('baileys')
 return b.sendKeepInChat(conn, m.chat, { key: m.quoted.key, keep: true })
})()
```

Unkeep-nya sama, `keep: false`:

```js
=> (async () => {
 const b = await import('baileys')
 return b.sendKeepInChat(conn, m.chat, { key: m.quoted.key, keep: false })
})()
```

## Status media, channel status reshared, group status permission

`conn.sendStatus` satu pintu ke `status@broadcast` (text/image/video/
voice). `backgroundColor`/`font` diteruskan ke options argumen ketiga
(jalur yang dibaca `generateWAMessageContent`), `audience`/
`statusJidList` daftar JID penonton. Audience dinormalisasi: bagian
device dibuang, nomor PN diubah ke JID `@lid` bila mapping-nya ada
(distribusi status WA Web per LID, sama seperti upstream), JID
grup/channel dibuang, dan JID bot sendiri otomatis ikut supaya status
kelihatan di HP bot. Enkripsi sender-key status memakai identitas LID
bot, node SKDM tidak bawa `mediatype`, dan device pengirim sendiri
tidak ikut fanout. Tanpa audience status bisa tidak kelihatan
siapa-siapa. Penonton juga harus menyimpan nomor bot di kontaknya
(status hanya tampil untuk kontak mutual).

Cek penanda update + audience yang dipakai sebelum kirim:

```js
=> (async () => {
 const b = await import('baileys')
 return {
  normalizeStatusAudience: typeof b.normalizeStatusAudience,
  audience: await b.normalizeStatusAudience(
   { ownJid: conn.user.id, ownLid: conn.user.lid },
   { audience: ['6285287560052@s.whatsapp.net'] }
  )
 }
})()
```

Media status (gambar + caption):

```js
=> conn.sendStatus({
 image: { url: 'https://picsum.photos/720/1280' },
 caption: 'Media status test RennZSync',
 audience: ['6285287560052@s.whatsapp.net']
})
```

Status teks berwarna:

```js
=> conn.sendStatus({
 text: 'Channel status test RennZSync',
 backgroundColor: '#25d366',
 font: 1,
 audience: [m.sender]
})
```

Channel status reshared (label Reshared dari attribution proto
`NEWSLETTER_STATUS` + `CHANNEL_RESHARE`, isi tetap dikirim ulang,
render WA asli belum terverifikasi). `serverMessageId` ganti serverId
pesan channel-nya:

```js
=> conn.sendChannelStatusReshare({
 newsletterJid: '120363432414660296@newsletter',
 serverMessageId: 286,
 text: 'Channel status test RennZSync',
 backgroundColor: '#25d366',
 font: 1,
 audience: [m.sender]
})
```

Group status permission (admin atur everyone/only admins share status
grup, WABetaInfo Android beta 2.27.1.9) masih under development dan
node setting-nya belum ketemu di proto/upstream, jadi belum ada
fungsinya; tercatat di registry `group-status-permissions`.

## Edit message

```js
conn.ev.on('messages.upsert', ({ messages }) => {
  for (const m of messages) if (m.__edited) console.log('edit', m.key.id, m.message)
})
```

## WAM (telemetri WhatsApp Analytics)

Encoder + 313 event + 48 global sudah ada di `lib/WAM`, sekarang ada
helper-nya: `conn.sendWAMEvent(nama, props, globals)` langsung encode
dan kirim lewat iq `w:stats`, `queueWAMEvent` + `conn.flushWAMBuffer()`
buat ngumpulin dulu (antrean maksimal 100 event, sequence naik sendiri
tiap flush). Nama event/prop/global divalidasi dari konstanta, enum
boleh string atau angka. Ini opt-in: tidak ada event yang dikirim
otomatis, isi props/globals tanggung jawab pemanggil, dan ini bukan
jaminan anti-ban. Server nerima atau tidak belum terverifikasi WA asli.

```js
=> conn.sendWAMEvent(
'WebcSocketConnect',
{
webcSocketConnectReason: 'RECONNECT',
webcSocketHostname: 'web.whatsapp.com',
webcSocketConnectDuration: 123
},
{ appVersion: '2.3000.0', appIsBetaRelease: false }
)
```

```js
=> (await import('baileys')).listWAMEvents()
```
