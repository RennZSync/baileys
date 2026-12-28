import { CHAT_THEME_PRESETS, CHAT_THEME_COLOR_PRESETS, CHAT_ANIMATED_WALLPAPER_PRESETS } from './rz20-timbun.js';
import { resolveChatTheme2027Preset } from './wa-beta.js';

const argb = (v) => {
    if (typeof v === 'number') return v >>> 0;
    const hex = String(v || '').replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(hex) && !/^[0-9a-f]{8}$/i.test(hex)) throw new TypeError('warna tema harus nama warna, hex 6/8 digit, atau angka ARGB');
    return (hex.length === 6 ? 0xff000000 | parseInt(hex, 16) : parseInt(hex, 16)) >>> 0;
};
const norm = (v) => String(v || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
const NAMED = { ...CHAT_THEME_COLOR_PRESETS, 'biru-langit': '#87ceeb', 'biru-tua': '#00008b', dongker: '#000080', navy: '#1b263b', nila: '#4b0082', indigo: '#4b0082', toska: '#40e0d0', teal: '#008080', lavender: '#e6e6fa', cokelat: '#8b4513', krem: '#fffdd0', emas: '#ffd700', abu: '#808080', 'abu-abu': '#808080' };
const colorOf = (v) => typeof v === 'string' && NAMED[norm(v)] ? NAMED[norm(v)] : v;
const shade = (v, f) => {
    const n = argb(colorOf(v));
    const c = (x) => Math.max(0, Math.min(255, Math.round(f < 1 ? x * f : x + (255 - x) * (f - 1))));
    return (0xff000000 | c(n >> 16 & 255) << 16 | c(n >> 8 & 255) << 8 | c(n & 255)) >>> 0;
};
const BUBBLE_NAMES = {
    biru: 'royal-blue', 'biru-royal': 'royal-blue', 'biru-langit': 'sky-blue', 'biru-muda': 'sky-blue', 'biru-tua': 'dark-cerulean', dongker: 'dark-cerulean', navy: 'dark-cerulean', 'biru-default': 'default-blue', nila: 'pearl-indigo', indigo: 'pearl-indigo', ungu: 'tyrian-purple', pink: 'pink', 'merah-muda': 'pink', merah: 'red', hijau: 'emerald', 'hijau-wa': 'whatsapp-green', toska: 'merino-teal', teal: 'merino-teal', oren: 'sunset-orange', jingga: 'sunrise-orange', kuning: 'warm-yellow', lemon: 'lemon', lime: 'lime', cokelat: 'brown', krem: 'cream', hitam: 'dune-mono', abu: 'dune-mono', 'abu-abu': 'dune-mono', putih: 'default', plum: 'persian-plum', 'hijau-arang': 'charcoal-green'
};
const FAMILY_HEX = { 'royal-blue': '#2456c8', 'sky-blue': '#87ceeb', 'default-blue': '#3b82c4', 'dark-cerulean': '#0b4f6c', 'pearl-indigo': '#5b5bd6', 'tyrian-purple': '#7b2d8b', pink: '#ff69b4', red: '#e74c3c', emerald: '#2ecc71', 'whatsapp-green': '#25d366', 'merino-teal': '#128c7e', 'sunset-orange': '#e67e22', 'sunrise-orange': '#ff8c42', 'warm-yellow': '#f1c40f', lemon: '#fde910', lime: '#a3e635', brown: '#8b4513', cream: '#f3ead8', 'dune-mono': '#6b6259', 'persian-plum': '#701c45', 'charcoal-green': '#2f4f3e' };
const nearestBubble = (v) => {
    const n = argb(colorOf(v)), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    let best = 'royal-blue', dist = Infinity;
    for (const [family, hex] of Object.entries(FAMILY_HEX)) {
        const m = argb(hex), d = (r - (m >> 16 & 255)) ** 2 + (g - (m >> 8 & 255)) ** 2 + (b - (m & 255)) ** 2;
        if (d < dist) { dist = d; best = family; }
    }
    return best;
};
export const resolveChatColorSchemeId = (name, mode) => {
    let key = norm(name);
    if (!key) return null;
    if (BUBBLE_NAMES[key]) key = BUBBLE_NAMES[key];
    else if (/^#?[0-9a-f]{6}$/i.test(key)) key = nearestBubble(key);
    let variant = '';
    for (const [suffix, tag] of [['-tonal-minimal', '@Tonal@Minimal'], ['-tonal', '@Tonal'], ['-minimal', '@Minimal']]) {
        if (key.endsWith(suffix)) { variant = tag; key = key.slice(0, -suffix.length); break; }
    }
    const base = CHAT_THEME_PRESETS[key];
    if (!base) return null;
    if (!variant && mode) variant = mode === 'gelap' ? '@Tonal' : '@Minimal';
    return base.includes('@') ? base : base + variant;
};
const modeOf = (options) => {
    const raw = norm(options.mode || options.tampilan || '');
    if (['gelap', 'dark', 'malam'].includes(raw)) return 'gelap';
    if (['terang', 'light', 'siang'].includes(raw)) return 'terang';
    const text = norm(options.text || options.tulisan || options.textColor || '');
    if (['putih', 'terang', 'white'].includes(text)) return 'gelap';
    if (['hitam', 'gelap', 'black'].includes(text)) return 'terang';
    return null;
};
const STOCK = ['sunset', 'copper_blue', 'neon_dusk', 'fresh_rose', 'orange', 'morning', 'peach', 'bloom', 'dusk', 'laser', 'violet', 'leak', 'lilac', 'night', 'space', 'blue_gray', 'muk', 'late_night'];
export const buildChatThemeSetting = (options = {}) => {
    const setting = { settingTimestampMs: options.settingTimestampMs ?? Date.now() };
    if (options.clearTheme || options.reset) {
        setting.clearTheme = true;
        return setting;
    }
    const mode = modeOf(options);
    const bubbleInput = options.theme || options.preset || options.bubble || options.bubbleColor || options.warnaBubble;
    const scheme = options.colorSchemeId || resolveChatColorSchemeId(bubbleInput, mode);
    if (scheme) setting.colorSchemeId = scheme;
    else if (bubbleInput && !resolveChatTheme2027Preset(bubbleInput)) throw new TypeError(`preset tema tidak dikenal: ${bubbleInput}`);
    const live = options.live ?? options.animated;
    const animated = options.animatedWallpaper || (live ? (live === true ? 'aurora' : live) : null);
    const stock = options.stockImage || options.stock || resolveChatTheme2027Preset(bubbleInput);
    const color = options.solidColor || options.color || options.warna || CHAT_THEME_COLOR_PRESETS[norm(options.wallpaperColor || '')];
    if (options.customImage) {
        const c = options.customImage;
        setting.customImage = { directPath: c.directPath, mediaKey: c.mediaKey, fileEncSha256: c.fileEncSha256, fileSha256: c.fileSha256, dimLevel: c.dimLevel ?? options.dim ?? 0 };
    } else if (animated) {
        const id = typeof animated === 'string' ? (CHAT_ANIMATED_WALLPAPER_PRESETS[norm(animated)] || animated) : animated.animatedWallpaperId || animated.id;
        setting.animatedWallpaper = { animatedWallpaperId: id, dimLevel: (typeof animated === 'object' ? animated.dimLevel ?? animated.dim : undefined) ?? options.dim ?? 0 };
    } else if (stock) {
        const raw = typeof stock === 'string' ? stock : stock.stockImageId || stock.id;
        const name = String(raw).toLowerCase().replace(/-/g, '_');
        setting.stockImage = { stockImageId: STOCK.includes(name) ? `wallpaper_${name}_001` : raw, dimLevel: (typeof stock === 'object' ? stock.dimLevel ?? stock.dim : undefined) ?? options.dim ?? 0 };
    } else if (color) {
        const explicit = typeof color === 'object';
        const base = explicit ? color : { light: color, dark: color };
        let light = argb(colorOf(base.backgroundLightArgb ?? base.light ?? base.terang ?? color));
        let dark = argb(colorOf(base.backgroundDarkArgb ?? base.dark ?? base.gelap ?? color));
        if (mode === 'gelap' && (!explicit || (base.backgroundDarkArgb === undefined && base.dark === undefined && base.gelap === undefined))) dark = shade(base.light ?? color, 0.35);
        if (mode === 'terang' && (!explicit || (base.backgroundLightArgb === undefined && base.light === undefined && base.terang === undefined))) light = shade(base.dark ?? color, 1.65);
        setting.solidColor = { backgroundLightArgb: light, backgroundDarkArgb: dark, isDoodleEnabled: base.isDoodleEnabled ?? options.doodle ?? options.isDoodleEnabled ?? true };
        const doodle = options.doodleColor || base.doodleColor;
        if (doodle) {
            setting.solidColor.doodleLightArgb = argb(colorOf(typeof doodle === 'object' ? doodle.light ?? doodle.terang ?? doodle : doodle));
            setting.solidColor.doodleDarkArgb = argb(colorOf(typeof doodle === 'object' ? doodle.dark ?? doodle.gelap ?? doodle : doodle));
        }
        if (base.doodleLightArgb !== undefined) setting.solidColor.doodleLightArgb = argb(colorOf(base.doodleLightArgb));
        if (base.doodleDarkArgb !== undefined) setting.solidColor.doodleDarkArgb = argb(colorOf(base.doodleDarkArgb));
    } else if (options.defaultWallpaper) {
        setting.defaultWallpaper = { isDoodleEnabled: options.doodle ?? options.isDoodleEnabled ?? true };
    }
    if (!setting.colorSchemeId && !setting.solidColor && !setting.customImage && !setting.stockImage && !setting.animatedWallpaper && !setting.defaultWallpaper) {
        throw new TypeError('setThemeGroup butuh bubble/theme, warna, live/animated, stock, customImage, atau reset');
    }
    return setting;
};

export const buildChatThemeMessage = (options = {}) => ({
    protocolMessage: { type: 34, chatThemeSetting: buildChatThemeSetting(options) }
});
