# @rennzsync/baileys Notices

@rennzsync/baileys is maintained by RennZSync. It is based on Baileys by Rajeh Taher / WhiskeySockets (MIT) and includes code adapted from other MIT-licensed Baileys distributions.

All third-party notices are kept in this one file and in `LICENSE`. The MIT copyright and permission notice in `LICENSE` applies to the whole package, including adapted code.

- `lib/Voip/`: port of `baileys-voip` by WhiskeySockets (MIT). The calling engine is `whatsapp-rust` compiled to WebAssembly, bundled unmodified.
- `lib/Features/`, `lib/Utils/wa-account.js`, `lib/Utils/newsletter-status.js`, `lib/Utils/modern-messages.js`, `lib/Utils/username/`, `lib/Signal/username-mapping.js`: adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) by RexxHayanasi (MIT).
- `lib/MessageBuilder/` keeps its original author notice in its source file.
- Protocol hardening (Noise static-key leaf verification, serialized frame decode, bounded WABinary inflate/depth, Argo decoder depth + forbidden-key rejection): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commit `330ee9f` by RexxHayanasi, PR #71 by qodalf2-svg (MIT).
- Runtime fixes (ffmpeg kill leak, groups.update merge, WABinary cache isolation, deleteSession LID resolve, link-preview image guard, Redis SCAN): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commit `aeb2903` by RexxHayanasi, PR #70 by qodalf2-svg (MIT).
- Native flow button helpers (nativeFlowButton + 23 helper tombol Android, mapping camelCase ke snake_case, fallback tipe buildNativeFlowButton, MessageBuilder.Button.addButton objek) + WA Web client revision 1060877666: adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commits `8c8aad5` and `68bac75` by RexxHayanasi (MIT).
- Native flow names Android baru (23 nama, cta_reminder s.d. ctwa_lightweight_conversation_feedback, APK 2.27.2.2): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commit `de0e90c` by RexxHayanasi (MIT).
- Username key 6 karakter (4 digit lama atau 6 karakter, pola AB prop WA Web) + parse/split username handle: adapted from [zapo](https://github.com/vinikjkkj/zapo) commit `2ec1f0e` by vinikjkkj (MIT); penolakan huruf I/O/U dipertahankan dari validasi yang sudah ada.
- `lib/Utils/sticker-reaction.js` (stickerMessage + messageAssociation STICKER_ANNOTATION): adapted from [eagle-baileys](https://github.com/lordeagle-tech/eagle-baileys) by Lord Eagle (MIT, Copyright (c) 2026 Lord Eagle).
- Chat theme 2027/Harry Potter stock wallpaper IDs (wallpaper_lion/badger/bird/snake_HP_001, wallpaper_happy_new_year_2027_001, wallpaper_midnight_2027_001): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) `src/chat/theme.js` by RexxHayanasi (MIT); tema beta Android 2.26.49.9 / iOS 26.48.10.72 per WABetaInfo.
- cta_copy per-device delivery (`copyButtonFormat` auto/offer/wrapped/interactive, `limitedTimeOffer`, `patchInteractiveMessageForDevice`): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commit `9ce8805` by RexxHayanasi (MIT).
- Elaina 1.5.0 categories 2026-12-29 (MEX/Argo decoder bounds, sender-key-memory + voice-chat lightweight/silenceReason, chat-theme/wallpaper + view-once + voice-recognition + audio sticker, pairing/auth/runtime sanitize/atomic auth/Redis SCAN/TTL cache/ack dedupe): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) by RexxHayanasi (MIT).
- Reliability hardening 2027-01-01 (history/app-state sync progress resume, offline dedupe, sender-key rotation, catalog LID fallback, media faststart/upload retry, WAProto $bytesFromBase64): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commit `59ce22e` by RexxHayanasi (MIT).
- Android browser detection (`isAndroidBrowser`, tuple indeks 0+1): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commit `70b8eae` by RexxHayanasi (MIT).
- Rust/WASM core: `baileys-core` (MIT, WhiskeySockets, successor of `whatsapp-rust-bridge` by João Lucas, built on [whatsapp-rust](https://github.com/oxidezap/whatsapp-rust)) for binary node encoding of large stanzas, curve key/signature operations and app-state MACs. The large-node-only encode threshold with JS fallback follows the pattern in [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) by RexxHayanasi (MIT).

Original code written for this package (for example `lib/Features/voip-audio.js` and `lib/Utils/event-stream.js`) is under the same MIT terms.

## rz14

WAProto/index.js + index.d.ts dan pola pemetaan fitur `song` berasal dari [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) (@rexxhayanasidev/elaina-baileys v1.5.1, RexxHayanasi, MIT), disalin atas persetujuan pengguna 2026-12-21.

## RexxHayanasi / elaina-baileys

Sebagian proto dan fitur turunan dalam paket ini berasal dari [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) oleh **RexxHayanasi**, berlisensi MIT. Copyright (c) 2026 rexxhayanasi. Kredit dan lisensi aslinya dipertahankan di `LICENSE`.

- [zapo](https://github.com/vinikjkkj/zapo) oleh vinikjkkj (MIT,
  Copyright (c) 2026 vinikjkkj): referensi audit gap WA, bentuk IQ
  email akun, pola stanza dan proto gabungan, bukti node biz
  native_flow bernama flow untuk form_message/catalog_message di
  Android, sender poll vote + RSVP event (addon secret), poll V6,
  mode member_link/member_share_group_history grup, dan bentuk
  stanza list grup (type media, mediatype list, biz product_list v2).
- [zapo-interactive-examples](https://github.com/jobasfernandes/zapo-interactive-examples)
  oleh jobasfernandes (Unlicense): bukti carousel wajib biz mixed v9,
  pasangan cta_url + cta_catalog per kartu, catalog_message dengan
  business_phone_number, dan cta_url webview
  (webview_presentation full + webview_interaction true).
- `lib/Features/form-message.js`: diadaptasi dari WhiskeySockets/Baileys
  PR #3433 (MIT); payload a2ui_form yang sama terbukti di contoh
  komunitas [zapo-interactive-examples](https://github.com/jobasfernandes/zapo-interactive-examples)
  oleh jobasfernandes (Unlicense).
