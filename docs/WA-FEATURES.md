# Fitur WhatsApp modern untuk bot — status di @rennzsync/baileys

Berdasarkan isi paket ini (rz09) dan inspeksi APK WhatsApp 2.27.1.71.
Status jujur: ✅ ada, 🟡 sebagian/eksperimental, ❌ belum ada.

| Fitur | Status | Di mana / catatan |
|---|---|---|
| AI Rich Response (GenAI primitive) | ✅ | `lib/MessageBuilder/`, `lib/Utils/rich-*.js`; registry typename APK di `lib/MessageBuilder/apk-typenames.js` |
| Rich HTML inline (HtmlCard) | 🟡 | `GenAIHtmlCardPrimitive` + `html_content` (APK); render belum terverifikasi di semua klien |
| Username & LID | ✅ | `lib/Utils/username/` (index + notification), pemetaan LID di Signal/Socket |
| Newsletter / Channel | ✅ | `lib/Socket/newsletter.js`, status channel di `lib/Utils/newsletter-status.js` |
| Komunitas | ✅ | `lib/Socket/communities.js` |
| Grup (admin, invite, metadata) | ✅ | `lib/Socket/groups.js` |
| Event & undangan event | 🟡 | `makeEventInviteMessage` di `lib/Utils/modern-messages.js` |
| Poll (buat, tambah opsi, hasil) | ✅ | poll message bawaan + `makePollAddOptionMessage`, `makePollResultMessage` |
| Status (teks/media, mention, Add Yours, stiker status) | ✅ | `lib/Utils/modern-messages.js`, `lib/Features/status-stickers.js` |
| Katalog & bisnis | 🟡 | `lib/Socket/business.js` (product_catalog), `lib/Utils/business*.js`, business-graphql |
| Payments | 🟡 | `lib/Features/payments.js`, `makePaymentInviteMessage`; bukan payment gateway penuh |
| VoIP / panggilan | 🟡 | `lib/Voip/` + `lib/Features/voip-audio.js`; eksperimental, lihat lib/Voip/README.md; rz10: timeout/retry/cleanup ketahanan koneksi (opsi `engineTimeoutMs/setupTimeoutMs/ingestTimeoutMs/ackTimeoutMs/queryTimeoutMs` di `createCallManager`) |
| Stiker (termasuk audio sticker) | ✅ | `lib/AudioSticker/`, konversi media di Utils |
| Meta AI / AI hub | 🟡 | envelope botForwardedMessage + rich primitive; bukan akses resmi Meta AI |
| Companion / multi-device | ✅ | pairing QR & pairing code, `lib/Utils/companion-reg-client-utils.js` |
| Privacy (token, pengaturan) | 🟡 | privacy token di `lib/Socket/chats.js`, `lib/Utils/tc-token-utils.js` |
| Native flow / tombol interaktif | ✅ | `lib/Features/native-flow.js`, `interactive.js` |
| Pesan terjadwal | 🟡 | `lib/Features/scheduled.js` |
| Link preview kaya | ✅ | `lib/Features/link-preview-metadata.js`, `lib/Utils/link-preview.js` |
| Auth state (file/SQLite/Mongo/MySQL/Postgres/Redis) | ✅ | `lib/Utils/use-*-auth-state.js`, `lib/Features/auth/` |
| Username publik penuh (klaim/ganti dari bot) | 🟡 | validasi username + helper LID di `lib/Utils/wa-features.js`; klaim/ganti username ke server belum diekspos |
| Broadcast channel analytics lengkap | ❌ | belum ada |
| WhatsApp Business API resmi (Cloud API) | ❌ | library ini jalur multi-device tidak resmi |

Catatan: fitur 🟡/❌ mengikuti perubahan protokol WhatsApp; verifikasi di
klien target sebelum dipakai produksi.

rz09: builder non-GenAI (poll/quiz, event, lokasi, kontak, reaksi, pin, edit/hapus, album, katalog, status teks, privacy, invite) ada di `lib/Utils/wa-features.js` — builder-only, belum terverifikasi server WA asli.

## rz15 (21 Des 2026)

Referensi: APK audit 2.27.1.71, stable Play 2.26.49.97, proto
elaina-baileys v1.5.1 (Android 2.27.1.12). Helper baru di
`lib/Utils/wa-features.js`: group history bundle/toggle, UPI QR image,
embedded music, call log, client pairing props, deskripsi companion
recovery session. Semua builder objek proto terkonfirmasi type-nya;
render/server WA asli belum terverifikasi. Shortcake/crscv3/ML-KEM:
string APK beta terkonfirmasi, protokol belum diimplementasikan.

## rz16 (21 Des 2026)

Masuk: rich `direct:true` bypass placeholder Download (top-level
richResponseMessage, tanpa wrapper/forwarded, sourcesMetadata kosong);
group status + mention; view once text; spoiler; keep in chat; sound
sticker audit; parser metadata bot/AI (threadIds/streamPhase/promptKey/
searchMetadata/sources); group membership form parse/submission; sync
channels folder + label schedule; BloksWidget eksperimental (render
belum terverifikasi); client WhatsApp Agents API terpisah (API belum
resmi Meta, chat tidak E2EE, maks 5 agent/akun).

Cuma pantau, belum ada bukti proto/protokol cukup, TIDAK dibuat builder
karangan: Zaps, call screening, calendar integration call, channel
insights per update, scheduled status, original quality label MAX
(WhatsApp Plus), TEE/Labyrinth/PSI/epoch device-sync/voice session
(permukaan server Meta AI), eSIM, Plus badge.

## rz17 — newsletter/SW/channel

- Newsletter: validasi JID/serverId, fetch count aman, parse create
  aman, `newsletterSubscribed`/`newsletterAdminCapabilities`/
  `newsletterAdminInfo`, channel poll, scheduled EKSPERIMENTAL,
  invite admin/follower.
- SW satu pintu `sendStatus` (text/image/video/voice, mentions,
  audience), status mention/question/add-yours/reshare.
- Zap `makeZapContent` EKSPERIMENTAL (instantImage/instantVideo).
- Parser `parseBotMessage` (invoke/task/feedback/group participant).
- Location request: proto hanya contextInfo; status lokasi pakai
  sendStatus media + caption.
- Pantau (jangan karang query): channel insights per update,
  scheduled status server.
- Agents risiko Section 4.7 AI Providers: memakai Agents API untuk
  menyediakan layanan AI pihak ketiga bisa kena pembatasan Terms
  WhatsApp (AI Providers); periksa Terms terbaru sebelum produksi,
  API belum resmi Meta dan bisa berubah/dimatikan.

## rz18 — A2UI v0.9 diperbaiki (render kosong)

Penyebab terbukti dari spek A2UI v0.9 resmi: rz17 mengirim satu objek
`{version, createSurface:{surfaceId, root, catalogId: meta.ai, components}}`.
Itu campuran format v1.0 (components di dalam createSurface) dengan
`root` yang bukan field spek dan katalog
`https://meta.ai/a2ui/catalogs/meta_ai/v1/catalog.json` yang tidak
terkonfirmasi ada. Spek v0.9: envelope terpisah `createSurface`
(surfaceId + catalogId + sendDataModel opsional) lalu
`updateComponents` (surfaceId + components), root adalah komponen
ber-id `root`, katalog basic resmi
`https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json`.

rz18: `a2uiSurface`/`a2uiWidget`/`sendA2UI`/`buildA2UISection`/
`sendA2UIBloks` (MessageBuilder/extras) dan `A2UI`/`sendA2UIWidget`
(Utils/a2ui, dipakai `sock.sendA2UI`) mengirim data bloksWidget
sebagai array JSON dua envelope itu. Format lama hanya lewat
`legacy:true`. Validasi baru: id unik, root `root` wajib, referensi
child/children harus ada, variant Text (h1–h5/caption/body) dan
Image (icon/avatar/smallFeature/mediumFeature/largeFeature/header)
+ fit sesuai katalog basic. `sendA2UI`/`sendA2UIWidget`: body
fallback selalu terisi dari komponen, header/footer opsional dan
tidak dikirim kosong, nama native_flow diturunkan dari buttons
(satu jenis = flow itu, campuran = `mixed`). `sendA2UIBloks`
EKSPERIMENTAL: section teks fallback selalu ditambah di depan
FOABloksPrimitive `im_a2ui`.

Ketidakpastian yang TIDAK diubah tanpa bukti APK: nomor field proto
`bloksWidget` — di proto kita field 8 di luar oneof (bisa
berdampingan nativeFlowMessage field 6), fork chaeulso mengklaim
field 17. Nomor asli WhatsApp belum terkonfirmasi, jadi rz18 tidak
mengubah nomor field. Render A2UI di WhatsApp asli belum
terverifikasi; tes rz18 hanya mock encode/decode + struktur payload.

## rz19 — A2UI lengkap + helper baru

A2UI v0.9 katalog basic: 18 komponen (Text, Image, Icon, Video,
AudioPlayer, Row, Column, List, Card, Tabs, Modal, Divider, Button,
TextField, CheckBox, ChoicePicker, Slider, DateTimeInput), binding
{path}, template ChildList, 14 fungsi katalog, checks, action
event/functionCall, surface create/updateComponents/updateDataModel/
delete, theme, sendDataModel. Contoh:

```js
const ui = new baileys.A2UI({ surfaceId: 'form1', sendDataModel: true })
ui.setDataModel({ user: { name: 'RennZ' } })
const t = ui.text(baileys.a2uiPath('/user/name'), { variant: 'h1' })
const label = ui.text('Kirim')
const btn = ui.button(label, { event: { name: 'submit' } })
ui.root([t, btn])
await baileys.sendA2UIWidget(conn, m.chat, { a2ui: ui, bodyText: 'Widget' })
```

Helper rz19 (lib/Utils/wa-helpers-rz19.js, 82 fungsi): message
type/context, interactive carousel/shop/collection, payments/commerce,
group/newsletter/status, media/location/contact/poll/event,
privacy/profile/chat sync. Contoh:

```js
await conn.sendMessage(m.chat, baileys.makeOrderContent({ orderId: '1', itemCount: 2, totalAmount1000: 5000000, totalCurrencyCode: 'IDR' }))
baileys.classifyWaJid(m.chat)
baileys.getRz19MessageType(m.message)
```

Render WhatsApp asli komponen A2UI baru + helper rz19 belum
terverifikasi; baru JSON/protokol + encode/decode proto lokal.

## rz20 timbunan — A2UI gabung audio?

Koreksi audit akar: satu pesan BISA audio + bloksWidget via
`InteractiveMessage.Footer.audioMessage` (field 2) + `bloksWidget`
(field 8) — mode `footer` (`make/sendA2UIFooterAudio`,
`mode:'footer'`, `sock.sendA2UIFooterAudio`). Render WA asli belum
terverifikasi. `Header.media` oneof memang tanpa `audioMessage`.
Cara lain:
1. Mode `player` (katalog A2UI v0.9): komponen `AudioPlayer {url,
   description}` di dalam surface bloksWidget. Render WA asli belum
   terverifikasi.
2. Mode `pair`: `audioMessage` native (ptt/waveform/seconds) sebagai
   pesan terpisah + widget A2UI menyusul (atau `order:'widget-first'`).

```js
await baileys.sendA2UIWithAudio(conn, m.chat, { url, title: 'Lagu' })
await conn.sendA2UIAudio(m.chat, { url, mode: 'pair', ptt: true })
await conn.sendA2UIAudio(m.chat, { url, mode: 'footer', title: 'Lagu' })
```


## rz20 album + motion/live photo

```js
await baileys.sendAlbum(conn, m.chat, {
  caption: 'Album ImgVid',
  delayMs: 1500,
  items: [
    { image: { url: 'https://files.catbox.moe/s72odd.jpeg' } },
    { video: { url: 'https://files.catbox.moe/ttpfrr.mp4' } },
    { image: { url: 'https://files.catbox.moe/s72odd.jpeg' }, viewOnce: true }
  ]
})

await baileys.sendLivePhoto(conn, m.chat, {
  image: imageBuffer,
  video: videoBuffer,
  seconds: 3,
  motionPhotoPresentationOffsetMs: 1200
})
```

Parent albumMessage membawa caption + expectedImageCount/
expectedVideoCount; tiap child direlay sesudahnya dengan
messageAssociation MEDIA_ALBUM (1) ke parent key. Live/motion photo:
image pairedMediaType 5, video pairedMediaType 6 + association
MOTION_PHOTO (12). Render WA asli belum terverifikasi di rz20.

## Timbunan rz20 (GitHub saja, versi tetap)

Verifikasi: Live = terverifikasi WA asli, Offline = tes mock/lokal,
Derived = diturunkan dari proto/referensi, Experimental = belum
terverifikasi render/server WA asli.

- Client revision fallback 1060075468 (Derived)
- attachStatusAckHandler cegah 428 ack stream (Offline)
- Sharable events builders RSVP/create/update/list/invite (Experimental)
- Chat theme/bubble/animated wallpaper presets (Derived)
- Group email invite + membership approval/form MEX builders (Experimental)
- Canonical registration parse/decrypt nonce (Experimental)
- patchTextDecoderForNoIcu, BoundedTTLCache, verifyMediaMac (Offline)
- Spam list/report node builders (Experimental)


## AiRich primitive 2.27.1.12 Beta (timbunan rz20)

15 primitive: BrowserTask, DeclarativeUI, HtmlCard, Label, List, LocalMedia, MuseConnectorActionCard, NativeWidget, ReadAloud, SecureCredentialRequest, SelectableText, SpaceCard, SportsScheduleWidget, WeatherWidget, WritingBlock. Typename terkonfirmasi registry APK 2.27.1.71; field best-effort, render belum terverifikasi. Tes: `sendAiRichPrimitiveTest(sock, jid, 1)` / nama lengkap, opsi `direct:true`. Plugin bot: `.airichprim 1` satu-satu, `.airichprim semua` 15 primitive pola dump elaina (items/rows 12 item: AdsReference, ChatThemeSelector, ClientResolvedValue, EncryptedMedia, EventDetails, EventEntity, Map, Product, RichList, SelectableText, WeatherWidgetForecast, WidgetPlaces).

## XMSG 63 primitive (timbunan rz20)

`XMSG_PRIMITIVES_63` + `sendXmsgPrimitiveTest(sock, jid, 1)` / nama, opsi `direct:true`. Plugin bot: `.xmsgprim 1`. Typename registry APK; field best-effort, render belum terverifikasi.

## XMSG WA Business 18 primitive (timbunan rz20)

`XMSG_BIZ_PRIMITIVES_18` + `sendXmsgBizPrimitiveTest(sock, jid, 1)` / nama, opsi `direct:true`. Plugin bot: `.xmsgbiz 1`. Subset XMSG 63 yang kelihatan di WhatsApp Business menurut RexxMakanNasi; field best-effort, render belum terverifikasi.

## XMSG typename 7 (timbunan rz20)

`XMSG_TYPENAMES_7` (XMSGGenAIUnifiedResponse, XMSGGenAIJarvisPayload, GenAIUnifiedResponse, GenAINestedUnifiedResponse, GenAIDashManifestResponse, GenAIProgressiveUrlResponse, GenAIVideoDeliveryResponse) + `sendXmsgTypenameTest(sock, jid, 1)` / nama, opsi `direct:true`. Plugin bot: `.xmsgtypename 1`. 5 typename ada di registry APK, XMSGGenAIUnifiedResponse + GenAIUnifiedResponse fork legacy belum terkonfirmasi APK; field varian best-effort, render belum terverifikasi.


## Temuan WA beta Des 2026 (timbunan rz20)

`WA_BETA_FINDINGS_2026_12` + `getWaBetaFindings(category?)`: loop short videos Android beta 2.27.1.5 (22 Des, pengaturan klien), email reminders Android+iOS (21 Des, opsional default mati), instant Zaps Android 2.26.49.8 (20 Des, beberapa negara, 12 filter), redesigned chat bar iOS (18 Des, roundup 20 Des), emoji keyboard beta 2.27.1.3 (19 Des), chat themes 2027 (17 Des), call screening (15 Des), calendar call (14 Des), original quality/channel insights/scheduled status/post-quantum/rich group description (11 Des), username key 6 (4 Des), AiRich 2.27.1.12 + XMSG 63/7. Mayoritas UI/server, belum ada field proto baru terkonfirmasi selain instant media + rich typename; status pantau, bukan builder karangan.

## rz20 share history ke member baru grup

```js
await conn.shareHistoryMessage(m.chat, '@628123456789', messages)
await conn.shareHistoryMessage(m.chat, memberJid, messages, { mode: 'notice' })
```

Default mode `bundle`: `GroupHistory` proto dienkripsi HKDF
`Group History`, diupload `/mms/group-history`, dikirim sebagai
`messageHistoryBundle` (`application/protobuf`, stanza media
`group_history`), lalu `messageHistoryNotice` sesudahnya
(appdata `group_history`). Notice saja tidak membawa data.
Receiver di-resolve ke participant grup (LID/PN ikut addressing
grup), pesan divalidasi (chat sama, id hex, timestamp), maks 100
pesan + bundle maks 2MB biar RAM dikit. Pesan yang dishare harus
pesan lama sebelum member join. Impor di klien member baru belum
terverifikasi WA asli. Helper di
[../lib/Utils/group-history.js](../lib/Utils/group-history.js).
