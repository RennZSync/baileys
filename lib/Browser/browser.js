/* Browser tuple punya @rennzsync/baileys sendiri. Modified by RennZSync & Lynna Ai. */
import { platform, release } from 'os';
import { proto } from '../../WAProto/index.js';

const HOST_OS = {
    aix: 'AIX',
    darwin: 'Mac OS',
    win32: 'Windows',
    android: 'Android',
    freebsd: 'FreeBSD',
    openbsd: 'OpenBSD',
    sunos: 'Solaris'
};
const KNOWN_VERSION = {
    Ubuntu: '22.04.4',
    'Mac OS': '14.4.1',
    Baileys: '6.5.0',
    Windows: '10.0.22631',
    Android: '14.0.0'
};
const clean = (value, pattern) => {
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    return pattern.test(text) ? text : undefined;
};
const cleanName = value => clean(value, /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/);
const cleanVersion = value => clean(value, /^[A-Za-z0-9][A-Za-z0-9 ._()+:-]{0,63}$/);

function tuple(osName, browserName, version) {
    const os = cleanName(osName);
    const name = cleanName(browserName);
    if (!os || !name) return undefined;
    if (version !== undefined && version !== null && !cleanVersion(version)) return undefined;
    const resolved = cleanVersion(version) || KNOWN_VERSION[os];
    return resolved ? [os, name, resolved] : undefined;
}

function hostTuple(browserName = 'Chrome') {
    const os = HOST_OS[platform()] || 'Ubuntu';
    return tuple(os, browserName, release())
        || tuple(os, 'Chrome', KNOWN_VERSION[os])
        || ['Ubuntu', 'Chrome', KNOWN_VERSION.Ubuntu];
}

const preset = os => (browserName = 'Chrome', version) =>
    tuple(os, browserName, version ?? KNOWN_VERSION[os]) || hostTuple();

export const Browsers = {
    ubuntu: preset('Ubuntu'),
    macOS: preset('Mac OS'),
    baileys: preset('Baileys'),
    windows: preset('Windows'),
    android: preset('Android'),
    appropriate: browserName => hostTuple(browserName)
};

const mentionsAndroid = value =>
    typeof value === 'string' && value.toLowerCase().includes('android');

export const isAndroidBrowser = browser =>
    Array.isArray(browser) && (mentionsAndroid(browser[0]) || mentionsAndroid(browser[1]));

export const sanitizeBrowser = browser => {
    if (Array.isArray(browser) && mentionsAndroid(browser[1]) && !mentionsAndroid(browser[0])) {
        const major = cleanVersion(browser[0]);
        const version = major
            ? `${major}.0.0`.split('.').slice(0, 3).join('.')
            : KNOWN_VERSION.Android;
        return ['Android', 'Chrome', version];
    }
    if (Array.isArray(browser) && browser.length >= 3) {
        const normalized = tuple(browser[0], browser[1], browser[2]);
        if (normalized) return normalized;
    }
    return hostTuple();
};

export const getPlatformId = browser => {
    const type = proto.DeviceProps.PlatformType[String(browser ?? '').toUpperCase()];
    return type ? type.toString() : '1';
};
