# @rennzsync/baileys Notices

@rennzsync/baileys is maintained by RennZSync. It is based on Baileys by Rajeh Taher / WhiskeySockets (MIT) and includes code adapted from other MIT-licensed Baileys distributions.

All third-party notices are kept in this one file and in `LICENSE`. The MIT copyright and permission notice in `LICENSE` applies to the whole package, including adapted code.

- `lib/Voip/`: port of `baileys-voip` by WhiskeySockets (MIT). The calling engine is `whatsapp-rust` compiled to WebAssembly, bundled unmodified.
- `lib/Features/`, `lib/Utils/wa-account.js`, `lib/Utils/newsletter-status.js`, `lib/Utils/modern-messages.js`, `lib/Utils/username/`, `lib/Signal/username-mapping.js`: adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) by RexxHayanasi (MIT).
- `lib/MessageBuilder/` keeps its original author notice in its source file.
- Protocol hardening (Noise static-key leaf verification, serialized frame decode, bounded WABinary inflate/depth, Argo decoder depth + forbidden-key rejection): adapted from [elaina-baileys](https://github.com/rexxzyid/elaina-baileys) commit `330ee9f` by RexxHayanasi, PR #71 by qodalf2-svg (MIT).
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
