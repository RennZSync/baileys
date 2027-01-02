# Browser — @rennzsync/baileys

Folder sendiri untuk tuple browser socket: `Browsers` (ubuntu, macOS,
baileys, windows, android, appropriate), `isAndroidBrowser`,
`sanitizeBrowser`, dan `getPlatformId`. Implementasi lokal di
[browser.js](browser.js), tidak mengimpor package library lain.
`lib/Utils/browser-utils.js` hanya re-export dari folder ini supaya
import lama tetap jalan.

Tuple Android bentuknya `['Android', 'Chrome', '14.0.0']`; tuple lama
`['13', 'Android', '']` dinormalisasi `sanitizeBrowser` jadi bentuk itu
juga. Jalur Android tetap experimental dari server: sesi lama wajib
re-pair fresh pakai QR, akun Business dan pairing code bisa ditolak.

Kembali: [README utama](../../README.md) · [CHANGELOG](../../CHANGELOG.md) · [NOTICE](../../NOTICE.md) · [LICENSE](LICENSE)

Lisensi MIT. Kredit asli: RennZSync dan Rajeh Taher/WhiskeySockets,
detail adaptasi pihak ketiga di NOTICE.md root.
