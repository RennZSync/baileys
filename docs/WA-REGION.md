# WhatsApp region-locked — luar & dalam Indonesia

Timbunan rz20 (versi tetap, GitHub saja). Helper di
[`lib/Utils/wa-region.js`](../lib/Utils/wa-region.js) — pembayaran
tidak membuat transaksi uang asli, hanya bentuk pesan proto.

| Fitur | Region | Bukti proto | Helper |
|---|---|---|---|
| UPI QR | India | `upiQrImageMessage=143` | `makeUpiQrImageContent` |
| UPI details | India | `paymentDetailsMessage=141` `ServiceType.UPI=1` | `makePaymentDetailsContent` |
| Payment reminder VPA | India | `paymentReminderMessage=124` `payeeVpa` | `buildPaymentReminder` |
| Split payment | India/Brasil | `splitPaymentMessage=125` | `buildSplitPayment` |
| Pix invite | Brasil | `paymentInviteMessage=44` `ServiceType.PIX=4` | `makeRegionPaymentInviteContent({service:'pix'})` |
| Pix key status | Brasil | `StatusPixKey` CPF/CNPJ/phone/email/EVP, `InteractiveAnnotation.pixKey=9` | `makeStatusPixKeyAnnotation` |
| Meta Pay invite | AS | `ServiceType.FBPAY=1` / `NOVI=2` | `makeRegionPaymentInviteContent({service:'fbpay'})` |
| Request/send payment | IN/BR/US/SG | `requestPaymentMessage=22` `sendPaymentMessage=16` | `makeRequestPaymentContent` |
| Meta AI/AiRich/A2UI | bertahap | `richResponseMessage` | rich-apk/a2ui |
| Username | bertahap | `InlineContact.username` | `validateWaUsername` |
| Channels scheduled | bertahap | `newsletterScheduledMessage` | `makeNewsletterScheduledContent` |
| Musik status | bertahap | `musicMessage` | `makeEmbeddedMusic` |
| Iklan status/channels | Business | `StatusPSA.campaignId` | server-side, tanpa builder |
| Langganan/Plus | bertahap | `SubscriptionAction` | tanpa builder karangan |

Registry programatik: `WA_REGION_FEATURES`, `getWaRegionFeatures('BR')`,
`WA_PAYMENT_SERVICES`, `currencyForRegion`, `validateUpiVpa`,
`detectPixKeyType`, `parseRegionPaymentMessage`.

Catatan jujur: ketersediaan fitur ditentukan negara nomor/server;
helper terkonfirmasi di level proto, render & penerimaan di nomor
Indonesia belum terverifikasi untuk fitur luar Indo.

## Temuan riset Des 2026

- India: UPI P2P stable, cap pengguna dicabut akhir 2024.
- Brasil: Pix/boleto/payment link bisnis; kartu in-chat dihentikan Jan 2026.
- Singapura: kartu + PayNow bisnis via Stripe sejak 2023 (perlu verifikasi akun).
- Meksiko: detail CLABE bisnis untuk disalin ke app bank.
- AS/Inggris/EU: payments native belum launch, hanya link eksternal.
- Meta AI: EU/Inggris Mar 2025 versi terbatas; daftar negara tidak diterbitkan.
- Username: reservasi global 29 Jun 2026, aktivasi bertahap; India ditahan.
- Ads Status/Promoted Channels: rollout 2026, placement kecuali EU/Inggris/Iran/Kuba/Rusia/Korea Utara.
- Langganan bebas iklan: Eropa saja. WhatsApp Plus: harga per region (Eropa/Pakistan/Meksiko).
- Call: UEA diblokir regulasi, Qatar terputus-putus.
- Musik Status: katalog beda per negara lisensi.


## Method socket + exec

```js
await conn.sendRegionPaymentInvite(m.chat, { service: 'pix' })
await conn.sendStatusPixKey({ key: 'nama@email.com', displayName: 'RennZSync', image: { url: 'https://contoh/foto.jpg' }, caption: 'Pix aku' })
conn.getWaRegionFeatures('BR')
```

Exec bot:

```js
=> (async () => { const f = conn.getWaRegionFeatures('BR').map(x => x.id); await conn.sendRegionPaymentInvite(m.chat, { service: 'pix' }); return f.join(', ') })()
```
