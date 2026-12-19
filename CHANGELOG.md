# Changelog — @rennzsync/baileys

## 10.10.5-rz09 — 19 Des 2026

Audit error + fitur WhatsApp non-GenAI, disesuaikan dengan APK WhatsApp
resmi **2.27.1.71** (registry typename rz08 tetap dipakai; WAProto hasil
generate tidak diubah).

### Audit & perbaikan error
- `node --check` seluruh `lib/**/*.js`: lolos, tidak ada error sintaks.
- Import `lib/index.js` setelah `npm install --ignore-scripts`: lolos
  (694 export), tidak ada import relatif rusak.
- **Diperbaiki:** field `types` di package.json menunjuk `lib/index.d.ts`
  yang tidak ada → dibuat `lib/index.d.ts` (re-export MessageBuilder,
  apk-typenames, wa-features; `makeWASocket` longgar).
- **Diperbaiki:** script `test` menunjuk folder `tests/` yang tidak ada →
  dibuat `tests/wa-features.test.mjs` (4 test) dan script diperbaiki ke
  `node --test "tests/*.test.mjs"`.
- **Diperbaiki saat integrasi:** nama `validateUsername` bentrok dengan export username yang sudah ada (conflicting star exports) → helper baru dinamai `validateWaUsername`.
- Belum bisa diverifikasi tanpa server/akun WA asli: render rich baru,
  penerimaan server untuk builder baru, VoIP, payments.

### Ditambahkan — fitur non-GenAI (`lib/Utils/wa-features.js` + `.d.ts`)
Builder payload murni mengikuti pola content `lib/Utils/messages.js`,
diekspor dari `lib/Utils/index.js`:
- Poll & quiz poll, event, lokasi & live location, kontak vCard,
  reaksi (+hapus), pin/unpin, edit, hapus/revoke, album, produk katalog,
  status teks.
- Helper JID/LID/PN/grup/newsletter/status, `toPnJid`/`toLidJid`,
  validasi username, parse invite link grup/channel/komunitas,
  builder pengaturan privacy.
- Pengirim `sendWaFeature/sendPoll/sendEvent/sendReaction/sendPin/
  sendAlbum/sendStatusText` via `sock.sendMessage`.
- Konstanta `WA_APK_REFERENCE_VERSION = '2.27.1.71'`.
- Catatan jujur: builder-only, varian baru belum terverifikasi render/
  server di WA asli.

### Docs
- `docs/WA-FEATURES.md` diperbarui statusnya untuk rz09.

## 10.10.5-rz08 — 19 Des 2026

Berdasarkan inspeksi APK WhatsApp Android resmi **2.27.1.71**
(whatsapp.com/android; 169 MiB, 16 dex, string GenAI terkonsentrasi di
classes6.dex).

### Temuan APK
- Primitive HTML adalah **`GenAIHtmlCardPrimitive`** dengan field
  `html_content` + `trusted_sources`. `GenAIaeacdsnwHtmlPrimitive` dan field
  `payload` **tidak ada** di APK ini.
- Tabel dieja **`GenATableUXPrimitive`** (bukan `GenAITableUXPrimitive`).
- 67 primitive + 13 view model + 262 item/type/enum GenAI terkonfirmasi,
  termasuk primitive baru: BrowserTask, DeclarativeUI, HtmlCard, Label, List,
  LocalMedia, MuseConnectorActionCard, NativeWidget, ReadAloud,
  SecureCredentialRequest, SelectableText, SpaceCard,
  SportsScheduleWidget, WeatherWidget, WritingBlock.
- Layout tambahan: VStack, Grid, FlexibleCountGrid, AddonAction,
  MultipleResponse, RichListItem, IGSuggestedBloomCard.
- Typename harus asli `GenAI...`; nama hasil encode/rename tidak dikenali
  klien dan rich tampil kosong. Kartu file tidak menampilkan isi file;
  `preview_image` non-gambar menghasilkan kotak hitam.

### Ditambahkan
- `lib/MessageBuilder/apk-typenames.js` (+ `.d.ts`): registry lengkap
  typename APK, `WA_APK_VERSION`, `APK_TYPENAME_SET`, `isApkTypename`,
  `LEGACY_FORK_TYPENAMES`. Diekspor dari `lib/index.js`.
- `lib/Utils/rich-apk.js`: `buildRichSectionsMessage`,
  `sendRichBypassEdit` (bypass download edit type 14), dan section builder
  primitive baru APK: htmlCard, label, list, selectableText, weather,
  writingBlock, nativeWidget, declarativeUI, browserTask, localMedia,
  spaceCard, readAloud. Field best-effort, belum terverifikasi render.
  Diekspor dari `lib/Utils/index.js`.
- `docs/WA-FEATURES.md`: peta fitur WhatsApp modern untuk bot dan status
  dukungannya di paket ini.
- `AI_RICH_HTML_CARD_PRIMITIVE` di `lib/MessageBuilder/extras.js`.

### Diubah
- `lib/Utils/rich-webui.js`: default sekarang `GenAIHtmlCardPrimitive` +
  `html_content`; opsi `legacy: true` mempertahankan
  `GenAIaeacdsnwHtmlPrimitive` + `payload` untuk klien lama. Opsi baru
  `typename`, `trustedSources`, `disclaimerText`.
- Versi paket 10.10.5-rz07 → 10.10.5-rz08. Fitur lama tidak dihapus.

## 10.10.5-rz07

- Rebase @whiskeysockets/baileys 7.0.0-rc14 dengan libsignal asli.
- MessageBuilder (AIRich, extras, metaai, bot-signature), rich-webui,
  rich-classic, rich-carousel, rich-menu.
- Username/LID, newsletter + newsletter status, komunitas, modern-messages
  (poll/event/status), payments, scheduled, status stickers, VoIP
  eksperimental, audio sticker, auth state file/SQLite/Mongo/MySQL/
  Postgres/Redis.
