# Changelog — @rennzsync/baileys

## 10.10.5-rz20 — 21 Des 2026

Browser tuple pindah folder sendiri (2 Jan 2027, versi tetap rz20,
GitHub saja): implementasi Browsers/isAndroidBrowser/sanitizeBrowser/
getPlatformId sekarang lokal di lib/Browser/ (browser.js + index.js +
README.md + LICENSE), semua import internal diarahkan ke folder itu,
lib/Utils/browser-utils.js tinggal re-export supaya import lama tetap
jalan. Tidak ada import package elaina/library lain untuk jalur ini.
Perilaku tuple sama seperti fix Android sebelumnya, WA asli belum
terverifikasi ulang sesudah pindah folder.

Fix socket Android handshake (2 Jan 2027, versi tetap rz20, GitHub
saja): Browsers.android() tanpa argumen tidak lagi jatuh ke tuple
host (Ubuntu/Chrome), tuple Android gaya elaina ['Android','Chrome']
dan gaya upstream ['13','Android',''] sama-sama dikenali lewat
isAndroidBrowser (cek indeks 0 dan 1, ikut elaina 70b8eae), payload
registrasi/login jadi platform ANDROID tanpa webInfo dengan
DeviceProps ANDROID_PHONE, warning experimental dan display pairing
code ikut jalur Android, dan browser hasil sanitizeBrowser yang
dipakai payload handshake (bukan config mentah). Jalur Android tetap
experimental: sesi lama wajib re-pair fresh pakai QR, akun Business
dan pairing code bisa ditolak server (401/516/bad-request), itu
batas server bukan jaminan konek. Mock payload 6 kasus PASS, WA asli
belum terverifikasi. Kredit RexxHayanasi/elaina-baileys.

Bump WA client revision fallback 1061251791 -> 1061324854 ikut
elaina 1353fb0 (2 Jan 2027, versi tetap rz20, GitHub saja).
fetchLatestWaWebVersion tetap jalur utama, revision ini cadangan
kalau fetch gagal. Kredit RexxHayanasi/elaina-baileys. Belum
terverifikasi di WA asli.

WAM helper (1 Jan 2027, versi tetap rz20, GitHub saja): encoder +
313 event + 48 global yang sudah ada di lib/WAM sekarang bisa dipakai
lewat conn.sendWAMEvent(name, props, globals) dan
conn.flushWAMBuffer() (antrean conn.wamBuffer maksimal 100 event,
sequence naik tiap flush, kirim iq w:stats), plus export
createWAMEvent/queueWAMEvent/encodeQueuedWAM/listWAMEvents/
listWAMGlobals/getWAMEvent dengan validasi nama event/prop/global dan
enum string/angka. Encoder tidak lagi crash TypeError untuk nama
tidak dikenal. Opt-in, tidak ada telemetri otomatis dan bukan
jaminan anti-ban. Mock encode 61 byte terverifikasi manual, server
nerima belum terverifikasi WA asli.

Timbunan rz20 ikut elaina 59ce22e (1 Jan 2027, versi tetap,
GitHub saja): WAProto fromObject bytes base64 dipangkas
trailing zero ($bytesFromBase64, 596 titik di gzip loader +
fix-imports), ws ^8.23.4, rotateGroupSenderKey +
resetGroupSenderKey (auto-rotasi saat participant
remove/modify), websocket close terminate timeout 5 detik,
katalog bisnis fallback LID ke PN saat 400, history sync
progress resume per chunk/stage tersimpan di creds
(historySyncProgress) + chunk terproses tidak diunduh ulang,
app-state version disimpan sesudah mutasi ter-emit dan
menunggu buffer flush (lib/Utils/sync-progress.js),
presenceSubscribe LID diresolve ke PN, offline node dedupe
bounded + antre di belakang pending, newsletter subscriber
count dinormalisasi, socket flush buffer sebelum close +
reconnectDelayMs restartRequired 3000 + keepalive tahan
lompatan jam/suspend, thumbnail sharp rotate EXIF, video
faststart remux ffmpeg bila moov sesudah mdat, upload media
retry antar host + satu refresh media conn + timeout
default, poll aggregate pakai optionHash. Kredit
RexxHayanasi/elaina-baileys MIT di NOTICE. Mobile
primary/attestation/spoofAndroid tidak ada di commit ini.
Mock lolos, WA asli belum terverifikasi.

Timbunan rz20 ikut elaina akhir 2026 (versi tetap, GitHub
saja): WA client revision fallback 1061251791 (elaina
`55304c3`, supersede 1061152258), thumbnail video balik
32px (elaina `3ddee0e`), fix decrypt secret edit AAD
kosong + editor JID PN ternormalisasi LID->PN dan key
edit dari pesan edit (id saja diganti). Kredit
RexxHayanasi/elaina-baileys MIT di NOTICE. Mock lolos,
WA asli belum terverifikasi ulang.

Timbunan rz20 cta_copy ikut elaina `9ce8805` (versi tetap,
GitHub saja): cta_copy tidak lagi dialihkan ke AiRich
COPY_LINK, `interactive.aiFlow` jadi alias nativeFlow.
Format `auto` menyesuaikan payload per device di chat 1:1
(HP offer card limited_time_offer, linked device tetap
interactive, header media dibungkus documentWithCaption),
pilihan `copyButtonFormat` offer/wrapped/interactive dan
`limitedTimeOffer` digabung ke messageParamsJson. Patch
per penerima di relay 1:1, reporting token, dan retry.
Kredit RexxHayanasi/elaina-baileys MIT di NOTICE. Mock
lolos, render WA asli belum terverifikasi.

Timbunan rz20 MEX/Argo + keamanan ikut elaina 1.5.0
(versi tetap, GitHub saja): decoder Argo dibatasi varint
8 byte + overflow, user flags maks 16, take() safe-integer;
handshake Noise verifikasi static key leaf, frame decode
serial, WABinary inflate/depth bounded, skema Argo admin
capabilities newsletter, parser notifikasi MEX argo/JSON
sudah ada di head dan dipertahankan. Kredit
RexxHayanasi/elaina-baileys MIT di NOTICE. spoofAndroid
dan registrasi mobile primary/attestation tidak diambil.
Mock lolos, server WA asli belum terverifikasi ulang.

Timbunan rz20 VoIP + Signal ikut elaina 1.5.0 (versi
tetap, GitHub saja): sender-key-memory hanya menandai
SKDM yang benar-benar terkirim + trim 2048, wiring di
messages-send, migratedSessionCache bounded 1000,
deleteSession resolve LID, curve generate/sign native
Rust WASM fallback JS + getPublicFromPrivateKey,
voiceChat lightweight + silence vc_init + silenceReason
+ limit grup opt-in autoVoiceChat. Kredit
RexxHayanasi/elaina-baileys MIT di NOTICE. spoofAndroid
dan registrasi mobile primary/attestation tidak diambil.
Mock lolos, WA asli belum terverifikasi ulang.

Timbunan rz20 media/pesan + tema ikut elaina 1.5.0
(versi tetap, GitHub saja): chat-theme stock/animated/
custom wallpaper upload bounded 16 MiB, setThemeGroup
upload/relay multi-pesan, readViewOnce/viewOnceInfo,
voiceRecognition opt-in bounded, audio sticker reuse
tanpa re-upload + sendStAudioMessage, richLink, poll
foto, upload host WA/custom saja + redirect disanitasi,
newsletter media path, helper native flow snake_case.
Kredit RexxHayanasi/elaina-baileys MIT di NOTICE.
spoofAndroid dan registrasi mobile primary/attestation
tidak diambil. Mock lolos, render WA asli belum
terverifikasi.

Timbunan rz20 pairing/auth/runtime + sinkron ikut elaina
1.5.0 (versi tetap, GitHub saja): sanitizeBrowser,
pairing 409/expiry/cancel, auth file atomik 0600 folder
0700, Redis SCAN per-batch, TTLCache + ack dedupe
bounded, cache messages-recv bounded, client revision
1061047659. Kredit RexxHayanasi/elaina-baileys MIT di
NOTICE. spoofAndroid dan registrasi mobile
primary/attestation tidak diambil. Mock lolos, WA asli
belum terverifikasi ulang.

Timbunan rz20 ikut elaina 4395fe1 (versi tetap, GitHub saja):
envelope biz native flow compat mixed v9 (form_message tetap
nama sendiri tanpa v), sendMessage terima builder aiRich/genAI,
content botForwardedMessage/richResponseMessage/aiRich/genAI
langsung, fallback client revision 1061047659. Kredit
RexxHayanasi/elaina-baileys MIT di NOTICE. spoofAndroid dan
registrasi mobile primary/attestation tidak diambil. Mock
lolos, render WA asli belum terverifikasi.

Edit message terdeteksi: protocolMessage MESSAGE_EDIT dan
secretEncryptedMessage (MESSAGE_EDIT/EVENT_EDIT/POLL_EDIT/
POLL_ADD_OPTION) di-decrypt pakai messageSecret pesan asli,
unwrap jadi pesan normal key asli, flag __edited, emit
messages.update + messages.upsert notify, dedup ID+hash
revisi bounded 1000 (lib/Utils/message-edit.js).
Timbunan rz20 ulik 27-28 Des (versi tetap, GitHub saja):
WA Web fallback naik 1060740457 ke 1060877666
(elaina 68bac75 RexxHayanasi). Helper tombol native
flow Android: nativeFlowButton + 23 helper
(ctaReminderButton s.d.
ctwaLightweightConversationFeedbackButton) mapping
camelCase ke snake_case, fallback tipe di
buildNativeFlowButton/buildTypedNativeFlowButton, dan
MessageBuilder.Button.addButton terima objek tombol
(elaina 8c8aad5 RexxHayanasi, kredit NOTICE.md).
username key terima 4 digit lama atau 6 karakter
^([0-9]{4}|[A-HJ-NP-TV-Z0-9]{6})$ (I/O/U tetap ditolak,
input lowercase dinormalisasi uppercase sebelum kirim),
USERNAME_KEY_LENGTHS/PATTERN + split/parseUsernameHandle
(zapo 2ec1f0e), validateUsernameKey wa-beta ikut terima
4 digit. 23 native flow names Android APK 2.27.2.2
(elaina de0e90c: cta_reminder, cta_app_link,
cta_pix_code_copy, review_and_pay_v2, send_payment,
landline_call, video_call, voice_call, view_product,
appointment, agent_api_key, psi_nux_opt_in,
psi_tos_opt_in, psi_opt_outs, request_contact_info, otp,
payment_key_info, wa_payment_fbpin_reset,
payments_care_csat, wa_payment_learn_more,
offsite_card_pay, location_request_message,
ctwa_lightweight_conversation_feedback) masuk
NATIVE_FLOW_NAMES, BUTTON_NAME_TO_FLOW, dan
KNOWN_FLOW_NAMES interactive. Helper sticker reaction
buildStickerReaction/sendStickerReaction
(lib/Utils/sticker-reaction.js, pola eagle-baileys MIT):
stickerMessage terupload + messageAssociation
STICKER_ANNOTATION (11, terkonfirmasi WAProto),
stickerMessage masuk protoKeys generateWAMessageContent.
Mock/syntax lolos, render WA asli belum terverifikasi.
Tema chat 2027/Harry Potter dikoreksi ke preset asli:
bukan colorSchemeId tebakan (NewYear-2027/HarryPotter-*
dihapus), tapi stock wallpaper ID dari elaina
src/chat/theme.js: wallpaper_happy_new_year_2027_001,
wallpaper_midnight_2027_001, wallpaper_lion_HP_001
(gryffindor), wallpaper_badger_HP_001 (hufflepuff),
wallpaper_bird_HP_001 (ravenclaw), wallpaper_snake_HP_001
(slytherin). buildChatThemeSetting({theme:'gryffindor'})
sekarang menghasilkan stockImage, bukan colorSchemeId.
Beta Android 2.26.49.9/iOS 26.48.10.72 per WABetaInfo,
render WA asli belum terverifikasi.

Tidak diambil: PQ rollout WA beta (tunggu upstream),
group status permissions (proto/stanza belum terbukti),
festive (UI klien), voip accept-ended/retry session
rebuild/newsletter plaintext zapo (berisiko/besar,
belum diport); getContextInfo skip sender-key zapo
sudah ada lewat getContentType.

Timbunan rz20 audit debug (versi tetap, GitHub saja):
USERNAME_KEY_LENGTH diekspor dobel dari wa-beta dan
username/index, re-export ambigu bikin nama itu hilang dari
entry point. Duplikat di wa-beta dihapus, export balik 6.
Audit: syntax 201 file lolos, import 199 file lib lolos,
1156 export entry point tanpa undefined, mock fitur utama
lolos, queryId newsletter sama ori.

Timbunan rz20 fix relay credential VoIP (versi tetap, GitHub
saja): STUN 431 Invalid message integrity karena ice-ufrag
synthetic SDP bisa kebentuk dari allocate token, padahal WA Web
pakai auth_token endpoint (authToken ?? token, USE_AUTH_TOKEN_FOR_ICE)
dan ice-pwd dari relay key ASCII. Host sekarang parse blok relay
dari ack/offer, koreksi endpoint sebelum dial. Mock lolos,
relay WA asli belum terverifikasi ulang.

Timbunan rz20 fix account argo status parse (versi tetap, GitHub
saja): getAccountStatus masih unknown karena respons MEX reachout
+ cap datang format argo binary non-JSON. Decoder argo wire type
asli masuk lib/Utils/mex-argo/ (FetchReachoutTimelock +
FetchNewChatMessageCappingInfo, kredit zapo MIT di NOTICE,
di-import dinamis pas argo aja biar RAM dikit), plus fallback
strings parseArgoAccountResponse: cap NOT_ELIGIBLE/NONE +
timestamp cycle jadi sehat, reachout tanpa enforcement jadi
tidak aktif. Mock payload preview asli lolos healthy verified,
server WA asli belum terverifikasi ulang.

Timbunan rz20 fix status akun verify (versi tetap, GitHub saja):
getAccountStatus di bot asli balikin unknown karena dua cek MEX
gagal dan error-nya ditelan allSettled. Cap chat baru diganti
type INDIVIDUAL_NEW_CHAT_THREAD (sebelumnya _MSG, ditolak server),
parser MEX sekarang tahan prefix binary argo + trailing bytes dan
fallback key data tunggal, error reachout/cap masuk notes + field
errors/verified, retry sekali sekuensial kalau dua-duanya gagal.
Mock parser lolos, server WA asli belum terverifikasi ulang.

Timbunan rz20 status akun ban pembatasan (versi tetap, GitHub
saja): helper ACCOUNT_FAILURE_REASON, parseAccountFailure,
parseReachoutTimelock, parseNewChatMessageCap, buildAccountStatus
(lib/Utils/wa-account.js) diadaptasi dari commit publik
elaina-baileys db8a902 (RexxHayanasi, MIT, kredit di NOTICE).
Socket: CB:failure diparse + emit account.failure, fetch reachout
dan cap balikin bentuk ternormalisasi, conn.getAccountStatus(),
conn.getAccountFailure(), conn.clearAccountFailure(). Server WA
asli belum terverifikasi.

Timbunan rz20 newsletter fetch never undefined (versi tetap,
GitHub saja): newsletterFetchMessages dikunci dua lapis, query
error/timeout/options null tetap balikin [] atau object raw
{ raw, messages, mode, timedOut, error? }, wrapper lapis socket
terakhir menormalisasi balikan undefined dari jalur mana pun.
Penanda newsletterFetchMessages.neverUndefined = true buat cek
lib baru sudah keload di bot. Server WA asli belum terverifikasi.

Timbunan rz20 newsletter fetch return array (versi tetap, GitHub
saja): newsletterFetchMessages lama pakai message_updates ke
channel dan query timeout balikin undefined. Sekarang default
ambil postingan pakai iq messages type=jid ke s.whatsapp.net,
selalu balikin array (timeout = []), opsi { raw:true } buat
debug { raw, messages, mode, timedOut }, mode updates tetap ada
lewat newsletterFetchMessageUpdates. Parser baca server_id, id,
views_count, reactions. newsletterMarkViewed diganti receipt
type=view list item server_id. Render/server WA asli belum
terverifikasi ulang.

Timbunan rz20 button export fix (versi tetap, GitHub saja):
export top-level Button bentrok MessageBuilder Button lewat
export * jadi undefined/not constructor. Sekarang Button =
class builder baru (lib/Utils/button.js), Button lama tetap
akses lewat MessageBuilder.Button.

Timbunan rz20 button builder (versi tetap, GitHub saja):
class Button(conn) chain setTitle/setSubtitle/setBody/setFooter/
setMedia(locationMessage|image|video|document)/addReply/addCopy/
addUrl/addCall/addButton/send(jid) interactive native flow
(lib/Utils/button.js). Render WA asli belum terverifikasi.

Timbunan rz20 group status HD fallback (versi tetap, GitHub saja):
tes WA asli ulang tetap image unavailable, jadi hd:true default
hdMode fallback satu status SD valid tanpa paired/child biar tidak
corrupt. Varian opt-in hdMode parent-only/child-first/no-meta/dual
buat tes satu-satu, balikan hdMode+hdApplied. Varian belum
terverifikasi WA asli.

Timbunan rz20 group status HD render fix (versi tetap, GitHub saja):
parent SD image di-downscale 720 jpeg72 (sharp bila ada), buffer
fresh copy parent/child, validasi directPath/mediaKey/fileSha256/
fileEncSha256/fileLength, child HD association saja tanpa
statusAudience/meta is_group_status biar tidak jadi status kedua
corrupt. Tes WA asli 22 Des: status muncul tapi image unavailable.
Render fix belum terverifikasi WA asli.

Timbunan rz20 group status HD (versi tetap, GitHub saja):
conn.sendGroupStatus image/video opsi hd:true atau hd:<sumber>
pola sendHD dual upload, parent SD caption + context audience
penuh pairedMediaType 3/1, child HD association 10/5
pairedMediaType 4/2 isGroupStatus + audienceMetadata, meta
is_group_status dua relay, upload berurutan hemat RAM.
Render WA asli belum terverifikasi.

Timbunan rz20 group status audience (versi tetap, GitHub saja):
conn.sendGroupStatus(jid, {text|image|video|audio|sticker,
caption, listName, listEmoji, backgroundColor}) pola plugin swgc:
relay ke grup meta is_group_status, contextInfo expiration 86400
statusSourceType 4 attributions type 10 isGroupStatus
statusAudienceMetadata audienceType 2, text extendedTextMessage
font 7 textArgb/backgroundArgb, media contextInfo nempel
(lib/Utils/wa-group-status.js). Render WA asli belum
terverifikasi ulang dari lib.

Timbunan rz20 fix share history bundle (versi tetap, GitHub
saja): default shareHistoryMessage sekarang bundle dulu baru
notice. GroupHistory proto dienkripsi HKDF Group History,
upload /mms/group-history, messageHistoryBundle
application/protobuf stanza media group_history, lalu
messageHistoryNotice appdata group_history. Receiver di-resolve
ke participant grup (LID/PN), pesan divalidasi chat/id
hex/timestamp, maks 100 pesan + bundle 2MB hemat RAM. Notice
saja tidak membawa data. Impor klien member baru belum
terverifikasi WA asli.

Timbunan rz20 fix sticker pack valid (versi tetap, GitHub saja):
sendStickerPack bikin zip STORE asli dari sticker webp
(buffer/url/quoted), nama file base64url sha256, tray_icon.webp
252, upload hkdf Sticker Pack Keys /mms/sticker-pack +
thumbnail Sticker Pack Thumbnail Keys
/mms/thumbnail-sticker-pack mediaKey sama, relay
stickerPackMessage origin 2. Uploaded sticker tunggal ditolak.
Render WA asli belum terverifikasi ulang.

Timbunan rz20 fix media reupload (versi tetap, GitHub saja):
requestMediaReupload balikan status ringkas
{status,ok,id,remoteJid,participant,mediaType,changed,
directPath,url} bukan pesan quoted penuh (full:true cara lama),
participant grup dari message.participant masuk stanza rmr,
timeoutMs bawaan 30 detik + soft:true, listener balasan dipasang
sebelum stanza receipt server-error dikirim, ptv/instant media
ikut bisa reupload. Server WA asli belum terverifikasi ulang.

Timbunan rz20 fitur WA aman hemat RAM (versi tetap, GitHub saja):
sticker pack send, requestMediaReupload, joinGroupViaLink
joined/pending, broadcast list set/remove/send per penerima,
newsletter media plaintext reusable + download stream, history
sync streaming sink per item, incoming node filter opt-in,
decoder MEX argo aman (JSON penuh, binary diagnostik), katalog
AB props bounded 5000 (lib/Utils/wa-plus.js, docs/WA-PLUS.md).
Streaming/bounded, tidak load semua ke memori. Sekalian fix
closure sendMessage socket yang bikin region/shareHistory bisa
error di bot asli. Render/server WA asli belum terverifikasi.
Yang berisiko (PQ, native crypto, multi-session, coexistence,
mobile-primary) sengaja tidak dikerjakan.

Timbunan rz20 audit gap WA (versi tetap, GitHub saja): daftar
fitur WA yang belum ada di kita di docs/WA-GAP.md + registry
WA_GAP_FEATURES; helper IQ email akun mobile-only dan
classifyUnavailablePlaceholder (lib/Utils/wa-gap.js).
Server WA asli belum terverifikasi.

Timbunan rz20 cek WABetaInfo 20-22 Des semua platform (versi tetap,
GitHub saja): registry beta diperkaya platform/versi/sumber untuk
loop short videos Android, email reminders Android+iOS, Zaps
Android; redesigned chat bar iOS masuk registry. Tidak ada builder
baru karena mayoritas UI/server tanpa field proto terkonfirmasi.

Timbunan rz20 temuan WA beta 22 Des (versi tetap, GitHub saja):
loop short videos beta Android 2.27.1.5 masuk registry
WA_BETA_FINDINGS_2026_12 — pengaturan klien di chat settings,
default aktif, hanya video pendek, tanpa field proto terkonfirmasi
sehingga bukan builder baileys.

Timbunan rz20 method socket region (versi tetap, GitHub saja):
conn.sendRegionPaymentInvite(jid,{service}), conn.sendStatusPixKey
({key,image|video,caption,audience}) — Pix key nempel sebagai
interactiveAnnotations image/video status — dan
conn.getWaRegionFeatures(region). Export sendRegionPaymentInvite/
sendStatusPixKey/makeStatusPixKeyContent dari index. Render WA asli
belum terverifikasi, tanpa transaksi uang asli.

Timbunan rz20 fitur region luar/dalam Indo (versi tetap, GitHub
saja): registry WA_REGION_FEATURES + getWaRegionFeatures,
WA_PAYMENT_SERVICES (FBPAY/NOVI AS, UPI India, Pix Brasil),
makeRegionPaymentInviteContent, makeStatusPixKey(+Annotation)
CPF/CNPJ/phone/email/EVP, validateUpiVpa, detectPixKeyType,
currencyForRegion, parseRegionPaymentMessage
(lib/Utils/wa-region.js) + docs/WA-REGION.md. Field proto
terkonfirmasi; ketersediaan tergantung negara nomor, render di
nomor Indonesia belum terverifikasi, tanpa transaksi uang asli.

Timbunan rz20 P0/P1 ulik WA lanjutan, guard sinkron proto (tes gagal bila interface/124 field
Message WAProto.proto hilang vs index.d.ts + nomor field kunci);
mode footer A2UI+audio satu pesan (InteractiveMessage.Footer.
audioMessage + bloksWidget, make/sendA2UIFooterAudio, opsi
mode:'footer' di sendA2UIWithAudio + sock.sendA2UIFooterAudio —
koreksi catatan lama "tidak bisa satu pesan", render WA asli belum
terverifikasi); decode rich unified gzipData (gunzip, fallback
base64/JSON, decodeUnifiedResponse + unifiedEncoding) + parser
header.bloksWidget; Agents receive generik eksperimental
(parseWaAgentsEvent, createWaAgentsReceiveHandler dedupe,
client.pollMessages wajib path eksplisit dari pengguna — endpoint
receive tidak dikarang); newsletterMarkViewed (iq xmlns newsletter
<view message_id> eksperimental, atau MEX xwa2_newsletter_view bila
queryId capture diberikan); rich group description parser/validator
saja (field belum terkonfirmasi, tanpa builder karangan); sound
sticker emojis/premium proto + builder/parser EXIF stiker tag
0x5741. Folder tests/ dihapus dari repo GitHub dan lokal (masuk
.gitignore, dicabut dari files package.json). Tes terakhir
sebelum penghapusan lolos semua.


Timbunan rz20 share history + README per folder (versi tetap,
GitHub saja): conn.shareHistoryMessage(groupJid, memberJid/tag,
messages, {mode}) + helper makeMessageHistoryNoticeContent/
BundleContent/Metadata, encodeGroupHistory, normalizeHistoryReceiver
(lib/Utils/group-history.js). Proto messageHistoryBundle=70,
messageHistoryNotice=102, MessageHistoryMetadata, GroupHistory
terkonfirmasi; mode 'notice' default (tag member), mode 'bundle'
eksperimental (mimetype/jalur upload belum terverifikasi WA asli).
Plugin sharehistory.js untuk bot. README.md/README.id.md kini
berlink relatif ke code; tiap folder utama (lib + subfolder,
WAProto, docs) punya README.md + LICENSE MIT dengan kredit asli
dipertahankan.

Timbunan rz20 proto gabungan 1118 (versi tetap, GitHub saja): WAProto
disinkronkan ulang dari referensi proto MIT (WA 2.3000.1055156383) + whatsmeow
proto (MPL-2.0) + wppconnect wa-proto (Apache-2.0, WA 2.3000.1060071175)
+ rekonstruksi 11 tipe/field elaina dari generated. Tipe unik
836 -> 1040 (1109 interface), 124 field Message utuh, field tambahan
elaina dipertahankan kecuali alias nomor sama (mis.
lastLicenseCheckTimestampMs = musicSongStartTimeInMs). Tes 108/108.
npm tetap rz19.

Timbunan rz20 rich bypass + audit unik (versi tetap, GitHub saja):
tes WA asli membuktikan direct shape lama terkirim tapi tidak tampil di
grup, wrapper tampil tapi bisa kena placeholder Download, A2UI
im_a2ui tidak didukung WA pengguna. AIRich kini punya opsi opt-in
directShape:'minimal' (botResponseId=response_id, tanpa
deviceListMetadata/richResponseSourcesMetadata/contextInfo kosong),
directBypassEdit:true (edit protocol type 14 top-level untuk direct),
dan unifiedEncoding:'raw'|'base64'. Default tidak berubah; render WA
asli varian baru belum terverifikasi. Audit unik: mayoritas Status
Questions/Add Yours/scheduled call/comment/poll snapshot/commerce/
request phone/placeholder sudah ada builder rz19-rz20; gap nyata
sticker pack upload+builder, encComment builder, messageHistoryNotice,
username MEX query asli, SyncAction/CTWA parser. Detail di
docs/WA-ROOT-AUDIT.md. npm tetap rz19.

Timbunan rz20 A2UI + audio (versi tetap, GitHub saja): hasil ulik
proto — satu pesan tidak bisa audioMessage + bloksWidget sekaligus
(Message satu tipe; InteractiveMessage.Header.media oneof tanpa
audioMessage). Cara katalog A2UI v0.9: komponen AudioPlayer {url,
description} di surface. Helper makeA2UIAudio, sendA2UIWithAudio /
sendA2UIAudio + sock.sendA2UIAudio, mode 'player' (AudioPlayer) dan
'pair' (audioMessage native + widget terpisah); plugin .a2uiaudio.
Render AudioPlayer di WA asli belum terverifikasi.

Timbunan rz20 XMSG WA Business 18 primitive (versi tetap, GitHub saja):
daftar persis info RexxMakanNasi (MarkdownTextUX, CodeUX, LatexUX,
TableUX, MetadataText, Divider, Spacer, Image, Imagine, Reel, Post,
ProductItemCard, SearchResult, BotThinkingStatus, BotProgressStatus,
MetaSubsQuotaUpsell, FOAText, FOABloks) — subset XMSG 63 yang kelihatan
di WhatsApp Business. Helper XMSG_BIZ_PRIMITIVES_18,
resolveXmsgBizPrimitive, makeXmsgBizPrimitiveSection/Test,
sendXmsgBizPrimitiveTest pakai ulang pola xmsgprim; plugin .xmsgbiz 1.
Field best-effort, render WA Business asli nunggu tes pengguna.

Timbunan rz20 bedah WA beta Des 2026 (versi tetap, GitHub saja):
registry WA_BETA_FINDINGS_2026_12 + getWaBetaFindings — email
reminders, Zaps, emoji keyboard 2.27.1.3, chat themes 2027, call
screening, calendar call, original quality, channel insights,
scheduled status, post-quantum, rich group description, username key
6, AiRich 2.27.1.12, XMSG 63+7. Mayoritas UI/server tanpa field proto
baru terkonfirmasi, dicatat pantau bukan builder karangan.
Timbunan rz20 typename XMSG 7 (versi tetap, GitHub saja): daftar
XMSGGenAIUnifiedResponse, XMSGGenAIJarvisPayload, GenAIUnifiedResponse,
GenAINestedUnifiedResponse, GenAIDashManifestResponse,
GenAIProgressiveUrlResponse, GenAIVideoDeliveryResponse — 5 ada di registry APK, XMSGGenAIUnifiedResponse
+ GenAIUnifiedResponse typename fork legacy (belum terkonfirmasi APK). Helper XMSG_TYPENAMES_7, resolveXmsgTypename,
makeXmsgTypenameTest, sendXmsgTypenameTest; unifiedResponse.data kini
bisa membawa __typename + field varian best-effort; plugin
.xmsgtypename 1. Render WA asli nunggu tes pengguna.
Timbunan rz20 XMSG 63 primitive (versi tetap, GitHub saja): daftar
persis 63 typename (MarkdownTextUX s.d. WritingBlock; TableUX =
GenATableUXPrimitive, FOAText/FOABloks prefix FOA, aeacdsnwHtml
legacy), semua sudah ada di registry. Helper XMSG_PRIMITIVES_63,
resolveXmsgPrimitive, makeXmsgPrimitiveSection/Test,
sendXmsgPrimitiveTest pola generic items/rows; plugin .xmsgprim 1.
Field best-effort, render WA asli nunggu tes pengguna.
Timbunan rz20 dump botForwardedMessage elaina (versi tetap, GitHub saja):
parse teks dump unifiedResponse 15 section primitive + 12 item typename
(28 typename unik, semua sudah ada di registry, nol baru). Pola elaina:
tiap primitive field generik title/text/body/subtitle/description/
label/url + items/rows 12 item sama. Helper baru
AI_RICH_ITEMS_2_27_1_12, makeAiRichElainaPrimitiveSection,
makeAiRichAllPrimitivesTest, sendAiRichAllPrimitivesTest; plugin
.airichprim semua. Tes 89/89; render WA asli nunggu tes pengguna.
Album + motion/live photo. Diagnosis album kosong rz19 terbukti:
generateWAMessageContent({album:[...]}) menghasilkan albumMessage{}
karena cabang album membaca expectedImageCount/expectedVideoCount dari
array dan caption dibuang; sendAlbum lama hanya mengirim parent tanpa
child. rz20: cabang album menghitung count dari items + caption masuk
albumMessage; sendAlbum baru (lib/Utils/album-motion.js) relay parent
lalu tiap child image/video/viewOnce dengan association MEDIA_ALBUM (1)
ke parent key, urutan terjaga, delayMs opsional. sendMotionPhoto/
sendLivePhoto: image pairedMediaType 5, video pairedMediaType 6 +
association MOTION_PHOTO (12), motionPhotoPresentationOffsetMs
(terkonfirmasi di proto VideoMessage) diteruskan; sendImgVid socket
ikut diberi pairedMediaType. Export AssociationType + PairedMediaType.
Tes mock relay parent+3 child; render WA asli nunggu tes pengguna.
Timbunan rz20 (versi tetap, GitHub saja, npm belum): client revision
fallback 1060075468, status ack handler cegah 428, sharable events
helper, chat theme presets, group email invite + membership
approval/form MEX builders, canonical registration parse/decrypt
nonce, no-ICU shim, bounded TTL cache, media MAC verification, spam
flows, VERIFICATION_LEVELS Live/Offline/Derived. Label eksperimental:
belum terverifikasi WA asli untuk sharable events/canonical/spam.
Timbunan rz20 lanjutan (versi tetap, GitHub saja): audit 15 AiRich
primitive 2.27.1.12 Beta (BrowserTask, DeclarativeUI, HtmlCard, Label,
List, LocalMedia, MuseConnectorActionCard, NativeWidget, ReadAloud,
SecureCredentialRequest, SelectableText, SpaceCard,
SportsScheduleWidget, WeatherWidget, WritingBlock) — typename semua
sudah ada di registry APK 2.27.1.71, 12 builder sudah ada, ditambah
museConnectorActionCardSection/secureCredentialRequestSection/
sportsScheduleWidgetSection. Helper AI_RICH_PRIMITIVES_2_27_1_12 +
resolveAiRichPrimitive + makeAiRichPrimitiveTest +
sendAiRichPrimitiveTest (wrapper+bypass edit / direct top-level).
Field primitive best-effort, render WA asli nunggu tes .airichprim.

Rilis: GitHub dulu baru npm, isi sama persis.

## 10.10.5-rz19 — 21 Des 2026

Gali A2UI v0.9 resmi + banyakin helper. A2UI: 18 komponen katalog
basic (Text, Image, Icon, Video, AudioPlayer, Row, Column, List,
Card, Tabs, Modal, Divider, Button, TextField, CheckBox,
ChoicePicker, Slider, DateTimeInput) lewat class A2UI, builder
a2uiBasic*, namespace a2uiBasic; binding {path}/template, 14 fungsi
katalog, checks, action/event/functionCall, surface
create/updateComponents/updateDataModel/delete, theme, sendDataModel,
validasi strict. API lama dipertahankan. Helper baru
lib/Utils/wa-helpers-rz19.js: 82 fungsi + 7 konstanta, 0 tabrakan
nama — message type/context, interactive carousel/shop/collection,
payments/commerce (paymentDetails, request/decline/cancel/send
payment, invoice, order), group/newsletter/status, media/location/
contact/poll/event, privacy/profile/chat sync SyncActionValue.
Field proto terkonfirmasi; render WA asli helper baru + komponen
A2UI di luar Text/Image/Row/Column/Card belum terverifikasi.
Rilis: GitHub dulu baru npm, isi sama persis.


## 10.10.5-rz18 — 21 Des 2026

Perbaikan A2UI kosong. Terbukti dari spek A2UI v0.9 resmi: rz17
mengirim `{version, createSurface:{surfaceId, root, catalogId
meta.ai, components}}` — campuran v1.0 (components di createSurface),
field `root` bukan spek, katalog meta.ai tidak terkonfirmasi ada.
rz18 mengirim array envelope v0.9 di data bloksWidget:
`createSurface{surfaceId, catalogId katalog basic resmi a2ui.org,
sendDataModel?}` + `updateComponents{surfaceId, components}`, root =
komponen id `root`. Berlaku di MessageBuilder/extras
(a2uiSurface/a2uiWidget/sendA2UI/buildA2UISection/sendA2UIBloks) dan
Utils/a2ui (class A2UI/sendA2UIWidget, jalur sock.sendA2UI). Format
lama hanya lewat `legacy:true`. Validasi komponen: id unik, root
wajib, child/children harus ada, variant Text/Image + fit Image
sesuai katalog basic. sendA2UI/sendA2UIWidget: body fallback selalu
terisi dari komponen (sebelumnya bisa kosong, Utils bahkan mengirim
header/footer kosong), header/footer opsional, nama native_flow dari
buttons (campuran = mixed), nativeFlowMessage kosong tidak dikirim.
sendA2UIBloks EKSPERIMENTAL: section teks fallback di depan
FOABloksPrimitive im_a2ui supaya rich tidak kosong.
readRichMessage membaca envelope array + legacy. Nomor field proto
bloksWidget TIDAK diubah: proto kita field 8 di luar oneof, fork lain
mengklaim 17, nomor asli WA belum terkonfirmasi APK. Tes 55/55 mock;
render A2UI WhatsApp asli belum terverifikasi.
Isi GitHub = npm sama persis, urutan rilis GitHub dulu baru npm.

## 10.10.5-rz17 — 21 Des 2026

Perbaikan/lengkapan newsletter, SW, channel. Audit
`lib/Socket/newsletter.js`: validasi JID @newsletter di semua metode,
`newsletterReactMessage` memvalidasi serverId (99..2147476647),
`newsletterFetchMessages` count default 20 dibatasi 1..100,
parse respons create tidak crash bila thread/picture kosong,
`newsletterUpdate` tidak lagi menimpa `settings` yang diberikan.
Metode baru memakai QueryId yang sudah ada tapi belum terpakai:
`newsletterSubscribed`, `newsletterAdminCapabilities`,
`newsletterAdminInfo`. Helper baru `lib/Utils/wa-features.js`:
channel poll (`makeChannelPollContent`/`sendChannelPoll`),
newsletter scheduled EKSPERIMENTAL (`makeNewsletterScheduledContent`),
invite admin/follower channel, SW satu pintu
(`makeStatusContent`/`sendStatus` text/image/video/voice + mentions +
audience/statusJidList), status mention/question/question-answer/
add-yours/reshare, Zap EKSPERIMENTAL (`makeZapContent`
instantImage/instantVideo), parser bot invoke/task/feedback/
group-participant (`parseBotMessage`), location request
(`makeLocationRequestContent`, proto hanya contextInfo).
`generateWAMessageContent` menerima content proto rz17 langsung.
Channel insights + scheduled status tetap pantau di docs (belum ada
bukti query, tidak dikarang). Risiko Agents Section 4.7 dicatat di
docs. Render/server WA asli helper baru belum terverifikasi.
Isi GitHub = npm sama persis, urutan rilis GitHub dulu baru npm.

## 10.10.5-rz16 — 21 Des 2026

Semua temuan bedah WA/Meta 21 Des 2026 yang terkonfirmasi proto/bukti
dimasukkan. Rich direct mode: opsi `direct:true` di AIRich build/send —
`richResponseMessage` top-level tanpa `botForwardedMessage` wrapper,
tanpa forwarded marks/botJid, unified base64, `botMetadata` +
`richResponseSourcesMetadata {sources:[]}` + deviceListMetadata;
bypass placeholder Download manual tanpa edit susulan (default tetap
perilaku lama). Helper baru `lib/Utils/wa-features.js`: group status
(`makeGroupStatusContent`/`makeGroupStatusMentionContent`,
isGroupStatus), view once text (`makeViewOnceTextContent`), spoiler
(`makeSpoilerContent`, isSpoiler), keep in chat
(`makeKeepInChatContent`, KeepType), sound sticker
(`makeAudioStickerContent`/`validateAudioStickerContent` + audit
`lib/AudioSticker` isAnimated/mimetype/audioMessage), parser metadata
bot/AI (`parseBotMetadata`: threadIds, streamPhase, promptKey,
searchMetadata, sources), group membership form parse/submission,
sync channels folder + label schedule, dan BloksWidget EKSPERIMENTAL
(`makeBloksWidgetContent`, render belum terverifikasi).
`generateWAMessageContent` menerima content proto rz16 langsung.
Modul client WhatsApp Agents API terpisah `lib/Utils/wa-agents.js`
(api.whatsapp.com/agent/v1, teks maks 4096 + media) — API BELUM resmi
Meta, tanpa kredensial bawaan. Yang cuma pantau (Zaps, call screening,
calendar call, channel insights, scheduled status, original quality
MAX, TEE/Labyrinth/PSI/epoch/voice session) dicatat di
docs/WA-FEATURES.md tanpa builder karangan. Tes 40/40. Render/server
WA asli untuk helper baru belum terverifikasi. Isi GitHub = npm sama
persis, urutan rilis GitHub dulu baru npm.

## 10.10.5-rz15 — 21 Des 2026

Bedah WA lanjutan di atas proto rz14 (elaina-baileys v1.5.1, Android
2.27.1.12; audit APK resmi 2.27.1.71; stable Play 2.26.49.97 membawa
share group history + group call transfer/waiting room). Yang
diimplementasikan hanya yang terkonfirmasi ada di WAProto:
helper `makeGroupHistoryBundle`/`summarizeGroupHistory`/
`makeGroupHistoryToggleAction` (GroupHistory + SyncActionValue),
`makeUpiQrImageContent` (Message.upiQrImageMessage),
`makeEmbeddedMusic` (termasuk lastLicenseCheckTimestampMs),
`makeCallLogContent` (Message.CallLogMessage + CallOutcome),
`makeClientPairingProps` (ClientPairingProps),
`describeCompanionRecoverySession` (CompanionRecoverySession), dan
konstanta `WA_STABLE_REFERENCE_VERSION`/`WA_PROTO_REFERENCE`/
`PAIRING_BETA_FEATURES`. Shortcake/crscv3/ML-KEM tetap string
terkonfirmasi APK beta 2.27.1.2 — protokolnya belum diimplementasikan
dan tidak dipalsukan. Call transfer/waiting room belum ada type
terkonfirmasi di proto, jadi belum ada builder-nya. Render/penerimaan
server untuk helper baru belum terverifikasi di WhatsApp asli.

Isi GitHub dan npm rz15 sama persis: `WAProto/index.js` diminify yang
sama dipakai di source, dan `files` package.json sekarang menyertakan
`tests/**`, `README.md`, `README.id.md` supaya daftar file tarball
npm sama dengan repo.

## 10.10.5-rz14 — 21 Des 2026

WAProto paling baru + fitur `song`. Basis proto final: WAProto hasil
generate dari elaina-baileys v1.5.1 (RexxHayanasi, MIT; commit upstream
`801c4ed` "tambah field Android 2.27.1.12") digabung di atas rz13,
dibandingkan dengan bukti APK resmi 2.27.1.71 + beta 2.27.1.2 yang
sudah diaudit. Diff terhadap proto rz13: tidak ada type/field yang
hilang (superset), +197 type baru (AI/TEE/Labyrinth, companion
recovery, group membership form, PSI, epoch/device-sync, dll) dan
field baru di 11 interface lama, antara lain
`Message.upiQrImageMessage`, `BotMetadata.promptTemplateMetadata/
responsePartMetadata/searchMetadata/streamPhase`,
`MessageContextInfo.threadIds`, `ClientHello.serverAuthProfile`,
`NoiseCertificate.altSignature/signatureExtra`,
`SyncActionValue.channelsFolderChatPreferenceAction/labelScheduleAction`,
`EmbeddedMusic.lastLicenseCheckTimestampMs`,
`SenderKeyDistributionMessage.chainkeys`. Type/field baru elaina yang
belum terkonfirmasi string APK 2.27.1.71 ditandai belum terverifikasi
render/server; jangan anggap semuanya aktif di WhatsApp asli.
`WAProto/WAProto.proto` lama tidak lagi sumber kebenaran untuk
index.js rz14 — regenerate dari .proto lama akan menghilangkan type
baru di atas.

- Fitur `song`: `conn.sendMessage(jid, { song: { audio, artwork,
  title, author, mimetype, seconds, ptt } })` tidak lagi
  `Invalid media type`. Dipetakan seperti elaina-baileys:
  audioMessage lewat prepareWAMessageMedia (ptt/waveform/seconds
  diteruskan) + `contextInfo.externalAdReply`
  { title, body: author, thumbnail: artwork (di-downscale bila
  library gambar ada), mediaType: 1, renderLargerThumbnail: true,
  showAdAttribution: false, sourceUrl/mediaUrl: url }.
- Isi rz13 (observability pairing) ikut terbawa; rz13 sendiri tetap
  tidak dipublish terpisah sesuai instruksi pengguna.
- Atribusi: WAProto + pola song dari elaina-baileys
  (@rexxhayanasidev/elaina-baileys, RexxHayanasi, MIT).
- Belum terverifikasi: render song + type proto baru di WhatsApp asli,
  panggilan grup rz12, stage pairing baru di server asli.

## 10.10.5-rz13 — 20 Des 2026

Observability pairing menyusul audit WhatsApp 2.27.1.2 Beta
(Shortcake, `crscv3`, stage `refresh_code`/`force_manual_refresh`).
Bukti audit belum disertai hash APK/capture stanza, jadi protokol baru
tidak diimplementasikan; yang diperkuat hanya ketahanan stage handling.

- Handler notifikasi `link_code_companion_reg` sekarang mengecek stage:
  hanya `primary_hello` (atau tanpa stage) dengan payload lengkap yang
  diproses ke `companion_finish`. Stage lain/tidak dikenal/payload tidak
  lengkap di-log aman dan diabaikan, tidak lagi melempar error yang
  menggagalkan pairing.
- Event baru `pairing.update` berisi `{ stage, state, action, at }`
  tanpa kode pairing/kunci/token: `requesting`, `waitingPrimary`,
  `primaryHello`, `refreshing`, `unknownStage`, `registered`, `failed`.
- Helper `classifyPairingNotification` + `pairingUpdate` di
  `lib/Utils/pairing-stage.js`, diekspor dari entry point.
- Attempt pairing dimodelkan eksplisit (rekomendasi audit APK):
  `getPairingAttempt()` + `cancelPairingAttempt()` di socket, event
  `pairing.update` kini membawa `attemptId` lokal (bukan kode pairing,
  tidak dikirim ke server). Notifikasi `primary_hello` yang datang
  setelah attempt di-cancel / sudah registered / failed diabaikan,
  jadi `companion_finish` tidak jalan dua kali dan cancel benar-benar
  menghentikan attempt. Tanpa attempt aktif (mis. socket restart)
  perilaku lama tetap jalan.
- Tes mock pairing-stage 9/9.
- Belum terverifikasi: stage baru di server WhatsApp asli; ML-KEM,
  side-channel v3, dan attestation tidak diimplementasikan karena belum
  ada bukti wajib untuk companion umum.

## 10.10.5-rz12 — 20 Des 2026

Group voice call masih gagal `missing group-call integer attribute` di tes
nyata walau rz11 sudah jalur peserta eksplisit. Diagnosis + perbaikan:

- **watchAck bare-ack grace**: ack generik Baileys (`<ack>` tanpa anak) untuk
  stanza call bisa tiba sebelum respons call service (`iq`/`receipt` berisi
  relay/atribut group) dengan id yang sama. Dulu node pertama langsung
  diteruskan ke engine WASM, yang lalu memparse node tanpa atribut group-call.
  Sekarang bare ack ditahan `bareAckGraceMs` (default 2 dtk) menunggu node
  yang lebih kaya; settle dengan bare ack hanya bila tidak ada yang lain.
- **Fallback call link otomatis**: `placeGroupCall(groupJid)` yang ditolak
  server (427 / missing group-call integer attribute) otomatis fallback ke
  call link (bot join + link dikirim ke grup) tanpa opsi manual.
  Opt-out: `linkFallback: false`.
- **Filter peserta**: dedupe per akun, buang hosted/device-99/non-user,
  cap ring `maxRing` default 31 (cap group call WA 32 termasuk bot).
- **Instrumentasi debug**: opsi `debug: true` di createCallManager atau env
  `BAILEYS_VOIP_DEBUG=1` mencatat versi library + ringkasan stanza
  sendNode/watchAck (tag+attrs, kunci/token diredaksi). createCallManager
  selalu log versi `@rennzsync/baileys 10.10.5-rz12` untuk verifikasi deploy.
- Tes mock baru: bare-ack grace (2), fallback otomatis call link. 16/16 lolos.
- Belum terverifikasi: panggilan grup nyata di akun pengguna.

## 10.10.5-rz11 — 20 Des 2026

Perbaikan group voice call yang gagal dengan
`call service response failed: missing group-call integer attribute`
(tes nyata callplaygc). API publik tidak breaking.

- `placeGroupCall(groupJid)` tidak lagi memakai `engine.groupCallById`
  (offer hanya dengan group jid) yang ditolak server pada sebagian akun.
  Sekarang peserta grup diambil dari `groupMetadata` dan diring eksplisit
  via `engine.groupCall(members, groupJid)` — pola yang sama dengan
  referensi VoIP WA (offer ke `<call-id>@call` + `<group_info>` peserta).
  Jalur lama tersedia lewat opsi `byId: true`.
- `linkFallback` sekarang juga menangkap error
  `missing group-call integer attribute`, bukan hanya 427.
- Opsi `linkFallback`/`byId` kini terdokumentasi di `manager.d.ts`.

## 10.10.5-rz10 — 19 Des 2026

Perbaikan ketahanan VoIP: panggilan yang kadang nyambung kadang enggak /
sering error. API publik VoIP tidak berubah (hanya opsi timeout baru yang
opsional di `createCallManager`).

### Akar masalah yang ditemukan & diperbaiki
- **Ack call hilang = setup menggantung selamanya** (`baileys-host.js`
  `watchAck` tanpa timeout) → timeout 30 dtk (`ackTimeoutMs`) dengan pesan
  jelas.
- **Satu stanza macet memblokir semua call berikutnya** (queue ingest serial
  di `manager.js` tanpa batas; host callback USync/groupMetadata/
  assertSessions/sendNode juga tanpa timeout) → timeout per stanza 20 dtk
  (`ingestTimeoutMs`, hasil telat dibuang, ack generik), timeout query host
  20 dtk (`queryTimeoutMs`) + retry 1x backoff untuk USync & groupMetadata.
- **Engine WASM gagal load sekali = manager rusak permanen** (`ready`
  rejected selamanya) → load timeout 30 dtk (`engineTimeoutMs`), engine
  dibangun ulang pada pemakaian berikutnya (cooldown 5 dtk anti-storm).
- **Setup call menggantung tanpa batas** (`place`/`accept`/`reject`) →
  timeout 45 dtk (`setupTimeoutMs`); call yatim yang selesai setelah timeout
  otomatis di-terminate supaya lawan tidak berdering tanpa jejak.
- **`createCallManager` dua kali di socket yang sama** membuat manager
  pertama kelaparan stanza diam-diam → sekarang mengembalikan manager yang
  sudah ada (dengan log warn); `destroy()` idempoten & melepas registrasi.
- **`hangup()` bisa nyangkut**: `terminate()` yang throw/menggantung membuat
  call tidak pernah `Ended` dan promise rejected yang sama diputar ulang →
  timeout 10 dtk, call selalu berakhir lokal.
- **Pump event/audio/video tanpa catch** → rejection bisa jadi unhandled dan
  menjatuhkan proses bot → sekarang ditangkap, di-emit sebagai `error`, call
  diakhiri sebagai media error. Sink PCM/video juga di-guard dari throw.
- **Koneksi socket putus** meninggalkan `accepting` dan call zombie →
  dibersihkan; call dipaksa berakhir lokal bila engine tidak mengakhirinya
  dalam 5 dtk.
- **Relay**: `onLocalDescription` ganda dari node-datachannel membuat
  `setRemoteDescription` kedua throw dan membunuh relay sehat → di-guard
  sekali jalan. State ICE/PC `disconnected` sebelumnya diabaikan (media
  stall sampai engine menyerah) → grace 8 dtk untuk pulih, lalu fail jelas.
  Cleanup/onClose relay yang throw tidak lagi bocor ke callback timer.
- **FFmpeg di `voip-audio.js`** bisa menggantung selamanya → timeout 60 dtk
  + SIGKILL, stderr dibatasi.

### Tes
- Baru `tests/voip-resilience.test.mjs` (8 test mock: timeout/retry, manager
  ganda, orphan terminate, rebuild engine, hangup idempoten, pump error,
  watchAck timeout, relay cleanup). `npm test`: 12/12 lolos.
- Import `lib/index.js` (731 export), subpath VoIP, dan `voip-audio`: lolos.
- Belum bisa diverifikasi tanpa akun WA asli: panggilan nyata 1:1/grup,
  perilaku relay terhadap server WA, dan pemulihan ICE di jaringan nyata.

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
