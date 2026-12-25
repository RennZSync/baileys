import { CHAT_THEME_PRESETS, CHAT_THEME_COLOR_PRESETS } from './rz20-timbun.js';
import { CHAT_THEME_2027_PRESETS } from './wa-beta.js';

const argb = (v) => {
    if (typeof v === 'number') return v >>> 0;
    const hex = String(v || '').replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(hex) && !/^[0-9a-f]{8}$/i.test(hex)) throw new TypeError('warna tema harus hex 6/8 digit atau angka ARGB');
    return (hex.length === 6 ? 0xff000000 | parseInt(hex, 16) : parseInt(hex, 16)) >>> 0;
};

export const resolveChatColorSchemeId = (name) => {
    const key = String(name || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
    if (!key) return null;
    return CHAT_THEME_PRESETS[key] || CHAT_THEME_2027_PRESETS[key] || null;
};

export const buildChatThemeSetting = (options = {}) => {
    const setting = { settingTimestampMs: options.settingTimestampMs ?? Date.now() };
    if (options.clearTheme || options.reset) {
        setting.clearTheme = true;
        return setting;
    }
    const scheme = options.colorSchemeId || resolveChatColorSchemeId(options.theme || options.preset || options.bubble);
    if (scheme) setting.colorSchemeId = scheme;
    else if (options.theme || options.preset || options.bubble) throw new TypeError(`preset tema tidak dikenal: ${options.theme || options.preset || options.bubble}`);
    const color = options.solidColor || options.color || CHAT_THEME_COLOR_PRESETS[String(options.wallpaperColor || '').toLowerCase()];
    if (options.customImage) {
        const c = options.customImage;
        setting.customImage = { directPath: c.directPath, mediaKey: c.mediaKey, fileEncSha256: c.fileEncSha256, fileSha256: c.fileSha256, dimLevel: c.dimLevel ?? 0 };
    } else if (options.stockImage) {
        setting.stockImage = typeof options.stockImage === 'string' ? { stockImageId: options.stockImage } : { ...options.stockImage };
    } else if (options.animatedWallpaper) {
        setting.animatedWallpaper = typeof options.animatedWallpaper === 'string' ? { animatedWallpaperId: options.animatedWallpaper } : { ...options.animatedWallpaper };
    } else if (color) {
        const light = argb(color.backgroundLightArgb ?? color.light ?? color);
        const dark = argb(color.backgroundDarkArgb ?? color.dark ?? color);
        setting.solidColor = { backgroundLightArgb: light, backgroundDarkArgb: dark, isDoodleEnabled: color.isDoodleEnabled ?? options.isDoodleEnabled ?? true };
        if (color.doodleLightArgb !== undefined) setting.solidColor.doodleLightArgb = argb(color.doodleLightArgb);
        if (color.doodleDarkArgb !== undefined) setting.solidColor.doodleDarkArgb = argb(color.doodleDarkArgb);
    } else if (options.defaultWallpaper) {
        setting.defaultWallpaper = { isDoodleEnabled: options.isDoodleEnabled ?? true };
    }
    if (!setting.colorSchemeId && !setting.solidColor && !setting.customImage && !setting.stockImage && !setting.animatedWallpaper && !setting.defaultWallpaper) {
        throw new TypeError('setThemeGroup butuh theme/preset bubble, color, customImage, atau reset');
    }
    return setting;
};

export const buildChatThemeMessage = (options = {}) => ({
    protocolMessage: { type: 34, chatThemeSetting: buildChatThemeSetting(options) }
});
