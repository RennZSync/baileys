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
