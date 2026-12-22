import type { RelayDialer } from '../host.js';
import { type RelayDialerOptions } from './connection.js';
export declare function createUdpDialer(options?: RelayDialerOptions): RelayDialer;
export declare function createHybridDialer(options?: RelayDialerOptions & { datachannelDialer: RelayDialer; forceUdp?: boolean | (() => boolean) }): RelayDialer;
