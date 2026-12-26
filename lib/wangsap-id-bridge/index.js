import { createPrivateKey, createPublicKey, diffieHellman } from 'node:crypto';
import { verifySignature as rustVerifySignature } from 'baileys-core';
export { md5, hkdf, LTHashAntiTampering, expandAppStateKeys, encodeNode, generateKeyPair, calculateSignature, generateSnapshotMac, generatePatchMac } from 'baileys-core';

const PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const SPKI_X = Buffer.from('302a300506032b656e032100', 'hex');
const raw = key => Buffer.from(key.length === 33 ? key.subarray(1) : key);

export const calculateAgreement = (publicKey, privateKey) => diffieHellman({
    privateKey: createPrivateKey({ key: Buffer.concat([PKCS8, Buffer.from(privateKey)]), format: 'der', type: 'pkcs8' }),
    publicKey: createPublicKey({ key: Buffer.concat([SPKI_X, raw(publicKey)]), format: 'der', type: 'spki' })
});

export const verifySignature = (publicKey, message, signature) => {
    if (!message || signature?.length !== 64) return false;
    try {
        return rustVerifySignature(publicKey, message, signature);
    }
    catch {
        return false;
    }
};
