# Audit gap WA vs @rennzsync/baileys rz20

Daftar fitur WA yang belum / baru sebagian ada di kita.

## Belum / sebagian

| Fitur WA | Status kita |
|---|---|
| Coexistence WA Business mobile ke Cloud API, hosted `:99@hosted`, resume transisi | belum |
| Mobile-primary link/host/revoke companion sendiri | belum |
| PQXDH ML-KEM-1024 sesi Signal 1:1 | belum |
| Noise PQ ML-KEM-512 opt-in | belum |
| Katalog AB props WA Web 2151 user + 14 group | belum |
| Email akun get/set/request code/verify/confirm (mobile-only) | helper IQ masuk rz20, belum method socket |
| Broadcast list Business set/remove/send | belum |
| Bot coordinator list/profile/sendPrompt/chunk decrypt | sebagian (Agents/rich ada, coordinator belum) |
| Newsletter upload/download media plaintext reusable | belum |
| Scheduled send `scheduleAt` + unschedule satu API | sebagian (builder scheduled ada) |
| History sync streaming sink per item | belum |
| Placeholder unavailable resend, `sender_drop` skip | sebagian (classifier masuk rz20) |
| `requestMediaReupload` media 404/410 | belum |
| Decoder MEX argo wire type | belum |
| `joinGroupViaLink` status joined/pending | belum |
| Kirim sticker pack builder lengkap | belum |
| Trusted contact token coordinator | belum |
| Store paket Redis/Mongo/MySQL/Postgres | sebagian (auth state multi-backend ada) |
| Akselerator crypto Rust/WASM X25519+XEdDSA | belum |
| Media processor thumbnail/waveform/voice-note | sebagian |
| VoIP MLow/SRTP/STUN/WebRTC paket terpisah | sebagian (VoIP eksperimental ada) |
| Plugin WAM telemetry anti-fingerprint | sebagian (WAM constants ada) |
| Fake WA server in-process buat e2e | belum |
| MCP server multi-session dev-only | belum |
| Multi-session scale + write-behind store | belum |
| Incoming node handler/filter `ignoreKey` | belum |
| Proxy HTTP transport mobile | belum |
| Offline resume pull loop sampai drain | sebagian |

Registry mesinnya: `WA_GAP_FEATURES` / `getWaGapFeatures(status?)`
di [lib/Utils/wa-gap.js](../lib/Utils/wa-gap.js).

## Yang kita punya

Rich/AiRich primitive + bypass, A2UI + footer audio, XMSG tes,
album/live photo, song externalAdReply, spoiler, group status,
share history tag member, region payment Pix/UPI, proto gabungan
1109 interface, newsletter scheduled/mark viewed eksperimental.

## Sudah masuk

Helper IQ email akun (`buildGetEmailIq`, `buildSetEmailIq`,
`buildRequestEmailVerificationCodeIq`, `buildVerifyEmailCodeIq`,
`buildConfirmEmailIq`, parser status/verify) dan
`classifyUnavailablePlaceholder`. Email mobile-only: server menolak
IQ dari companion/web biasa, render/server WA asli belum terverifikasi.
