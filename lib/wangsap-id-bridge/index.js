// @rennzsync/wangsap-id-bridge: modul lokal. X25519 & verifikasi XEdDSA memakai node:crypto (native).
import { createPrivateKey, createPublicKey, diffieHellman, verify } from 'node:crypto';
export { md5, hkdf, LTHashAntiTampering, expandAppStateKeys } from 'whatsapp-rust-bridge';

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

export const calculateAgreement = (publicKey, privateKey) => diffieHellman({
    privateKey: createPrivateKey({ key: Buffer.concat([PKCS8, Buffer.from(privateKey)]), format: 'der', type: 'pkcs8' }),
    publicKey: createPublicKey({ key: Buffer.concat([SPKI_X, raw(publicKey)]), format: 'der', type: 'spki' })
});

export const verifySignature = (publicKey, message, signature) => {
    if (!message || signature?.length !== 64) return false;
    const bytes = raw(publicKey);
    bytes[31] &= 127;
    const u = BigInt('0x' + Buffer.from(bytes).reverse().toString('hex')) % P;
    // Montgomery u -> Edwards y = (u - 1) / (u + 1)
    const y = toLE((((u - 1n + P) % P) * modPow((u + 1n) % P, P - 2n)) % P);
    const sig = Buffer.from(signature);
    y[31] |= sig[63] & 128;
    sig[63] &= 127;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED, y]), format: 'der', type: 'spki' });
    return verify(null, message, key, sig);
};
