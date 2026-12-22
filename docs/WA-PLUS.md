# Fitur WA tambahan (rz20)

Semua hemat RAM: streaming/bounded, tidak load semua ke memori.
Broadcast tidak menampung hasil kecuali `collectResults:true`,
download newsletter ada versi stream, history sink per item,
katalog AB props dibatasi 5000 entri, string MEX argo dibatasi.
Render/server WA asli belum terverifikasi.

Kode: [lib/Utils/wa-plus.js](../lib/Utils/wa-plus.js)

## Sticker pack

`conn.sendStickerPack(jid, { name, publisher, stickers })`, tiap sticker
`{ message|quoted|buffer|url, emojis }` atau `packFile` zip asli.
Zip STORE dibuat lokal: nama file base64url sha256 `.webp`,
`tray_icon.webp` 252x252, upload hkdf `WhatsApp Sticker Pack Keys`
ke `/mms/sticker-pack`, thumbnail hkdf
`WhatsApp Sticker Pack Thumbnail Keys` ke
`/mms/thumbnail-sticker-pack` mediaKey sama, relay
`stickerPackMessage` origin 2 + thumbnail 252 + imageDataHash.
Uploaded sticker tunggal ditolak karena bikin corrupt.
Stickers maks 30, pack maks 10MB. Helper: `buildStickerPackZip`,
`uploadStickerPackMedia`, `makeStickerPackContent`.

## Media reupload

`conn.requestMediaReupload(message, { attempts, timeoutMs, soft, full })`
untuk media 404/410. Bukan kirim text/media baru: stanza
`receipt type="server-error"` + `encrypt/enc_p,enc_iv` +
`rmr jid,from_me,participant` minta HP pengirim upload ulang,
lalu tunggu balasan `messages.media-update` dan perbarui
`directPath`/`url` di pesan yang sama. Participant grup diambil
dari `key.participant` atau `message.participant`. Balikan
ringkas `{ status:'updated', ok, id, remoteJid, participant,
mediaType, attempts, changed, directPath, url }`, bukan pesan
penuh. `timeoutMs` bawaan 30000 (`0` = tanpa timeout), `soft:true`
balikan `{ status:'failed', ok:false, error, errorCode }`,
`full:true` balikan pesan penuh cara lama. Helper:
`classifyMediaRetryError`, `getMediaReuploadTarget`.

## Join grup via link

`conn.joinGroupViaLink(link)` → `{ status: 'joined'|'pending'|'invalid'|'already', jid?, code }`.
Helper: `parseGroupInviteCode`, `classifyGroupJoinError`.

## Broadcast list

`conn.broadcastLists.set(name, recipients)`, `.get/.remove/.list`,
`conn.sendBroadcastList(name|recipients, content, { delayMs })`.
Kirim per penerima (aman, bukan stanza broadcast native),
maks 256 penerima, hasil ringkasan saja secara bawaan.

## Newsletter media plaintext

`conn.uploadNewsletterMedia(jid, { image })` → media plaintext
reusable `{ directPath, url, fileSha256, fileLength, message }`.
`conn.downloadNewsletterMedia(media)` → Buffer (cek sha256),
`conn.downloadNewsletterMediaStream(media)` → stream hemat RAM.

## History sync sink

`conn.onHistorySync(entry => ...)` streaming per chat/contact/
message dari `messaging-history.set`, return `{ sink, off }`.
`conn.createHistorySyncSink(handler)` untuk push manual.

## Incoming node filter

`conn.addIncomingNodeFilter({ ignoreTag: 'presence' })` atau
function, return fungsi off. Opt-in, bawaan kosong = tidak ada
yang dibuang. Hati-hati: node yang dibuang tidak sampai handler,
termasuk balasan query bila cocok. Config awal:
`incomingNodeFilter` di config socket.

## MEX argo

`conn.decodeMexArgo(content)` / `conn.parseMexResult(node, path)`:
JSON didecode penuh; payload binary argo dikembalikan sebagai
`{ format:'argo-binary', strings, previewHex, length }` —
decoder argo penuh belum ada, ini diagnostik aman.

## AB props

`conn.setAbProps(entries|node)`, `conn.getAbProp(name, fallback)`,
`conn.abProps.list()`, `conn.fetchAbProps()` (iq `w:abprops`
eksperimental, belum terverifikasi server). Katalog 2151 entri
bawaan belum ada; katalog ini diisi dari node/entri yang masuk.

## Group status audience

`conn.sendGroupStatus(jidGrup, { text, listName, listEmoji, backgroundColor })`
atau media `{ image|video|audio|sticker, caption, listName, listEmoji }`.
Image/video `hd:true` sekarang default `hdMode:'fallback'`: satu
status SD valid tanpa paired/child, karena dual upload di status
grup terbukti image unavailable di WA asli 22 Des (status mungkin
tidak dukung dual upload). Varian tes opt-in `hdMode`:
`parent-only` satu status full-res tanpa paired, `child-first`
dual child relay dulu baru parent, `no-meta` dual tanpa meta
is_group_status, `dual` pola lama parent SD pairedMediaType 3/1 +
child HD association 10/5 pairedMediaType 4/2. Balikan bawa
`hdMode` + `hdApplied`.
Relay ke jid grup dengan meta `is_group_status`, contextInfo
expiration 86400, `statusSourceType:4`, attributions type 10,
`isGroupStatus:true`, `statusAudienceMetadata` audienceType 2.
Text jadi extendedTextMessage font 7 + textArgb/backgroundArgb;
`backgroundColor` terima nama warna (biru/hijau/merah/dll), hex
`#RRGGBB`, atau angka RGB/ARGB. Audio dikirim apa adanya sebagai
VN opus (`ptt:true`), convert dulu bila sumbernya bukan opus.
Kode: [lib/Utils/wa-group-status.js](../lib/Utils/wa-group-status.js),
helper `makeGroupStatusContext`, `toArgbColor`, `GROUP_STATUS_COLORS`, `GROUP_STATUS_HD`, `GROUP_STATUS_HD_MODES`.

## Button builder

`new Button(conn).setTitle().setBody().setFooter().setMedia({ locationMessage }).addReply(text, id).addCopy(text, code).addUrl(text, url).send(jid)`.
Media juga terima `{ image }`, `{ video }`, `{ document, mimetype, fileName }`
atau media terupload `{ imageMessage }`/`{ videoMessage }`.
Kode: [lib/Utils/button.js](../lib/Utils/button.js).

## Status akun, ban, pembatasan

`conn.getAccountStatus()` gabungan failure terakhir + reachout
timelock + cap chat baru: `status` healthy/warned/capped/restricted/
temporarily-banned/banned/locked/not-authorized/unknown, plus
`healthy`, `blocked`, `restricted`, `temporaryBan`, `capping`,
`failure`, `verified`, `errors`, `notes` (error cek reachout/cap
kelihatan di notes, nggak ditelan). `conn.getAccountFailure()` /
`conn.clearAccountFailure()`, event `account.failure`.
Helper murni: `parseAccountFailure`, `parseReachoutTimelock`,
`parseNewChatMessageCap`, `buildAccountStatus`,
`ACCOUNT_FAILURE_REASON`.
Kode: [lib/Utils/wa-account.js](../lib/Utils/wa-account.js).
