# WAM — @rennzsync/baileys

Telemetri WAM: 313 event + 48 global di constants.js, encoder binary di encode.js, helper validasi/antre di events.js (`createWAMEvent`, `queueWAMEvent`, `encodeQueuedWAM`, `listWAMEvents`, `listWAMGlobals`). Socket: `conn.sendWAMEvent(name, props, globals)`, `conn.flushWAMBuffer()`, `conn.sendWAMBuffer(buffer)`, antrean di `conn.wamBuffer` maksimal 100 event. Opt-in, tidak ada event otomatis.

## Isi & cara kerja

- [index.js](index.js)
- [constants.js](constants.js)
- [encode.js](encode.js)
- [events.js](events.js)
- [BinaryInfo.js](BinaryInfo.js)

Kembali: [README utama](../../README.md) · [CHANGELOG](../../CHANGELOG.md) · [NOTICE](../../NOTICE.md) · [LICENSE](LICENSE)

Lisensi MIT. Kredit asli: RennZSync dan Rajeh Taher/WhiskeySockets, detail adaptasi pihak ketiga di NOTICE.md root.
