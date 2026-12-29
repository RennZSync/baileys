import { createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, verify } from 'node:crypto';
import * as curveJs from 'libsignal/src/curve.js';
import { calculateSignature as rustSign, generateKeyPair as rustGenerateKeyPair, verifySignature as rustVerifySignature } from 'baileys-core';
export { md5, hkdf, LTHashAntiTampering, expandAppStateKeys, encodeNode, generateSnapshotMac, generatePatchMac } from 'baileys-core';
const P = 2n ** 255n - 19n;
const PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const SPKI_X = Buffer.from('302a300506032b656e032100', 'hex');
const SPKI_ED = Buffer.from('302a300506032b6570032100', 'hex');
const raw = key => Buffer.from(key.length === 33 ? key.subarray(1) : key);
const toLE = n => Buffer.from(n.toString(16).padStart(64, '0'), 'hex').reverse();
const modPow = (b, e) => {
    let r = 1n;
    for (; e > 0n; e >>= 1n, b = (b * b) % P) if (e & 1n) r = (r * b) % P;
    return r;
};
const privateKeyObject = privateKey => {
    const bytes = Buffer.from(privateKey || []);
    if (bytes.length !== 32)
        throw new Error('Invalid private key');
    return createPrivateKey({ key: Buffer.concat([PKCS8, bytes]), format: 'der', type: 'pkcs8' });
};
export const getPublicFromPrivateKey = privateKey => {
    const der = createPublicKey(privateKeyObject(privateKey)).export({ format: 'der', type: 'spki' });
    return Buffer.concat([Buffer.from([5]), der.subarray(der.length - 32)]);
};
export const generateKeyPair = () => {
    try {
        const { pubKey, privKey } = rustGenerateKeyPair();
        if (pubKey?.length === 33 && privKey?.length === 32)
            return { pubKey: Buffer.from(pubKey), privKey: Buffer.from(privKey) };
    }
    catch {}
    const { publicKey, privateKey } = generateKeyPairSync('x25519');
    const privKey = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
    const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
    return { pubKey: Buffer.concat([Buffer.from([5]), pub]), privKey: Buffer.from(privKey) };
};
export const calculateAgreement = (publicKey, privateKey) => {
    const pub = raw(publicKey || []);
    if (pub.length !== 32)
        throw new Error('Invalid public key');
    return diffieHellman({
        privateKey: privateKeyObject(privateKey),
        publicKey: createPublicKey({ key: Buffer.concat([SPKI_X, pub]), format: 'der', type: 'spki' })
    });
};
export const calculateSignature = (privateKey, message) => {
    if (!message?.length)
        throw new Error('Invalid message');
    const priv = Buffer.from(privateKey || []);
    if (priv.length !== 32)
        throw new Error('Invalid private key');
    try {
        const signature = Buffer.from(rustSign(priv, Buffer.from(message)));
        if (signature.length === 64)
            return signature;
    }
    catch {}
    return Buffer.from(curveJs.calculateSignature(priv, Buffer.from(message)));
};
export const verifySignature = (publicKey, message, signature) => {
    if (!message || signature?.length !== 64)
        return false;
    try {
        if (rustVerifySignature(publicKey, message, signature))
            return true;
    }
    catch {}
    try {
        const bytes = raw(publicKey);
        if (bytes.length !== 32)
            return false;
        bytes[31] &= 127;
        const u = BigInt('0x' + Buffer.from(bytes).reverse().toString('hex')) % P;
        const y = toLE((((u - 1n + P) % P) * modPow((u + 1n) % P, P - 2n)) % P);
        const sig = Buffer.from(signature);
        y[31] |= sig[63] & 128;
        sig[63] &= 127;
        const key = createPublicKey({ key: Buffer.concat([SPKI_ED, y]), format: 'der', type: 'spki' });
        return verify(null, message, key, sig);
    }
    catch {
        return false;
    }
};
