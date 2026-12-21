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
