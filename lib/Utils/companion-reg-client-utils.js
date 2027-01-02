/* Adapted from elaina-baileys by RexxHayanasi (MIT): https://github.com/rexxzyid/elaina-baileys */
import { proto } from '../../WAProto/index.js';
import { isAndroidBrowser } from '../Browser/index.js';
export var CompanionWebClientType;
(function (CompanionWebClientType) {
    CompanionWebClientType[CompanionWebClientType["UNKNOWN"] = 0] = "UNKNOWN";
    CompanionWebClientType[CompanionWebClientType["CHROME"] = 1] = "CHROME";
    CompanionWebClientType[CompanionWebClientType["EDGE"] = 2] = "EDGE";
    CompanionWebClientType[CompanionWebClientType["FIREFOX"] = 3] = "FIREFOX";
    CompanionWebClientType[CompanionWebClientType["IE"] = 4] = "IE";
    CompanionWebClientType[CompanionWebClientType["OPERA"] = 5] = "OPERA";
    CompanionWebClientType[CompanionWebClientType["SAFARI"] = 6] = "SAFARI";
    CompanionWebClientType[CompanionWebClientType["ELECTRON"] = 7] = "ELECTRON";
    CompanionWebClientType[CompanionWebClientType["UWP"] = 8] = "UWP";
    CompanionWebClientType[CompanionWebClientType["OTHER_WEB_CLIENT"] = 9] = "OTHER_WEB_CLIENT";
})(CompanionWebClientType || (CompanionWebClientType = {}));
const BROWSER_NAME_MAP = Object.assign(Object.create(null), {
    chrome: CompanionWebClientType.CHROME,
    edge: CompanionWebClientType.EDGE,
    firefox: CompanionWebClientType.FIREFOX,
    ie: CompanionWebClientType.IE,
    opera: CompanionWebClientType.OPERA,
    safari: CompanionWebClientType.SAFARI,
    electron: CompanionWebClientType.ELECTRON,
    desktop: CompanionWebClientType.ELECTRON
});
export const getCompanionWebClientType = (browser) => {
    const [os, browserName] = Array.isArray(browser) ? browser : [];
    const name = typeof browserName === 'string' ? browserName.toLowerCase() : '';
    if (name === 'desktop') {
        return os === 'Windows' ? CompanionWebClientType.UWP : CompanionWebClientType.ELECTRON;
    }
    return BROWSER_NAME_MAP[name] || CompanionWebClientType.OTHER_WEB_CLIENT;
};
export const getCompanionPlatformId = (browser) => getCompanionWebClientType(browser).toString();
const PAIRING_CODE_OS = ['Mac OS', 'Windows', 'Ubuntu', 'Android'];
export const getPairingCodePlatform = (browser) => {
    const [os, browserName, version] = Array.isArray(browser) ? browser : [];
    if (isAndroidBrowser(browser)) {
        return { id: getCompanionPlatformId(browser), display: `${browserName && !browserName.toLowerCase().includes('android') ? browserName : 'Chrome'} (Android)` };
    }
    const known = typeof browserName === 'string' &&
        Object.prototype.hasOwnProperty.call(BROWSER_NAME_MAP, browserName.toLowerCase());
    const name = known ? browserName : 'Chrome';
    const knownOs = PAIRING_CODE_OS.includes(os) ? os : 'Mac OS';
    return { id: getCompanionPlatformId([knownOs, name, version]), display: `${name} (${knownOs})` };
};
export const buildPairingQRData = (ref, noiseKeyB64, identityKeyB64, advB64, browser) => {
    return 'https://wa.me/settings/linked_devices#' +
        [ref, noiseKeyB64, identityKeyB64, advB64, getCompanionPlatformId(browser)].join(',');
};
export const getPlatformType = (platform) => {
    const platformUpper = String(platform ?? '').toUpperCase();
    if (platformUpper === 'WINDOWS' || platformUpper === 'DESKTOP') {
        return proto.DeviceProps.PlatformType.DESKTOP;
    }
    if (platformUpper === 'ANDROID') {
        return proto.DeviceProps.PlatformType.ANDROID_PHONE;
    }
    return proto.DeviceProps.PlatformType[platformUpper] || proto.DeviceProps.PlatformType.CHROME;
};
