// Tipe permukaan publik @rennzsync/baileys (rz09).
// Deklarasi rinci MessageBuilder ada di lib/MessageBuilder/*.d.ts;
// sisanya longgar (any) mengikuti pola fork ini, supaya field "types"
// di package.json tidak menunjuk file yang hilang.
export * from './MessageBuilder/index.js';
export * from './MessageBuilder/extras.js';
export * from './MessageBuilder/metaai.js';
export * from './MessageBuilder/apk-typenames.js';
export * from './Utils/wa-features.js';
export * from './Features/galaxy-form.js';
export * from './Features/interactive.js';
export * from './Utils/addon-crypto.js';
export * from './Utils/album-motion.js';
export * from './Utils/a2ui.js';
export * from './Utils/wa-helpers-rz19.js';
export { Button } from './Utils/button.js';
export declare function makeWASocket(config?: any): any;
declare const _default: typeof makeWASocket;
export default _default;
