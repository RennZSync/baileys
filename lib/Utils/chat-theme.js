/* Chat theme/wallpaper adapted from elaina-baileys by RexxHayanasi (MIT), https://github.com/rexxzyid/elaina-baileys, @rexxhayanasidev/elaina-baileys. */
import { Boom } from '@hapi/boom';
import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { CHAT_THEME_PRESETS, CHAT_BUBBLE_PRESETS, CHAT_THEME_COLOR_PRESETS, CHAT_ANIMATED_WALLPAPER_PRESETS } from './rz20-timbun.js';
import { resolveChatTheme2027Preset } from './wa-beta.js';
import { encryptedStream, FFMPEG_VIDEO_FORMATS, getStream, toBuffer } from './messages-media.js';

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
const buildSettingFromOptions = (options = {}) => {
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

export const CHAT_WALLPAPER_MAX_BYTES = 16 * 1024 * 1024;
export const CHAT_STOCK_WALLPAPER_IDS = Object.freeze([
    'wallpaper_copper_blue_001', 'wallpaper_neon_dusk_001', 'wallpaper_fresh_rose_001', 'wallpaper_orange_001',
    'wallpaper_morning_001', 'wallpaper_peach_001', 'wallpaper_bloom_001', 'wallpaper_dusk_001',
    'wallpaper_laser_001', 'wallpaper_violet_001', 'wallpaper_leak_001', 'wallpaper_lilac_001',
    'wallpaper_night_001', 'wallpaper_space_001', 'wallpaper_sunset_001', 'wallpaper_blue_gray_001',
    'wallpaper_muk_001', 'wallpaper_late_night_001', 'wallpaper_agave_cactus_orange_stucco_wall_001',
    'wallpaper_joshua_tree_moon_001', 'wallpaper_airplane_palm_tree_001', 'wallpaper_black_sand_beach_hawaii_001',
    'wallpaper_looking_up_palm_trees_001', 'wallpaper_beach_top_view_bileffahi_001',
    'wallpaper_fall_grand_teton_mountains_wyoming_001', 'wallpaper_buttes_in_monument_valley_arizona_001',
    'wallpaper_beach_palm_trees_001', 'wallpaper_sunset_icebergs_greenland_001', 'wallpaper_kauai_shore_hawaii_001',
    'wallpaper_migrating_bird_sun_001', 'wallpaper_sunrise_yosemite_national_park_001', 'wallpaper_winding_road_utah_001',
    'wallpaper_green_meadow_on_hill_001', 'wallpaper_rock_joshua_tree_national_park_001',
    'wallpaper_icebergs_floating_over_sea_greenland_001', 'wallpaper_vermilion_cliffs_national_monument_001',
    'wallpaper_moon_maple_tree_001', 'wallpaper_mesa_arch_utah_001', 'wallpaper_sunset_snowy_mountain_ridge_alaska_001',
    'wallpaper_daytime_snow_covered_desert_001', 'wallpaper-00012', 'wallpaper-00028', 'wallpaper-00029',
    'wallpaper-00030', 'wallpaper-00027', 'wallpaper-00008', 'wallpaper-00021', 'wallpaper-00019',
    'wallpaper-00011', 'wallpaper-00022', 'wallpaper-00018', 'wallpaper-00001', 'wallpaper-00025',
    'wallpaper_burger_hotdog_floaties_001', 'wallpaper_dark_iridescent_liquid_001', 'wallpaper_prism_cake_001',
    'wallpaper-00006', 'wallpaper_heart_necklace_001', 'wallpaper_chrome_metal_001', 'wallpaper-00002',
    'wallpaper_rhinestone_stickers_001', 'wallpaper-00010', 'wallpaper-00003', 'wallpaper-00009',
    'wallpaper_soft_lemon_001', 'wallpaper_star_shape_balloons_001', 'wallpaper-00016', 'wallpaper_glossy_heart_001',
    'wallpaper-00020', 'wallpaper_glossy_star_001', 'wallpaper_heart_and_bubble_001', 'wallpaper-00013',
    'wallpaper-00023', 'wallpaper_soft_grape_001', 'wallpaper_clear_resin_sculpture_001', 'wallpaper_chrome_cherry_001',
    'wallpaper_disco_tomato_001', 'wallpaper_charcoal_heart_001', 'wallpaper_clear_organic_resin_in_dark_001',
    'wallpaper_hexagon_mercedes_001', 'wallpaper_blue_stars_karol_g_001', 'wallpaper_pink_ribbons_loveshackfancy_001',
    'wallpaper_lion_HP_001', 'wallpaper_badger_HP_001', 'wallpaper_bird_HP_001', 'wallpaper_snake_HP_001',
    'wallpaper_happy_new_year_2027_001', 'wallpaper_midnight_2027_001'
]);
const STOCK_ALIASES = {
    gryffindor: 'wallpaper_lion_HP_001',
    hufflepuff: 'wallpaper_badger_HP_001',
    ravenclaw: 'wallpaper_bird_HP_001',
    slytherin: 'wallpaper_snake_HP_001',
    'tahun-baru-2027': 'wallpaper_happy_new_year_2027_001',
    'new-year-2027': 'wallpaper_happy_new_year_2027_001',
    'midnight-2027': 'wallpaper_midnight_2027_001'
};
export const CHAT_STOCK_WALLPAPER_PRESETS = Object.freeze({
    ...Object.fromEntries(CHAT_STOCK_WALLPAPER_IDS.map(id => [id.endsWith('_001') ? id.slice(0, -4) : id, id])),
    ...STOCK_ALIASES
});
const STOCK_SET = new Set(CHAT_STOCK_WALLPAPER_IDS);
const SCHEME_SET = new Set(Object.values(CHAT_THEME_PRESETS));
const ANIMATED_SET = new Set(Object.values(CHAT_ANIMATED_WALLPAPER_PRESETS));
const RESET_WORDS = new Set(['reset', 'clear', 'hapus', 'default']);
const EXAMPLE_WORDS = new Set(['example', 'examples', 'contoh', 'list']);
export const isChatThemeExample = content => typeof content === 'string' && EXAMPLE_WORDS.has(content.trim().toLowerCase());
export const getChatThemeExamples = () => ({
    themes: { ...CHAT_THEME_PRESETS, ...CHAT_STOCK_WALLPAPER_PRESETS },
    bubbles: CHAT_BUBBLE_PRESETS,
    colors: { ...NAMED },
    stockWallpapers: CHAT_STOCK_WALLPAPER_PRESETS,
    animatedWallpapers: CHAT_ANIMATED_WALLPAPER_PRESETS,
    usage: [
        "conn.setThemeGroup(m.chat, { theme: 'royal-blue' })",
        "conn.setThemeGroup(m.chat, { theme: 'gryffindor' })",
        "conn.setThemeGroup(m.chat, { color: '#ff69b4', bubble: 'royal-blue' })",
        "conn.setThemeGroup(m.chat, { theme: './wallpaper.jpg', bubble: 'pink-tonal' })",
        "conn.setThemeGroup(m.chat, { stockWallpaper: 'wallpaper_bloom', dimLevel: 0.2 })",
        "conn.setThemeGroup(m.chat, { animatedWallpaper: 'aurora', dimLevel: 0.2 })",
        "conn.setThemeGroup(m.chat, { color: 'biru-langit', mode: 'gelap' })",
        "conn.setThemeGroup(m.chat, { reset: true })",
        "conn.setThemeGroup(m.chat, 'example')"
    ]
});
export const parseChatThemeColor = value => {
    if (typeof value === 'number') return argb(value);
    if (typeof value !== 'string' || !value.trim()) throw new Boom('chat theme color must be a hex string', { statusCode: 400 });
    return argb(colorOf(value.trim()));
};
const aliasKey = value => String(value).trim().toLowerCase().replace(/[\s_@]+/g, '-');
export const resolveChatThemeScheme = value => {
    if (typeof value !== 'string' || !value.trim()) return null;
    const input = value.trim();
    if (SCHEME_SET.has(input)) return input;
    return CHAT_THEME_PRESETS[aliasKey(input)] || resolveChatColorSchemeId(input) || null;
};
export const resolveChatAnimatedWallpaper = value => {
    if (typeof value !== 'string' || !value.trim()) return null;
    const input = value.trim();
    return ANIMATED_SET.has(input) ? input : CHAT_ANIMATED_WALLPAPER_PRESETS[aliasKey(input)] || CHAT_ANIMATED_WALLPAPER_PRESETS[norm(input)] || null;
};
export const resolveChatStockWallpaper = value => {
    if (typeof value !== 'string' || !value.trim()) return null;
    const input = value.trim();
    if (STOCK_SET.has(input)) return input;
    const short = input.toLowerCase().replace(/-/g, '_');
    if (STOCK.includes(short)) return `wallpaper_${short}_001`;
    return CHAT_STOCK_WALLPAPER_PRESETS[input] || CHAT_STOCK_WALLPAPER_PRESETS[aliasKey(input)] || CHAT_STOCK_WALLPAPER_PRESETS[short] || null;
};
const dimOf = value => {
    if (value === undefined || value === null) return undefined;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 1) throw new Boom('chat theme dimLevel must be between 0 and 1', { statusCode: 400 });
    return n;
};
const isColorInput = value => typeof value === 'string' && (value.trim().startsWith('#') || NAMED[norm(value)] || /^[0-9a-f]{6}$/i.test(value.trim()));
const isWallpaperInput = value => Buffer.isBuffer(value) || value instanceof Uint8Array || value instanceof URL
    || (typeof value === 'string' && (/^https?:\/\//i.test(value.trim()) || value.includes('/') || value.includes('\\') || /\.(jpe?g|png|webp|gif|mp4|mov|webm)$/i.test(value.trim())));
const stamp = (options, extra) => options?.settingTimestampMs ?? extra?.timestamp ?? Date.now();
const withStamp = (setting, options, extra) => ({ ...setting, settingTimestampMs: stamp(options, extra) });

export const buildChatThemeSettings = (content, extra = {}) => {
    if (content === null || content === undefined) throw new Boom('setThemeGroup needs a theme, bubble, wallpaper, animatedWallpaper, color, or reset', { statusCode: 400 });
    if (typeof content === 'string' || Buffer.isBuffer(content) || content instanceof Uint8Array || content instanceof URL) {
        if (typeof content !== 'string') throw new Boom('wallpaper needs upload first; use prepareChatThemeMessages or conn.setThemeGroup', { statusCode: 400 });
        const value = content.trim();
        if (!value) throw new Boom('setThemeGroup theme must not be empty', { statusCode: 400 });
        if (RESET_WORDS.has(value.toLowerCase())) return [withStamp({ clearTheme: true }, {}, extra)];
        const bubble = extra.bubble ? resolveChatThemeScheme(extra.bubble) : null;
        if (extra.bubble && !bubble) throw new Boom("bubble is unknown; use setThemeGroup(jid, 'example')", { statusCode: 400 });
        const scheme = resolveChatThemeScheme(value);
        if (scheme) {
            const first = withStamp({ colorSchemeId: scheme, defaultWallpaper: {} }, {}, extra);
            return bubble && bubble !== scheme ? [first, withStamp({ colorSchemeId: bubble }, {}, extra)] : [first];
        }
        const stockId = resolveChatStockWallpaper(value);
        if (stockId) return [withStamp({ ...(bubble ? { colorSchemeId: bubble } : {}), stockImage: { stockImageId: stockId, dimLevel: dimOf(extra.dimLevel) ?? 0 } }, {}, extra)];
        const animatedId = resolveChatAnimatedWallpaper(value);
        if (animatedId) return [withStamp({ ...(bubble ? { colorSchemeId: bubble } : {}), animatedWallpaper: { animatedWallpaperId: animatedId, dimLevel: dimOf(extra.dimLevel) ?? 0 } }, {}, extra)];
        if (isColorInput(value)) {
            const color = parseChatThemeColor(value);
            return [withStamp({ ...(bubble ? { colorSchemeId: bubble } : {}), solidColor: { backgroundLightArgb: color, backgroundDarkArgb: color, isDoodleEnabled: extra.doodle ?? true } }, {}, extra)];
        }
        throw new Boom('wallpaper needs upload first; use prepareChatThemeMessages or conn.setThemeGroup', { statusCode: 400 });
    }
    if (typeof content !== 'object') throw new Boom('setThemeGroup content is invalid', { statusCode: 400 });
    const options = { ...content };
    if (options.wallpaper != null && !options.customImage) throw new Boom('wallpaper needs upload first; use prepareChatThemeMessages or conn.setThemeGroup', { statusCode: 400 });
    if (isWallpaperInput(options.theme) && !options.customImage && !options.color && !options.warna && !options.stockWallpaper && !options.animatedWallpaper) {
        throw new Boom('wallpaper needs upload first; use prepareChatThemeMessages or conn.setThemeGroup', { statusCode: 400 });
    }
    const dim = dimOf(options.dimLevel ?? options.dim);
    if (options.stockWallpaper != null) {
        const id = resolveChatStockWallpaper(options.stockWallpaper);
        if (!id) throw new Boom("stockWallpaper must be an ID from setThemeGroup(jid, 'example')", { statusCode: 400 });
        options.stockImage = { stockImageId: id, dimLevel: dim ?? 0 };
        delete options.stockWallpaper;
    }
    if (dim !== undefined) options.dim = dim;
    const hasOtherSource = options.color || options.warna || options.solidColor || options.customImage || options.stockImage || options.stock || options.animatedWallpaper || options.live || options.animated || options.reset || options.clearTheme || options.defaultWallpaper;
    if (options.theme && options.bubble && !hasOtherSource) {
        const scheme = resolveChatThemeScheme(options.theme);
        const bubble = resolveChatThemeScheme(options.bubble);
        if (scheme && bubble && scheme !== bubble) {
            return [withStamp({ colorSchemeId: scheme, defaultWallpaper: {} }, options, extra), withStamp({ colorSchemeId: bubble }, options, extra)];
        }
    }
    return [buildSettingFromOptions({ ...options, settingTimestampMs: stamp(options, extra) })];
};
export const buildChatThemeSetting = (content = {}, extra = {}) => {
    const settings = buildChatThemeSettings(content, extra);
    if (settings.length !== 1) throw new Boom('named theme and bubble overrides require buildChatThemeSettings', { statusCode: 400 });
    return settings[0];
};
export const buildChatThemeMessages = (content, extra = {}) =>
    buildChatThemeSettings(content, extra).map(chatThemeSetting => ({ protocolMessage: { type: 34, chatThemeSetting } }));
export const buildChatThemeMessage = (content = {}, extra = {}) => {
    const messages = buildChatThemeMessages(content, extra);
    if (messages.length !== 1) throw new Boom('named theme and bubble overrides require buildChatThemeMessages', { statusCode: 400 });
    return messages[0];
};
const isGif = buffer => buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6));
const isVideo = buffer => buffer.length >= 12 && (
    buffer.toString('ascii', 4, 8) === 'ftyp'
    || (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3)
    || (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'AVI ')
);
const wallpaperInput = wallpaper => {
    if (typeof wallpaper === 'string') return { url: wallpaper.trim() };
    if (wallpaper instanceof URL) return { url: wallpaper.toString() };
    if (wallpaper && typeof wallpaper === 'object' && typeof wallpaper.url === 'string') return { ...wallpaper, url: wallpaper.url.trim() };
    if (!Buffer.isBuffer(wallpaper) && wallpaper instanceof Uint8Array) return Buffer.from(wallpaper);
    return wallpaper;
};
const frameFromVideo = async source => {
    const directory = await fs.mkdtemp(join(tmpdir(), 'rz-chat-wallpaper-'));
    try {
        const sourcePath = join(directory, 'source');
        await fs.writeFile(sourcePath, source);
        return await new Promise((resolve, reject) => {
            execFile('ffmpeg', ['-nostdin', '-protocol_whitelist', 'file', '-format_whitelist', FFMPEG_VIDEO_FORMATS, '-loglevel', 'error', '-ss', '00:00:00', '-i', `file:${sourcePath}`, '-an', '-sn', '-dn', '-map_metadata', '-1', '-vf', 'scale=1080:1080:force_original_aspect_ratio=decrease', '-vframes', '1', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'],
                { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024, timeout: 30000, killSignal: 'SIGKILL' },
                (error, stdout) => error ? reject(error) : resolve(stdout));
        });
    } finally {
        await fs.rm(directory, { recursive: true, force: true }).catch(() => {});
    }
};
const uploadWallpaper = async (wallpaper, options) => {
    if (typeof options.upload !== 'function') throw new Boom('setThemeGroup wallpaper needs an uploaded media backend', { statusCode: 500 });
    const maxBytes = Math.min(CHAT_WALLPAPER_MAX_BYTES, Math.max(1, Number(options.maxWallpaperBytes) || CHAT_WALLPAPER_MAX_BYTES));
    const { stream } = await getStream(wallpaperInput(wallpaper), options.options);
    let media = await toBuffer(stream, { maxBytes });
    if (!media.length) throw new Boom('chat wallpaper is empty', { statusCode: 400 });
    if (isGif(media) || isVideo(media)) {
        try { media = await frameFromVideo(media); }
        catch (error) { throw new Boom(`failed to convert GIF/video wallpaper to JPEG: ${error.message}`, { statusCode: 400 }); }
        if (!media.length) throw new Boom('ffmpeg produced an empty wallpaper frame', { statusCode: 400 });
    }
    const encrypted = await encryptedStream(media, 'chat-wallpaper', { logger: options.logger, opts: options.options });
    try {
        const { directPath } = await options.upload(encrypted.encFilePath, {
            fileEncSha256B64: encrypted.fileEncSha256.toString('base64'),
            mediaType: 'chat-wallpaper',
            timeoutMs: options.mediaUploadTimeoutMs
        });
        if (!directPath) throw new Boom('chat wallpaper upload returned no direct path', { statusCode: 500 });
        return { directPath, mediaKey: encrypted.mediaKey, fileEncSha256: encrypted.fileEncSha256, fileSha256: encrypted.fileSha256 };
    } finally {
        await fs.unlink(encrypted.encFilePath).catch(() => {});
    }
};
export const prepareChatThemeMessages = async (content, options = {}) => {
    let wallpaper;
    let rest;
    if (Buffer.isBuffer(content) || content instanceof Uint8Array || content instanceof URL) {
        wallpaper = content;
        rest = {};
    } else if (typeof content === 'string' && isWallpaperInput(content) && !resolveChatThemeScheme(content) && !resolveChatStockWallpaper(content) && !resolveChatAnimatedWallpaper(content) && !isColorInput(content)) {
        wallpaper = content;
        rest = {};
    } else if (content && typeof content === 'object' && !content.customImage && content.wallpaper != null) {
        wallpaper = content.wallpaper;
        rest = { ...content };
        delete rest.wallpaper;
    } else if (content && typeof content === 'object' && !content.customImage && isWallpaperInput(content.theme)) {
        wallpaper = content.theme;
        rest = { ...content };
        delete rest.theme;
    } else {
        return buildChatThemeMessages(content, options);
    }
    const customImage = await uploadWallpaper(wallpaper, options);
    return buildChatThemeMessages({ ...rest, customImage, dim: dimOf(rest.dimLevel ?? rest.dim) ?? 0 }, options);
};
export const prepareChatThemeMessage = async (content, options = {}) => {
    const messages = await prepareChatThemeMessages(content, options);
    if (messages.length !== 1) throw new Boom('named theme and bubble overrides require prepareChatThemeMessages', { statusCode: 400 });
    return messages[0];
};
