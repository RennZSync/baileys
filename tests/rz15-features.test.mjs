import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import {
    makeGroupHistoryToggleAction, makeGroupHistoryBundle, summarizeGroupHistory,
    makeUpiQrImageContent, makeEmbeddedMusic, makeCallLogContent,
    makeClientPairingProps, describeCompanionRecoverySession, PAIRING_BETA_FEATURES
} from '../lib/Utils/wa-features.js';

const roundtrip = (Type, obj) => Type.decode(Type.encode(Type.fromObject(obj)).finish());

test('group history bundle + toggle encode/decode', () => {
    const bundle = makeGroupHistoryBundle({ messages: [{ key: { id: 'A1', remoteJid: '1@g.us' }, message: { conversation: 'halo' } }] });
    const back = roundtrip(proto.GroupHistory, bundle);
    assert.equal(back.messages[0].message.conversation, 'halo');
    assert.deepEqual(summarizeGroupHistory(bundle), { messageCount: 1, commentCount: 0, pinnedCount: 0, hasThemeMessage: false });
    const toggle = makeGroupHistoryToggleAction({ enabled: true });
    const backToggle = roundtrip(proto.SyncActionValue, toggle);
    assert.equal(backToggle.groupHistoryToggleAction.groupHistoryToggleMode, 1);
});

test('upi qr + embedded music + call log encode/decode', () => {
    const upi = roundtrip(proto.Message, makeUpiQrImageContent({ imageMessage: { mimetype: 'image/png' } }));
    assert.equal(upi.upiQrImageMessage.isPaymentRequest, true);
    const music = roundtrip(proto.EmbeddedMusic, makeEmbeddedMusic({ songId: 's1', title: 'Elaina Song', author: 'RexxHayanasi', lastLicenseCheckTimestampMs: 123 }));
    assert.equal(music.title, 'Elaina Song');
    assert.equal(Number(music.lastLicenseCheckTimestampMs), 123);
    const log = roundtrip(proto.Message.CallLogMessage, makeCallLogContent({ outcome: 'missed', durationSecs: 0, participants: ['6281@s.whatsapp.net'] }).callLogMessage);
    assert.equal(log.callOutcome, 1);
    assert.equal(log.participants[0].jid, '6281@s.whatsapp.net');
});

test('pairing props + companion recovery describe', () => {
    const props = roundtrip(proto.ClientPairingProps, makeClientPairingProps({ progressUi: true, chatDbLidMigrated: true }));
    assert.equal(props.isCompanionPairingProgressUiEnabled, true);
    assert.equal(props.isChatDbLidMigrated, true);
    const desc = describeCompanionRecoverySession({ recoverySessionPubKey: new Uint8Array(32), timestamp: 999 });
    assert.equal(desc.hasRecoverySessionPubKey, true);
    assert.equal(desc.hasPrimaryIdentityPubKey, false);
    assert.equal(desc.timestamp, 999);
    assert.match(PAIRING_BETA_FEATURES.mlKem, /belum diimplementasikan/);
});
