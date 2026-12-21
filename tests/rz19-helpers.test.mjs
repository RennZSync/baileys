import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import * as h from '../lib/Utils/wa-helpers-rz19.js';

const roundtrip = (content) =>
    proto.Message.decode(proto.Message.encode(proto.Message.create(content)).finish());
const syncRoundtrip = (value) =>
    proto.SyncActionValue.decode(proto.SyncActionValue.encode(proto.SyncActionValue.create(value)).finish());
const key = { remoteJid: '62812@s.whatsapp.net', fromMe: false, id: 'ABC123' };

test('export 30+ helper, kunci content persis proto, label eksperimental', () => {
    const fns = Object.values(h).filter((v) => typeof v === 'function');
    assert.ok(fns.length >= 30, `helper fungsi: ${fns.length}`);
    assert.equal(h.RZ19_MESSAGE_CONTENT_KEYS.length, 124);
    assert.ok(h.RZ19_MESSAGE_CONTENT_KEYS.includes('orderMessage'));
    assert.match(h.RZ19_HELPERS_EXPERIMENTAL, /belum terverifikasi/);
    assert.equal(h.default.makeOrderContent, h.makeOrderContent);
});

test('message type / unwrap / contextInfo / key', () => {
    const inner = {
        extendedTextMessage: {
            text: 'halo',
            contextInfo: h.makeRz19ContextInfo({
                mentionedJid: ['62812@s.whatsapp.net'],
                ...h.makeForwardedNewsletterContextInfo({
                    newsletterJid: '123@newsletter', newsletterName: 'RZ', serverMessageId: 42
                }),
                ...h.makeGroupMentionsContextInfo([{ groupJid: '120@g.us', groupSubject: 'Grup' }]),
                memberLabel: h.makeMemberLabel({ label: 'Admin', showAdminBadge: true })
            })
        }
    };
    const wrapped = h.makeFutureProofContent('ephemeralMessage', inner);
    assert.equal(h.getRz19MessageType(wrapped), 'ephemeralMessage');
    assert.equal(h.getRz19MessageType({ key, message: inner }), 'extendedTextMessage');
    assert.equal(h.unwrapRz19Message(wrapped).extendedTextMessage.text, 'halo');
    const ctx = h.extractRz19ContextInfo(wrapped);
    assert.deepEqual(ctx.mentionedJid, ['62812@s.whatsapp.net']);
    assert.equal(ctx.forwardedNewsletterMessageInfo.newsletterName, 'RZ');
    assert.equal(ctx.groupMentions[0].groupSubject, 'Grup');
    const decoded = roundtrip(inner);
    assert.equal(decoded.extendedTextMessage.contextInfo.memberLabel.label, 'Admin');
    assert.equal(
        decoded.extendedTextMessage.contextInfo.forwardedNewsletterMessageInfo.serverMessageId, 42);
    assert.deepEqual(h.normalizeRz19MessageKey(key), key);
    assert.throws(() => h.normalizeRz19MessageKey({ remoteJid: 'x' }), /key\.id/);
    assert.throws(() => h.makeFutureProofContent('bukanMessage', 'x'), /kind harus/);
});

test('externalAdReply + disappearingMode encode lewat contextInfo', () => {
    const content = {
        extendedTextMessage: {
            text: 'promo',
            contextInfo: {
                ...h.makeExternalAdReplyContextInfo({
                    title: 'Judul', body: 'Isi', sourceUrl: 'https://example.com', mediaType: 1
                }),
                disappearingMode: h.makeDisappearingModeSetting({ initiator: 1, initiatedByMe: true })
            }
        }
    };
    const decoded = roundtrip(content);
    assert.equal(decoded.extendedTextMessage.contextInfo.externalAdReply.title, 'Judul');
    assert.equal(decoded.extendedTextMessage.contextInfo.disappearingMode.initiatedByMe, true);
});

test('future-proof wrapper spesifik + placeholder/requestPhone/stickerSyncRmr encode', () => {
    for (const [make, field] of [
        [h.makeLottieStickerContent, 'lottieStickerMessage'],
        [h.makeLimitSharingContent, 'limitSharingMessage'],
        [h.makeAcp2SettingContent, 'acp2SettingMessage'],
        [h.makeBotPlatformRegistrationSuccessContent, 'botPlatformRegistrationSuccessMessage'],
        [h.makeGroupMentionedContent, 'groupMentionedMessage'],
        [h.makeEventCoverImageContent, 'eventCoverImage']
    ]) {
        assert.equal(roundtrip(make('isi'))[field].message.extendedTextMessage.text, 'isi');
    }
    assert.equal(
        roundtrip(h.makeNewsletterAdminProfileContent('profil', { version: 2 }))
            .newsletterAdminProfileMessageV2.message.extendedTextMessage.text, 'profil');
    assert.equal(roundtrip(h.makePlaceholderContent()).placeholderMessage.type, 0);
    assert.ok(roundtrip(h.makeRequestPhoneNumberContent({})).requestPhoneNumberMessage);
    const rmr = roundtrip(h.makeStickerSyncRmrContent({ filehash: ['abc'], rmrSource: 'test' }));
    assert.deepEqual(rmr.stickerSyncRmrMessage.filehash, ['abc']);
});

test('highlyStructured + deviceSent + protocol limitSharing encode, parse enc', () => {
    const hsm = roundtrip(h.makeHighlyStructuredContent({
        namespace: 'ns', elementName: 'hello_world', params: ['RennZ'], fallbackLg: 'id', fallbackLc: 'ID'
    }));
    assert.equal(hsm.highlyStructuredMessage.elementName, 'hello_world');
    assert.deepEqual(hsm.highlyStructuredMessage.params, ['RennZ']);
    const dev = roundtrip(h.makeDeviceSentContent({ destinationJid: '62812@s.whatsapp.net', message: 'hai' }));
    assert.equal(dev.deviceSentMessage.destinationJid, '62812@s.whatsapp.net');
    const ls = roundtrip(h.makeProtocolLimitSharingContent({ sharingLimited: true, initiatedByMe: true }));
    assert.equal(ls.protocolMessage.limitSharing.sharingLimited, true);
    assert.deepEqual(
        h.parseSecretEncryptedMessage({ secretEncryptedMessage: { secretEncType: 2, encPayload: new Uint8Array([1]) } }),
        { secretEncType: 2, hasEncPayload: true, hasEncIv: false });
    assert.equal(
        h.parseEncCommentMessage({ encCommentMessage: { targetMessageKey: key } }).targetMessageKey.id, 'ABC123');
    assert.equal(h.parseSecretEncryptedMessage({ conversation: 'x' }), undefined);
});

test('interactive carousel/shop/collection + nativeFlow params', () => {
    const card = { body: { text: 'Kartu 1' }, footer: { text: 'RZ' } };
    const carousel = roundtrip(h.makeInteractiveCarouselContent({ body: 'Pilih', cards: [card, card] }));
    assert.equal(carousel.interactiveMessage.carouselMessage.cards.length, 2);
    assert.equal(carousel.interactiveMessage.body.text, 'Pilih');
    const shop = roundtrip(h.makeShopStorefrontContent({ id: 'shop1', body: 'Toko' }));
    assert.equal(shop.interactiveMessage.shopStorefrontMessage.id, 'shop1');
    const col = roundtrip(h.makeCollectionInteractiveContent({ bizJid: '62812@s.whatsapp.net', id: 'col1' }));
    assert.equal(col.interactiveMessage.collectionMessage.id, 'col1');
    const btn = h.makeNativeFlowButtonParams('cta_url', { display_text: 'Buka', url: 'https://example.com' });
    assert.deepEqual(h.parseNativeFlowButtonParams(btn).params.display_text, 'Buka');
    assert.equal(h.validateNativeFlowButtons([btn], { allowedNames: ['cta_url'] }).valid, true);
    assert.equal(h.validateNativeFlowButtons([btn], { allowedNames: ['quick_reply'] }).valid, false);
    assert.equal(h.validateNativeFlowButtons([{ name: 'x', buttonParamsJson: '{rusak' }]).valid, false);
    assert.throws(() => h.makeInteractiveCarouselContent({ cards: [] }), /cards/);
});

test('payments: details/request/decline/cancel/send/invoice encode + parse', () => {
    assert.equal(h.toAmount1000(50000), 50000000);
    assert.equal(h.fromAmount1000(50000000), 50000);
    const details = h.makePaymentDetailsContent({
        amount: 50000, currency: 'idr', payeeName: 'RZ', transactionId: 'tx1', status: 1
    });
    const decodedDetails = roundtrip(details);
    assert.equal(Number(decodedDetails.paymentDetailsMessage.amount.value), 50000000);
    assert.deepEqual(h.parsePaymentDetailsContent(details), {
        amount: 50000, currencyCode: 'IDR', payeeName: 'RZ', transactionId: 'tx1', status: 1
    });
    const reqPay = roundtrip(h.makeRequestPaymentContent({
        amount: 25000, currency: 'IDR', note: 'patungan', requestFrom: '62812@s.whatsapp.net'
    }));
    assert.equal(Number(reqPay.requestPaymentMessage.amount1000), 25000000);
    assert.equal(reqPay.requestPaymentMessage.noteMessage.extendedTextMessage.text, 'patungan');
    assert.equal(roundtrip(h.makeDeclinePaymentRequestContent({ key }))
        .declinePaymentRequestMessage.key.id, 'ABC123');
    assert.equal(roundtrip(h.makeCancelPaymentRequestContent({ key }))
        .cancelPaymentRequestMessage.key.id, 'ABC123');
    const send = roundtrip(h.makeSendPaymentContent({
        note: 'makasih', requestMessageKey: key, gift: { version: 1, look: 'classic' }
    }));
    assert.equal(send.sendPaymentMessage.gift.look, 'classic');
    const invoice = roundtrip(h.makeInvoiceContent({
        token: 'inv-token', note: 'tagihan', attachmentType: 1, attachmentMimetype: 'application/pdf'
    }));
    assert.equal(invoice.invoiceMessage.token, 'inv-token');
    assert.throws(() => h.makeRequestPaymentContent({ amount: -1 }), /negatif/);
    assert.throws(() => h.makePaymentDetailsContent({ amount: 1, currency: 'RUPIAH' }), /ISO 4217/);
});

test('order encode + parse, group invite, newsletter V2, status link metadata', () => {
    const order = h.makeOrderContent({
        orderId: 'ord1', itemCount: 2, orderTitle: 'Pesanan', sellerJid: '62812@s.whatsapp.net',
        totalAmount: 75000, currency: 'IDR'
    });
    const decoded = roundtrip(order);
    assert.equal(Number(decoded.orderMessage.totalAmount1000), 75000000);
    const parsed = h.parseOrderContent(order);
    assert.equal(parsed.totalAmount, 75000);
    assert.equal(parsed.statusName, 'INQUIRY');
    assert.equal(parsed.surfaceName, 'CATALOG');
    const invite = roundtrip(h.makeGroupInviteContent({
        groupJid: '120@g.us', inviteCode: 'Kode123', groupName: 'Komunitas', groupType: 1
    }));
    assert.equal(invite.groupInviteMessage.groupType, 1);
    assert.equal(invite.groupInviteMessage.inviteCode, 'Kode123');
    assert.equal(roundtrip(h.makeNewsletterFollowerInviteV2Content({
        newsletterJid: '123@newsletter', newsletterName: 'RZ'
    })).newsletterFollowerInviteMessageV2.newsletterName, 'RZ');
    assert.equal(roundtrip(h.makeStatusLinkPreviewMetadataContent({ style: 2 }))
        .statusLinkPreviewMetadata.style, 2);
});

test('group participants + classify JID', () => {
    const summary = h.summarizeGroupParticipants([
        { userJid: '1@s.whatsapp.net', rank: 2 },
        { userJid: '2@s.whatsapp.net', rank: 1 },
        { userJid: '3@s.whatsapp.net', rank: 0 },
        { userJid: '4@s.whatsapp.net' }
    ]);
    assert.equal(summary.total, 4);
    assert.equal(summary.adminCount, 2);
    assert.deepEqual(summary.superAdmins, ['1@s.whatsapp.net']);
    assert.equal(h.classifyWaJid('62812:3@s.whatsapp.net').kind, 'pn');
    assert.equal(h.classifyWaJid('62812:3@s.whatsapp.net').device, '3');
    assert.equal(h.classifyWaJid('123@lid').kind, 'lid');
    assert.equal(h.classifyWaJid('120@g.us').kind, 'group');
    assert.equal(h.classifyWaJid('123@newsletter').kind, 'newsletter');
    assert.equal(h.classifyWaJid('status@broadcast').kind, 'status');
    assert.equal(h.classifyWaJid('bukan-jid').kind, 'invalid');
});

test('location/contact/media annotation/poll snapshot/event times', () => {
    assert.equal(h.validateCoordinates(-6.2, 106.8).valid, true);
    assert.equal(h.validateCoordinates(91, 0).valid, false);
    const dist = h.haversineMeters([-6.2, 106.8], [-6.3, 106.9]);
    assert.ok(dist > 10000 && dist < 20000, `jarak ${dist}`);
    const live = roundtrip(h.makeRawLiveLocationContent({
        latitude: -6.2, longitude: 106.8, caption: 'jalan', sequenceNumber: 3, timeOffset: 10
    }));
    assert.equal(Number(live.liveLocationMessage.sequenceNumber), 3);
    assert.throws(() => h.makeRawLiveLocationContent({ latitude: 999, longitude: 0 }), /latitude/);
    const upd = roundtrip(h.makeRequestLocationUpdateContent({ key, senderTimestampMs: 1700000000000 }));
    assert.equal(upd.requestLocationUpdateMessage.key.id, 'ABC123');

    const contact = h.makeRawContactContent({ name: 'RennZ', phone: '+62 812-3456', org: 'RZ' });
    assert.equal(roundtrip(contact).contactMessage.displayName, 'RennZ');
    const parsedVcard = h.parseVCard(contact.contactMessage.vcard);
    assert.equal(parsedVcard.displayName, 'RennZ');
    assert.equal(parsedVcard.phones[0].jid, '628123456@s.whatsapp.net');
    const array = roundtrip(h.makeContactsArrayContent({
        contacts: [{ name: 'A', phone: '6281' }, { name: 'B', phone: '6282' }]
    }));
    assert.equal(array.contactsArrayMessage.contacts.length, 2);

    assert.deepEqual(
        h.validateUploadedMediaMessage({ directPath: '/v/x', mimetype: 'image/jpeg' }, 'image'),
        { valid: false, missing: ['mediaKey', 'fileSha256'], kind: 'image' });
    assert.equal(h.validateUploadedMediaMessage({
        imageMessage: {
            directPath: '/v/x', mediaKey: new Uint8Array([1]),
            fileSha256: new Uint8Array([2]), mimetype: 'image/jpeg'
        }
    }, 'image').valid, true);

    const annotation = h.makeInteractiveAnnotation({
        polygonVertices: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
        tapAction: { title: 'Buka', url: 'https://example.com' },
        location: { latitude: -6.2, longitude: 106.8, name: 'Jakarta' }
    });
    const img = roundtrip({ imageMessage: { mimetype: 'image/jpeg', annotations: [annotation] } });
    assert.equal(img.imageMessage.annotations[0].tapAction.tapUrl, 'https://example.com');
    assert.equal(img.imageMessage.annotations[0].polygonVertices.length, 2);

    const snap = h.makePollResultSnapshotContent({
        name: 'Pilih', votes: [{ name: 'A', count: 3 }, { name: 'B', count: 1 }], version: 3
    });
    assert.equal(roundtrip(snap).pollResultSnapshotMessageV3.pollVotes.length, 2);
    const summary = h.summarizePollResultSnapshot(snap);
    assert.equal(summary.total, 4);
    assert.deepEqual(summary.winners, ['A']);
    assert.equal(summary.options[0].percent, 75);

    assert.equal(h.validateEventTimes({ startTime: 1700000000, endTime: 1700003600 }).valid, true);
    assert.equal(h.validateEventTimes({ startTime: 1700003600, endTime: 1700000000 }).valid, false);
});

test('sync action privacy/profile/chat encode SyncActionValue', () => {
    const privacy = syncRoundtrip(h.makeStatusPrivacyAction({
        mode: 'ALLOW_LIST', userJid: ['62812@s.whatsapp.net'],
        customLists: [{ listId: 'l1', name: 'Dekat', emoji: '⭐', isSelected: true }]
    }));
    assert.equal(privacy.statusPrivacy.mode, 0);
    assert.equal(privacy.statusPrivacy.customLists[0].name, 'Dekat');
    assert.throws(() => h.makeStatusPrivacyAction({ mode: 'SEMUA' }), /mode harus/);

    const cases = [
        [h.makeUserStatusMuteAction({ muted: true }), 'userStatusMuteAction', 'muted', true],
        [h.makeRelayAllCallsAction({ isEnabled: false }), 'privacySettingRelayAllCalls', 'isEnabled', false],
        [h.makeLockChatAction({ locked: true }), 'lockChatAction', 'locked', true],
        [h.makeThreadPinAction({ pinned: true }), 'threadPinAction', 'pinned', true],
        [h.makeBubbleLockMessageAction({ locked: false }), 'bubbleLockMessageAction', 'locked', false],
        [h.makeLocaleSettingAction({ locale: 'id_ID' }), 'localeSetting', 'locale', 'id_ID'],
        [h.makeTimeFormatAction({ twentyFourHour: true }), 'timeFormatAction', 'isTwentyFourHourFormatEnabled', true],
        [h.makeAiThreadRenameAction({ title: 'Baru' }), 'aiThreadRenameAction', 'newTitle', 'Baru'],
        [h.makeCommunityNestingStateAction({ nestingState: 1 }), 'communityNestingStateAction', 'nestingState', 1]
    ];
    for (const [value, field, prop, expected] of cases) {
        assert.equal(syncRoundtrip(value)[field][prop], expected, field);
    }

    assert.equal(syncRoundtrip(h.makeFavoritesAction({ ids: ['62812@s.whatsapp.net'] }))
        .favoritesAction.favorites[0].id, '62812@s.whatsapp.net');
    assert.equal(syncRoundtrip(h.makeNoteEditAction({ chatJid: '62812@s.whatsapp.net', content: 'catatan' }))
        .noteEditAction.unstructuredContent, 'catatan');
    const unarchive = syncRoundtrip(h.makeUnarchiveChatsSettingAction({ unarchiveChats: true, unarchiveChannels: false }));
    assert.equal(unarchive.unarchiveChatsSetting.unarchiveChats, true);
    assert.equal(syncRoundtrip(h.makeRecentEmojiWeightsAction({ weights: [{ emoji: '🔥', weight: 2 }] }))
        .recentEmojiWeightsAction.weights[0].emoji, '🔥');
    assert.ok(syncRoundtrip(h.makeRemoveRecentStickerAction({ lastStickerSentTs: 1700000000000 }))
        .removeRecentStickerAction);
    assert.equal(syncRoundtrip(h.makeLidContactAction({ fullName: 'RennZ', username: 'rennz' }))
        .lidContactAction.username, 'rennz');
    assert.equal(syncRoundtrip(h.makeOutContactAction({ fullName: 'Teman' }))
        .outContactAction.fullName, 'Teman');
    assert.equal(syncRoundtrip(h.makeNewsletterSavedInterestsAction({ interests: ['tech', 'musik'] }))
        .newsletterSavedInterestsAction.newsletterSavedInterests, 'tech,musik');
    assert.equal(syncRoundtrip(h.makeCustomerDataAction({ chatJid: '62812@s.whatsapp.net', email: 'a@b.id' }))
        .customerDataAction.email, 'a@b.id');

    const settings = h.makeSettingsSyncAction({ language: 'id', appTheme: 1, fieldKarang: 'buang' });
    assert.deepEqual(settings, { settingsSyncAction: { language: 'id', appTheme: 1 } });
    assert.equal(syncRoundtrip(settings).settingsSyncAction.language, 'id');
    assert.throws(() => h.makeSettingsSyncAction({ fieldKarang: 1 }), /minimal satu/);
    assert.throws(() => h.makeLocaleSettingAction({ locale: 'bahasa indonesia' }), /locale/);

    const wallpaper = proto.WallpaperSettings.decode(
        proto.WallpaperSettings.encode(proto.WallpaperSettings.create(
            h.makeWallpaperSettings({ filename: 'bg.jpg', opacity: 0.5, isGenAi: true }))).finish());
    assert.equal(wallpaper.filename, 'bg.jpg');
});

test('sendRz19Content wrapper tipis (mock, tanpa network)', async () => {
    const calls = [];
    const sock = { sendMessage: async (jid, content, options) => { calls.push([jid, content, options]); return { key: { id: 'x' } }; } };
    const content = h.makeOrderContent({ orderId: 'ord1' });
    await h.sendRz19Content(sock, '62812@s.whatsapp.net', content, { quoted: { key } });
    assert.equal(calls[0][0], '62812@s.whatsapp.net');
    assert.equal(calls[0][1], content);
    await assert.rejects(() => h.sendRz19Content({}, 'x', content), /sendMessage/);
});
