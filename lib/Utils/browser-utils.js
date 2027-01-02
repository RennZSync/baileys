/* Adapted from elaina-baileys by RexxHayanasi (MIT): https://github.com/rexxzyid/elaina-baileys */
import { platform, release } from 'os';
import { proto } from '../../WAProto/index.js';
const PLATFORM_MAP = Object.assign(Object.create(null), {
    aix: 'AIX',
    darwin: 'Mac OS',
    win32: 'Windows',
    android: 'Android',
    freebsd: 'FreeBSD',
    openbsd: 'OpenBSD',
    sunos: 'Solaris',
    linux: undefined,
    haiku: undefined,
    cygwin: undefined,
    netbsd: undefined
});
const DEFAULT_BROWSER = 'Chrome';
const BROWSER_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/;
const BROWSER_VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9 ._()+:-]{0,63}$/;
const DEFAULT_VERSIONS = Object.assign(Object.create(null), {
    Ubuntu: '22.04.4',
    'Mac OS': '14.4.1',
    Baileys: '6.5.0',
    Windows: '10.0.22631',
    Android: '14.0.0'
});
const FALLBACK_TUPLE = ['Ubuntu', DEFAULT_BROWSER, DEFAULT_VERSIONS.Ubuntu];
const normalizeBrowser = browser => {
    const value = typeof browser === 'string' ? browser.trim() : '';
    return BROWSER_NAME_RE.test(value) ? value : undefined;
};
const normalizeVersion = version => {
    const value = typeof version === 'string' ? version.trim() : '';
    return BROWSER_VERSION_RE.test(value) ? value : undefined;
};
const makeBrowserTuple = (os, browser, version) => {
    const name = normalizeBrowser(browser);
    if (!name || typeof os !== 'string' || !os.trim()) {
        return undefined;
    }
    const explicitVersion = normalizeVersion(version);
    if (version !== undefined && version !== null && !explicitVersion) {
        return undefined;
    }
    const safeVersion = explicitVersion || DEFAULT_VERSIONS[os];
    return safeVersion ? [os, name, safeVersion] : undefined;
};
const appropriateBrowser = (browser = DEFAULT_BROWSER) => {
    const os = PLATFORM_MAP[platform()] || 'Ubuntu';
    return makeBrowserTuple(os, browser, release()) ||
        makeBrowserTuple(os, DEFAULT_BROWSER, DEFAULT_VERSIONS[os]) ||
        FALLBACK_TUPLE;
};
export const isAndroidBrowser = (browser) => Array.isArray(browser) &&
    [browser[0], browser[1]].some(value => typeof value === 'string' && value.toLowerCase().includes('android'));
export const Browsers = {
    ubuntu: (browser = DEFAULT_BROWSER, version) => makeBrowserTuple('Ubuntu', browser, version ?? DEFAULT_VERSIONS.Ubuntu) || appropriateBrowser(),
    macOS: (browser = DEFAULT_BROWSER, version) => makeBrowserTuple('Mac OS', browser, version ?? DEFAULT_VERSIONS['Mac OS']) || appropriateBrowser(),
    baileys: (browser = DEFAULT_BROWSER, version) => makeBrowserTuple('Baileys', browser, version ?? DEFAULT_VERSIONS.Baileys) || appropriateBrowser(),
    windows: (browser = DEFAULT_BROWSER, version) => makeBrowserTuple('Windows', browser, version ?? DEFAULT_VERSIONS.Windows) || appropriateBrowser(),
    android: (browser = DEFAULT_BROWSER, version) => makeBrowserTuple('Android', browser, version ?? DEFAULT_VERSIONS.Android) || appropriateBrowser(),
    appropriate: browser => appropriateBrowser(browser)
};
export const sanitizeBrowser = browser => {
    if (Array.isArray(browser) && typeof browser[1] === 'string' && browser[1].toLowerCase().includes('android') &&
        !(typeof browser[0] === 'string' && browser[0].toLowerCase().includes('android'))) {
        const osVersion = normalizeVersion(browser[0]);
        return ['Android', DEFAULT_BROWSER, osVersion ? `${osVersion}.0.0`.replace(/(\.\d+){3,}$/, match => match.split('.').slice(0, 3).join('.')) : DEFAULT_VERSIONS.Android];
    }
    if (Array.isArray(browser) && browser.length >= 3) {
        const os = typeof browser[0] === 'string' && browser[0].trim() ? browser[0].trim() : undefined;
        const tuple = makeBrowserTuple(os, browser[1], browser[2]);
        if (tuple) {
            return tuple;
        }
    }
    return appropriateBrowser(DEFAULT_BROWSER);
};
export const getPlatformId = (browser) => {
    const platformType = proto.DeviceProps.PlatformType[String(browser ?? '').toUpperCase()];
    return platformType ? platformType.toString() : '1';
};
