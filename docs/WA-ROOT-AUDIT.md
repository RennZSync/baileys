# WA Root Audit — rz20 timbunan (versi tetap, npm belum)

Label: **Terkonfirmasi** (proto generated/APK/WABetaInfo) · **Derived** (baca kode) · **Eksperimental** (helper ada, WA asli belum).

## Temuan akar
1. Terkonfirmasi: `WAProto.proto` bukan sumber kebenaran; generated `WAProto/index.js` (elaina 2.27.1.12) memuat upiQr/paymentDetails/paymentReminder/splitPayment/botGroupParticipant yang tidak ada di .proto. Regenerate dari .proto lama = kehilangan type.
2. Derived: jalur kirim builder payments/call-log putus (whitelist generateWAMessageContent). **Diperbaiki timbunan ini**: passthrough kunci proto payments/call/rich/album/newsletter-invite + tes send-path.
3. Derived: builder split/reminder telanjang vs reader mengharap terbungkus. **Diperbaiki**: return `{splitPaymentMessage}` dll. Bug expiry paymentInvite=sekarang **diperbaiki** +7 hari detik.
4. Terkonfirmasi: A2UI AudioPlayer tidak dirender WA biasa/Business (tes pengguna 2026-12-21); song native = audioMessage+externalAdReply.
5. Terkonfirmasi: XMSG 63/18/7, AiRich 15, registry APK 67 primitive; field kebanyakan best-effort.
6. Eksperimental: VoIP grup, sharable events, canonical registration, MEX group email/membership, newsletter scheduled, channel poll plaintext.
7. Terkonfirmasi beta: call screening, calendar call, email reminders, emoji keyboard, Zaps, original quality Plus, chat themes 2027, rich group description+username key, channel insights, scheduled status, post-quantum — sebagian UI/server, belum field proto.

## Per area
- Message/rich/A2UI/Bloks/media: kuat builder; gap render klien, HtmlCard field, album/live verifikasi.
- Newsletter/group/status/privacy/username-LID: helper luas; gap MEX query asli, username key, privacy query baru.
- Call/VoIP: terkuat (WASM); gap verifikasi grup asli, transfer/voice-chat/BCall belum bukti.
- Payments: proto kaya, regional; Indonesia realistis order_details+link; jangan kirim sendPayment sungguhan.
- AI bot/agents: parser BotMetadata sebagian; Agents client baru kirim, belum receive long-poll.

## Rencana update prioritas (mark)
- P0: rekonstruksi WAProto.proto dari index.d.ts; verifikasi send-path (selesai timbunan ini); tes WA asli album/A2UI/XMSG.
- P1: Agents receive long-poll/typing/quoted/rate-limit; parser BotMetadata/AIHome/AgentAction; order_details typed validator.
- P1: verifikasi VoIP grup+fallback; call screening/calendar pantau.
- P2: HtmlCard field hunt APK; username/LID MEX; newsletter insights/scheduled; dokumentasi batas Business Calling/Payments API.
- Jangan: impersonasi Meta AI, builder tanpa bukti stanza, payments uang asli.

## Tambahan akar (message/newsletter)
- Terkonfirmasi: satu pesan BISA audio+Bloks/A2UI via InteractiveMessage.Footer.audioMessage + bloksWidget (mode footer = P1, render belum).
- Terkonfirmasi: rich unified gzipData belum didecode; sound sticker emojis/premium/EXIF 0x5741 belum.
- P0 diperbaiki: MEX username query_id undefined kini error eksplisit 501; username key 6 karakter diterima (legacy 4 tetap).
- P1: newsletterMarkViewed, findUserId fallback USync, rich group description builder, decode gzipData/header.bloksWidget.


## Rich bypass Download + fitur unik (21 Des 2026)

### Terkonfirmasi tes WA asli pengguna
- Direct shape lama (`richResponseMessage` top-level, unified base64,
  `richResponseSourcesMetadata:{}`, deviceListMetadata, contextInfo
  kosong, `botResponseId != response_id`) terkirim ke grup tetapi tidak
  tampil.
- Wrapper `botForwardedMessage` bisa tampil; jalur lama inilah yang
  dapat memicu placeholder Download/auto-download.
- A2UI `bloksWidget im_a2ui` ditolak versi WA pengguna sebagai tidak
  didukung.

### Opsi baru opt-in, default tidak berubah
```js
await rich.send(m.chat, { direct: true, directShape: 'minimal' })
await rich.send(m.chat, { direct: true, directShape: 'minimal', directBypassEdit: true })
await rich.send(m.chat, { botJid: '0@bot', messageSharing: false })
await rich.send(m.chat, { unifiedEncoding: 'raw' })
```
`minimal` mengikuti shape direct fork chaeulso yang diklaim render
instan: satu UUID untuk `response_id`/`botResponseId`, tanpa
deviceListMetadata, sources metadata, dan contextInfo kosong.
`directBypassEdit` menerapkan edit type 14 top-level yang sebelumnya
hanya untuk wrapper. `raw` menguji unified JSON mentah vs base64.
Semua belum terverifikasi render WA asli; jangan jadikan default
sebelum tes satu-satu pengguna.

### Inventaris unik: sudah ada vs gap
- Sudah ada builder/jalur kirim, belum tentu render WA asli: Status
  Questions (`questionMessage`, answer/reply/response, quoted),
  Status Add Yours, status sticker interaction, scheduled call
  creation/edit, commentMessage, poll result snapshot/add option,
  order/invoice/payment/HSM builder, request/share phone number,
  limit sharing, placeholder.
- Gap nyata: sticker pack upload + builder (`stickerPackMessage`
  proto lengkap, baru mediatype stanza dikenal), encComment builder,
  `messageHistoryNotice`, username MEX query ID/path asli (guard 501
  dan key 6 karakter sudah ada), SyncAction baru
  (usernameChatStartMode/privateProcessing/maiba/interactive CTA/
  stickerAction/chatLock) dan ContextInfo CTWA sebagai parser saja.
- Jangan forge: botTask/botInvoke, bcall masterKey, atribusi iklan,
  query Mex/SyncAction tanpa capture. Permukaan server/UI: grup 1.500,
  sticker reactions pesan biasa (proto belum terpetakan), Travel eSIM.

## P0/P1 dikerjakan (timbunan rz20 lanjutan, 21 Des 2026 malam)
- P0 guard sinkron proto: tes lokal membandingkan WAProto.proto vs
  index.d.ts (124 field Message, semua interface, nomor field kunci).
- P1 mode footer A2UI+audio: Footer.audioMessage + bloksWidget satu
  pesan (make/sendA2UIFooterAudio, mode:'footer'). Render belum.
- P1 decode gzipData unified (gunzip + fallback base64/JSON) +
  parser header.bloksWidget (source:'header').
- P1 Agents receive: handler generik + polling path eksplisit
  pengguna, eksperimental; endpoint receive belum terkonfirmasi.
- P1 newsletterMarkViewed: iq <view message_id> eksperimental /
  MEX xwa2_newsletter_view bila queryId capture ada.
- Rich group description: parser/validator saja (field belum bukti).
- Sound sticker emojis/premium (proto 25/24) + EXIF tag 0x5741
  builder/parser payload.
- Kebijakan repo: tests/ dihapus dari GitHub dan lokal (.gitignore).
- Belum terverifikasi WA asli: render footer, newsletterMarkViewed
  diterima server, Agents receive endpoint asli, premium sticker.

## Share history member baru (rz20)
- Terkonfirmasi proto: messageHistoryBundle=70, messageHistoryNotice=102,
  MessageHistoryMetadata{historyReceivers,messageCount,oldest...},
  GroupHistory{messages,commentMessages,outOfWindowPinnedMessages,themeMessage}.
- Implementasi: shareHistoryMessage mode notice (default, tag member)
  dan bundle eksperimental (encode GroupHistory + upload media document).
- Belum terverifikasi: mimetype bundle, media path/HKDF group_history,
  klien member baru benar-benar mengimpor history.
