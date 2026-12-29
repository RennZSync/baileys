import { type WASocket } from './baileys-types.js';
import type { RelayDialer, VoipHost } from './host.js';
export interface RelayCredential { ip: string; port: number; iceUfrag: string; icePwd?: string; }
export declare function normalizeRelayTe2<T>(node: T): T;
export declare function parseRelayCredentials(node: unknown, into?: Map<string, RelayCredential>): Map<string, RelayCredential>;
export declare function correctRelayEndpoint<T extends { ip: string; port: number; iceUfrag: string; icePwd: string }>(endpoint: T, credentials: Map<string, RelayCredential>): T;
export declare function applyLightweightOffer<T>(node: T, lightweightGroups?: Set<string>): T;
export declare function createVoipHost(sock: WASocket, dialRelay: RelayDialer): VoipHost;
/** Who sends the `<ack>` for a call stanza: Baileys' generic one, or the engine's typed one. */
export type CallStanzaAck = 'baileys' | 'handled';
/**
 * Forwards every `<call>` stanza to `onNode` as encoded bytes, in arrival order.
 *
 * On Baileys with `setCallStanzaHandler`, `onNode` decides the ack: resolve with `'handled'` when
 * the engine sends its own typed ack (through `VoipHost.sendNode`), anything else to let Baileys send
 * its generic one. A throw or rejection is reported and falls back to Baileys' ack. On older Baileys
 * the stanza is tapped from `CB:call`, Baileys always acks, and the decision is ignored.
 *
 * Returns a function that stops forwarding.
 */
export declare function tapCallStanzas(sock: WASocket, onNode: (encoded: Uint8Array) => CallStanzaAck | void | Promise<CallStanzaAck | void>): () => void;
