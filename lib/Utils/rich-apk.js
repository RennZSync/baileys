/**
 * rich-apk.js — helper AI Rich Response berbasis temuan inspeksi
 * APK WhatsApp Android resmi 2.27.1.71 (19 Des 2026).
 *
 * Typename di sini terkonfirmasi ada di APK. Field tiap primitive adalah
 * best-effort dari nama field yang terkonfirmasi sebagai string di dex
 * (title, text, label, url, status, steps, items, dll.) dan BELUM
 * terverifikasi render satu per satu — uji di klien target sebelum produksi.
 *
 * Envelope sama seperti rich-webui.js: botForwardedMessage >
 * richResponseMessage > unifiedResponse.data = base64(JSON).
 * Tanpa bypass-download edit, klien sering menampilkan kartu kosong.
 */
import { randomUUID } from 'crypto';

export const RICH_APK_VERSION = '2.27.1.71';
export const RICH_DEFAULT_BOT_JID = '867051314767696@bot';

/** Bungkus primitive jadi section layout tunggal. */
export const richSection = (primitive, layout = 'GenAISingleLayoutViewModel') => ({
    view_model: { primitive, __typename: layout }
});

/** Section dengan banyak primitive (HScroll/ActionRow/VStack/Grid, dll.). */
export const richMultiSection = (primitives, layout = 'GenAIHScrollLayoutViewModel') => ({
    view_model: { primitives, __typename: layout }
});

const prim = (__typename, fields = {}) => ({ ...fields, __typename });

// --- Section builders primitive baru APK (field best-effort, belum terverifikasi render) ---

/** GenAIHtmlCardPrimitive — field html_content + trusted_sources terkonfirmasi di APK. */
export const htmlCardSection = (html, { trustedSources = [], title } = {}) =>
    richSection(prim('GenAIHtmlCardPrimitive', {
        html_content: html,
        trusted_sources: trustedSources,
        ...(title ? { title } : {})
    }));

export const labelSection = (label, { icon } = {}) =>
    richSection(prim('GenAILabelPrimitive', { label, ...(icon ? { icon } : {}) }));

export const listSection = (items = [], { title } = {}) =>
    richSection(prim('GenAIListPrimitive', {
        ...(title ? { title } : {}),
        items: items.map((item) =>
            typeof item === 'string' ? { text: item } : item)
    }));

export const selectableTextSection = (text, { label } = {}) =>
    richSection(prim('GenAISelectableTextPrimitive', {
        text,
        ...(label ? { label } : {})
    }));

export const weatherSection = ({ location, temperature, condition, icon } = {}) =>
    richSection(prim('GenAIWeatherWidgetPrimitive', {
        ...(location ? { title: location } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
        ...(condition ? { description: condition } : {}),
        ...(icon ? { icon } : {})
    }));

export const writingBlockSection = (text, { title } = {}) =>
    richSection(prim('GenAIWritingBlockPrimitive', {
        text,
        ...(title ? { title } : {})
    }));

export const nativeWidgetSection = (fields = {}) =>
    richSection(prim('GenAINativeWidgetPrimitive', fields));

export const declarativeUISection = (fields = {}) =>
    richSection(prim('GenAIDeclarativeUIPrimitive', fields));

export const browserTaskSection = ({ title, url, status, steps } = {}) =>
    richSection(prim('GenAIBrowserTaskPrimitive', {
        ...(title ? { title } : {}),
        ...(url ? { url } : {}),
        ...(status ? { status } : {}),
        ...(steps ? { steps } : {})
    }));

export const localMediaSection = ({ url, mimetype, title } = {}) =>
    richSection(prim('GenAILocalMediaPrimitive', {
        ...(url ? { url } : {}),
        ...(mimetype ? { mimetype } : {}),
        ...(title ? { title } : {})
    }));

export const spaceCardSection = ({ title, description, url } = {}) =>
    richSection(prim('GenAISpaceCardPrimitive', {
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
        ...(url ? { url } : {})
    }));

export const readAloudSection = (text, { label } = {}) =>
    richSection(prim('GenAIReadAloudPrimitive', {
        text,
        ...(label ? { label } : {})
    }));

/**
 * Bangun pesan rich dari daftar section (belum dikirim).
 * @param {object[]} sections - hasil *Section builder di atas / section manual.
 * @param {object} [options]
 * @param {string} [options.title] - teks fallback submessage.
 * @param {string} [options.disclaimerText] - messageDisclaimerText botMetadata.
 * @param {string} [options.botJid]
 * @param {string} [options.responseId]
 * @param {object[]} [options.submessages] - override submessages fallback.
 * @param {object} [options.botMetadataExtra] - mis. unifiedResponseMutation media.
 */
export function buildRichSectionsMessage(sections, {
    title = '',
    disclaimerText,
    botJid = RICH_DEFAULT_BOT_JID,
    responseId,
    submessages,
    botMetadataExtra = {},
    unifiedTypename,
    unifiedExtra = {}
} = {}) {
    if (!Array.isArray(sections) || sections.length === 0) {
        throw new TypeError('buildRichSectionsMessage: "sections" wajib array non-kosong');
    }
    const uuid = responseId || randomUUID();
    const unifiedResponse = { ...(unifiedTypename ? { __typename: unifiedTypename } : {}), response_id: uuid, ...unifiedExtra, sections };
    return {
        messageContextInfo: {
            deviceListMetadata: {},
            deviceListMetadataVersion: 2,
            botMetadata: {
                ...(disclaimerText ? { messageDisclaimerText: disclaimerText } : {}),
                botResponseId: uuid,
                ...botMetadataExtra
            }
        },
        botForwardedMessage: {
            message: {
                richResponseMessage: {
                    messageType: 'AI_RICH_RESPONSE_TYPE_STANDARD',
                    submessages: submessages || [
                        { messageType: 'AI_RICH_RESPONSE_TEXT', messageText: title }
                    ],
                    unifiedResponse: {
                        data: Buffer.from(JSON.stringify(unifiedResponse), 'utf-8').toString('base64')
                    },
                    contextInfo: {
                        forwardingScore: 1,
                        isForwarded: true,
                        forwardedAiBotMessageInfo: { botJid },
                        forwardOrigin: 'META_AI'
                    }
                }
            }
        }
    };
}

/**
 * Bypass download: kirim ulang pesan rich sebagai edit (protocolMessage
 * type 14) supaya klien langsung me-render, tidak menunggu unduhan.
 * @param {object} sock - socket Baileys (punya relayMessage).
 * @param {string} jid
 * @param {object} msg - hasil generateWAMessageFromContent ({key, message}).
 */
export async function sendRichBypassEdit(sock, jid, msg) {
    return sock.relayMessage(jid, {
        botForwardedMessage: {
            message: {
                protocolMessage: {
                    key: { remoteJid: jid, fromMe: true, id: msg.key.id },
                    type: 14,
                    editedMessage: msg.message
                }
            }
        }
    }, {});
}

export const museConnectorActionCardSection = ({ title, description, connector, action } = {}) =>
    richSection(prim('GenAIMuseConnectorActionCardPrimitive', {
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
        ...(connector ? { connector } : {}),
        ...(action ? { action } : {})
    }));

export const secureCredentialRequestSection = ({ title, description, fields } = {}) =>
    richSection(prim('GenAISecureCredentialRequestPrimitive', {
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
        ...(fields ? { fields } : {})
    }));

export const sportsScheduleWidgetSection = ({ title, matches, league } = {}) =>
    richSection(prim('GenAISportsScheduleWidgetPrimitive', {
        ...(title ? { title } : {}),
        ...(league ? { league } : {}),
        ...(matches ? { matches } : {})
    }));

export const AI_RICH_PRIMITIVES_2_27_1_12 = [
    'GenAIBrowserTaskPrimitive',
    'GenAIDeclarativeUIPrimitive',
    'GenAIHtmlCardPrimitive',
    'GenAILabelPrimitive',
    'GenAIListPrimitive',
    'GenAILocalMediaPrimitive',
    'GenAIMuseConnectorActionCardPrimitive',
    'GenAINativeWidgetPrimitive',
    'GenAIReadAloudPrimitive',
    'GenAISecureCredentialRequestPrimitive',
    'GenAISelectableTextPrimitive',
    'GenAISpaceCardPrimitive',
    'GenAISportsScheduleWidgetPrimitive',
    'GenAIWeatherWidgetPrimitive',
    'GenAIWritingBlockPrimitive'
];

const primitiveTestSection = (typename) => {
    switch (typename) {
        case 'GenAIBrowserTaskPrimitive':
            return browserTaskSection({ title: 'Browser Task', url: 'https://example.com', status: 'running', steps: [{ text: 'Membuka halaman' }, { text: 'Membaca isi' }] });
        case 'GenAIDeclarativeUIPrimitive':
            return declarativeUISection({ title: 'Declarative UI', text: 'Tes GenAIDeclarativeUIPrimitive' });
        case 'GenAIHtmlCardPrimitive':
            return htmlCardSection('<div style="font-family:sans-serif;padding:12px"><b>HtmlCard</b><br>Tes GenAIHtmlCardPrimitive</div>', { title: 'HtmlCard' });
        case 'GenAILabelPrimitive':
            return labelSection('Label Tes');
        case 'GenAIListPrimitive':
            return listSection(['Item satu', 'Item dua', 'Item tiga'], { title: 'List Tes' });
        case 'GenAILocalMediaPrimitive':
            return localMediaSection({ title: 'Local Media Tes', mimetype: 'image/jpeg' });
        case 'GenAIMuseConnectorActionCardPrimitive':
            return museConnectorActionCardSection({ title: 'Muse Connector', description: 'Tes GenAIMuseConnectorActionCardPrimitive', connector: 'test', action: 'open' });
        case 'GenAINativeWidgetPrimitive':
            return nativeWidgetSection({ title: 'Native Widget', text: 'Tes GenAINativeWidgetPrimitive' });
        case 'GenAIReadAloudPrimitive':
            return readAloudSection('Tes baca keras GenAIReadAloudPrimitive', { label: 'Read Aloud' });
        case 'GenAISecureCredentialRequestPrimitive':
            return secureCredentialRequestSection({ title: 'Secure Credential', description: 'Tes GenAISecureCredentialRequestPrimitive', fields: [{ name: 'username', label: 'Username' }] });
        case 'GenAISelectableTextPrimitive':
            return selectableTextSection('Teks ini bisa dipilih dan disalin', { label: 'Selectable Text' });
        case 'GenAISpaceCardPrimitive':
            return spaceCardSection({ title: 'Space Card', description: 'Tes GenAISpaceCardPrimitive', url: 'https://example.com' });
        case 'GenAISportsScheduleWidgetPrimitive':
            return sportsScheduleWidgetSection({ title: 'Jadwal Olahraga', league: 'Tes', matches: [{ home: 'Tim A', away: 'Tim B', time: '19:00' }] });
        case 'GenAIWeatherWidgetPrimitive':
            return weatherSection({ location: 'Jakarta', temperature: '31°C', condition: 'Cerah' });
        case 'GenAIWritingBlockPrimitive':
            return writingBlockSection('Blok tulisan tes GenAIWritingBlockPrimitive', { title: 'Writing Block' });
        default:
            throw new TypeError(`Primitive tidak dikenal: ${typename}`);
    }
};

export const resolveAiRichPrimitive = (input) => {
    if (typeof input === 'number' || /^\d+$/.test(String(input).trim())) {
        const index = Number(input);
        if (index < 1 || index > AI_RICH_PRIMITIVES_2_27_1_12.length) {
            throw new RangeError(`Nomor primitive 1-${AI_RICH_PRIMITIVES_2_27_1_12.length}`);
        }
        return { index, typename: AI_RICH_PRIMITIVES_2_27_1_12[index - 1] };
    }
    const name = String(input || '').trim();
    const typename = AI_RICH_PRIMITIVES_2_27_1_12.find((item) =>
        item.toLowerCase() === name.toLowerCase() ||
        item.replace(/^GenAI|Primitive$/g, '').toLowerCase() === name.toLowerCase());
    if (!typename) throw new TypeError(`Primitive tidak dikenal: ${input}`);
    return { index: AI_RICH_PRIMITIVES_2_27_1_12.indexOf(typename) + 1, typename };
};

export function makeAiRichPrimitiveTest(input, { direct = false, disclaimerText = '~ RennZ & Lynna', botJid, responseId } = {}) {
    const { index, typename } = resolveAiRichPrimitive(input);
    const section = primitiveTestSection(typename);
    const built = buildRichSectionsMessage([section], {
        title: `Tes ${index}. ${typename}`,
        disclaimerText,
        botJid,
        responseId
    });
    let message = built;
    if (direct) {
        const rich = built.botForwardedMessage.message.richResponseMessage;
        message = {
            messageContextInfo: {
                ...built.messageContextInfo,
                botMetadata: {
                    ...built.messageContextInfo.botMetadata,
                    richResponseSourcesMetadata: { sources: [] }
                }
            },
            richResponseMessage: { ...rich, contextInfo: {} }
        };
    }
    return { index, name: typename, typename, section, direct, message };
}

export async function sendAiRichPrimitiveTest(sock, jid, input, { direct = false, bypassDownload = true, messageId, ...options } = {}) {
    if (!sock?.relayMessage) throw new TypeError('sendAiRichPrimitiveTest: sock.relayMessage wajib ada');
    const test = makeAiRichPrimitiveTest(input, { direct, ...options });
    const id = messageId || randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    await sock.relayMessage(jid, test.message, { messageId: id });
    if (!direct && bypassDownload) {
        await sendRichBypassEdit(sock, jid, { key: { id }, message: test.message });
    }
    return { ...test, key: { remoteJid: jid, fromMe: true, id } };
}

export const AI_RICH_ITEMS_2_27_1_12 = [
    'GenAIAdsReferenceItem',
    'GenAIChatThemeSelectorItem',
    'GenAIClientResolvedValueItem',
    'GenAIEncryptedMediaItem',
    'GenAIEventDetailsItem',
    'GenAIEventEntityItem',
    'GenAIMapItem',
    'GenAIProductItem',
    'GenAIRichListItem',
    'GenAISelectableTextItem',
    'GenAIWeatherWidgetForecastItem',
    'GenAIWidgetPlacesItem'
];

const elainaTestItem = (__typename) => ({
    __typename,
    title: __typename,
    text: `Tes primitive baru ${__typename}`,
    body: `Tes primitive baru ${__typename}`,
    subtitle: 'Elaina Baileys 2.27.1.12',
    description: `Render test ${__typename}`,
    label: __typename,
    url: 'https://github.com/rexxzyid/elaina-baileys'
});

export const makeAiRichElainaPrimitiveSection = (input) => {
    const { typename } = resolveAiRichPrimitive(input);
    const items = AI_RICH_ITEMS_2_27_1_12.map(elainaTestItem);
    return richSection(prim(typename, {
        title: `Muse · ${typename}`,
        text: `AiRichMessage Muse: ${typename}`,
        body: `AiRichMessage Muse: ${typename}`,
        subtitle: 'Elaina Baileys 2.27.1.12',
        description: `Render test ${typename}`,
        label: typename,
        url: 'https://github.com/rexxzyid/elaina-baileys',
        items,
        rows: items
    }));
};

export function makeAiRichAllPrimitivesTest({ direct = false, disclaimerText = '~ RennZ & Lynna', botJid, responseId } = {}) {
    const sections = AI_RICH_PRIMITIVES_2_27_1_12.map((typename) => makeAiRichElainaPrimitiveSection(typename));
    const built = buildRichSectionsMessage(sections, {
        title: 'AiRichMessage Muse semuanya',
        disclaimerText,
        botJid,
        responseId
    });
    let message = built;
    if (direct) {
        const rich = built.botForwardedMessage.message.richResponseMessage;
        message = {
            messageContextInfo: {
                ...built.messageContextInfo,
                botMetadata: {
                    ...built.messageContextInfo.botMetadata,
                    richResponseSourcesMetadata: { sources: [] }
                }
            },
            richResponseMessage: { ...rich, contextInfo: {} }
        };
    }
    return { primitives: [...AI_RICH_PRIMITIVES_2_27_1_12], items: [...AI_RICH_ITEMS_2_27_1_12], sections, direct, message };
}

export async function sendAiRichAllPrimitivesTest(sock, jid, { direct = false, bypassDownload = true, messageId, ...options } = {}) {
    if (!sock?.relayMessage) throw new TypeError('sendAiRichAllPrimitivesTest: sock.relayMessage wajib ada');
    const test = makeAiRichAllPrimitivesTest({ direct, ...options });
    const id = messageId || randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    await sock.relayMessage(jid, test.message, { messageId: id });
    if (!direct && bypassDownload) {
        await sendRichBypassEdit(sock, jid, { key: { id }, message: test.message });
    }
    return { ...test, key: { remoteJid: jid, fromMe: true, id } };
}

export const XMSG_PRIMITIVES_63 = [
    'GenAIMarkdownTextUXPrimitive', 'GenAICodeUXPrimitive', 'GenATableUXPrimitive',
    'GenAIMetadataTextPrimitive', 'GenAISearchResultPrimitive', 'GenAIReelPrimitive',
    'GenAIPostPrimitive', 'GenAIProductItemCardPrimitive', 'GenAIImaginePrimitive',
    'GenAIFollowUpSuggestionPillPrimitive', 'FOATextPrimitive', 'FOABloksPrimitive',
    'GenAIImagePrimitive', 'GenAIDividerPrimitive', 'GenAISpacerPrimitive',
    'GenAITaskPrimitive', 'GenAILatexUXPrimitive', 'GenAIBotThinkingStatusPrimitive',
    'GenAIBotProgressStatusPrimitive', 'GenAIMetaSubsQuotaUpsellPrimitive',
    'GenAIMapPrimitive', 'GenAIVideoPrimitive', 'GenAIReminderPrimitive',
    'GenAICommentPrimitive', 'GenAICompactEntityPrimitive', 'GenAIActionListPrimitive',
    'GenAISportsWidgetPrimitive', 'GenAISearchAdPrimitive', 'GenAISearchResultV2Primitive',
    'GenAISearchPlannerStepsPrimitive', 'GenAISearchPlannerStepSnippetPrimitive',
    'GenAIChainOfThoughtStepPrimitive', 'GenAIChainingSuggestionPrimitive',
    'GenAILocationPermissionPrimitive', 'GenAITimestampPlaceholderPrimitive',
    'GenAIP13NTransparencyPrimitive', 'GenAIProfessionalConsentPrimitive',
    'GenAI3PAccountLinkingUpsellPrimitive', 'GenAI3PExtWidgetPrimitive',
    'GenAIFilePrimitive', 'GenAIFileLinkPrimitive', 'GenAIFooterActionPrimitive',
    'GenAIClippyWidgetPrimitive', 'GenAIClippyFollowUpPrimitive',
    'GenAIaeacdsnwHtmlPrimitive', 'GenAIQuizPrimitive', 'GenAIActionGroupPrimitive',
    'GenAIFusedComparisonTablePrimitive', 'GenAIBrowserTaskPrimitive',
    'GenAIDeclarativeUIPrimitive', 'GenAIHtmlCardPrimitive', 'GenAILabelPrimitive',
    'GenAIListPrimitive', 'GenAILocalMediaPrimitive', 'GenAIMuseConnectorActionCardPrimitive',
    'GenAINativeWidgetPrimitive', 'GenAIReadAloudPrimitive',
    'GenAISecureCredentialRequestPrimitive', 'GenAISelectableTextPrimitive',
    'GenAISpaceCardPrimitive', 'GenAISportsScheduleWidgetPrimitive',
    'GenAIWeatherWidgetPrimitive', 'GenAIWritingBlockPrimitive'
];

export const resolveXmsgPrimitive = (input) => {
    if (typeof input === 'number' || /^\d+$/.test(String(input).trim())) {
        const index = Number(input);
        if (index < 1 || index > XMSG_PRIMITIVES_63.length) throw new RangeError(`Nomor primitive 1-${XMSG_PRIMITIVES_63.length}`);
        return { index, typename: XMSG_PRIMITIVES_63[index - 1] };
    }
    const name = String(input || '').trim().toLowerCase();
    const typename = XMSG_PRIMITIVES_63.find((item) =>
        item.toLowerCase() === name ||
        item.replace(/^(GenAI|GenA)|Primitive$/g, '').toLowerCase() === name ||
        item.replace(/^(GenAI|GenA|FOA)|Primitive$/g, '').toLowerCase() === name);
    if (!typename) throw new TypeError(`Primitive XMSG tidak dikenal: ${input}`);
    return { index: XMSG_PRIMITIVES_63.indexOf(typename) + 1, typename };
};

export const makeXmsgPrimitiveSection = (input) => {
    const { typename } = resolveXmsgPrimitive(input);
    const items = AI_RICH_ITEMS_2_27_1_12.map(elainaTestItem);
    const fields = {
        title: `Muse · ${typename}`,
        text: `XMSG Muse: ${typename}`,
        body: `XMSG Muse: ${typename}`,
        subtitle: 'XMSG 63 primitive',
        description: `Render test ${typename}`,
        label: typename,
        url: 'https://github.com/RennZSync/baileys',
        items,
        rows: items
    };
    if (typename === 'GenAIHtmlCardPrimitive') {
        fields.html_content = `<div style="font-family:sans-serif;padding:12px"><b>${typename}</b></div>`;
        fields.trusted_sources = [];
    }
    if (typename === 'GenAIaeacdsnwHtmlPrimitive') {
        fields.payload = `<div><b>${typename}</b></div>`;
    }
    if (typename === 'GenAICodeUXPrimitive') {
        fields.code = "console.log('XMSG CodeUX')";
        fields.language = 'javascript';
    }
    if (typename === 'GenAIFilePrimitive') {
        fields.file_extension = 'txt';
        fields.file_length = 128;
    }
    return richSection(prim(typename, fields));
};

export function makeXmsgPrimitiveTest(input, { direct = false, disclaimerText = '~ RennZ & Lynna', botJid, responseId } = {}) {
    const { index, typename } = resolveXmsgPrimitive(input);
    const section = makeXmsgPrimitiveSection(typename);
    const built = buildRichSectionsMessage([section], { title: `Tes XMSG ${index}. ${typename}`, disclaimerText, botJid, responseId });
    let message = built;
    if (direct) {
        const rich = built.botForwardedMessage.message.richResponseMessage;
        message = {
            messageContextInfo: {
                ...built.messageContextInfo,
                botMetadata: { ...built.messageContextInfo.botMetadata, richResponseSourcesMetadata: { sources: [] } }
            },
            richResponseMessage: { ...rich, contextInfo: {} }
        };
    }
    return { index, name: typename, typename, section, direct, message };
}

export async function sendXmsgPrimitiveTest(sock, jid, input, { direct = false, bypassDownload = true, messageId, ...options } = {}) {
    if (!sock?.relayMessage) throw new TypeError('sendXmsgPrimitiveTest: sock.relayMessage wajib ada');
    const test = makeXmsgPrimitiveTest(input, { direct, ...options });
    const id = messageId || randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    await sock.relayMessage(jid, test.message, { messageId: id });
    if (!direct && bypassDownload) await sendRichBypassEdit(sock, jid, { key: { id }, message: test.message });
    return { ...test, key: { remoteJid: jid, fromMe: true, id } };
}


export const XMSG_BIZ_PRIMITIVES_18 = [
    'GenAIMarkdownTextUXPrimitive', 'GenAICodeUXPrimitive', 'GenAILatexUXPrimitive',
    'GenATableUXPrimitive', 'GenAIMetadataTextPrimitive', 'GenAIDividerPrimitive',
    'GenAISpacerPrimitive', 'GenAIImagePrimitive', 'GenAIImaginePrimitive',
    'GenAIReelPrimitive', 'GenAIPostPrimitive', 'GenAIProductItemCardPrimitive',
    'GenAISearchResultPrimitive', 'GenAIBotThinkingStatusPrimitive',
    'GenAIBotProgressStatusPrimitive', 'GenAIMetaSubsQuotaUpsellPrimitive',
    'FOATextPrimitive', 'FOABloksPrimitive'
];

export const resolveXmsgBizPrimitive = (input) => {
    if (typeof input === 'number' || /^\d+$/.test(String(input).trim())) {
        const index = Number(input);
        if (index < 1 || index > XMSG_BIZ_PRIMITIVES_18.length) throw new RangeError(`Nomor primitive WA Business 1-${XMSG_BIZ_PRIMITIVES_18.length}`);
        return { index, typename: XMSG_BIZ_PRIMITIVES_18[index - 1] };
    }
    const name = String(input || '').trim().toLowerCase();
    const typename = XMSG_BIZ_PRIMITIVES_18.find((item) =>
        item.toLowerCase() === name ||
        item.replace(/^(GenAI|GenA|FOA)|Primitive$/g, '').toLowerCase() === name ||
        item.replace(/Primitive$/, '').toLowerCase() === name);
    if (!typename) throw new TypeError(`Primitive XMSG WA Business tidak dikenal: ${input}`);
    return { index: XMSG_BIZ_PRIMITIVES_18.indexOf(typename) + 1, typename };
};

export const makeXmsgBizPrimitiveSection = (input) => makeXmsgPrimitiveSection(resolveXmsgBizPrimitive(input).typename);

export function makeXmsgBizPrimitiveTest(input, options = {}) {
    const { index, typename } = resolveXmsgBizPrimitive(input);
    return { ...makeXmsgPrimitiveTest(typename, options), index, bizIndex: index };
}

export async function sendXmsgBizPrimitiveTest(sock, jid, input, { direct = false, bypassDownload = true, messageId, ...options } = {}) {
    if (!sock?.relayMessage) throw new TypeError('sendXmsgBizPrimitiveTest: sock.relayMessage wajib ada');
    const test = makeXmsgBizPrimitiveTest(input, { direct, ...options });
    const id = messageId || randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    await sock.relayMessage(jid, test.message, { messageId: id });
    if (!direct && bypassDownload) await sendRichBypassEdit(sock, jid, { key: { id }, message: test.message });
    return { ...test, key: { remoteJid: jid, fromMe: true, id } };
}

export const XMSG_TYPENAMES_7 = [
    'XMSGGenAIUnifiedResponse',
    'XMSGGenAIJarvisPayload',
    'GenAIUnifiedResponse',
    'GenAINestedUnifiedResponse',
    'GenAIDashManifestResponse',
    'GenAIProgressiveUrlResponse',
    'GenAIVideoDeliveryResponse'
];

export const resolveXmsgTypename = (input) => {
    if (typeof input === 'number' || /^\d+$/.test(String(input).trim())) {
        const index = Number(input);
        if (index < 1 || index > XMSG_TYPENAMES_7.length) throw new RangeError(`Nomor typename 1-${XMSG_TYPENAMES_7.length}`);
        return { index, typename: XMSG_TYPENAMES_7[index - 1] };
    }
    const name = String(input || '').trim().toLowerCase();
    const typename = XMSG_TYPENAMES_7.find((item) =>
        item.toLowerCase() === name ||
        item.replace(/^(XMSG)?GenAI/, '').toLowerCase() === name ||
        item.replace(/^(XMSG)?GenAI|Response$|Payload$/g, '').toLowerCase() === name);
    if (!typename) throw new TypeError(`Typename XMSG tidak dikenal: ${input}`);
    return { index: XMSG_TYPENAMES_7.indexOf(typename) + 1, typename };
};

const xmsgTypenameExtra = (typename) => {
    const base = {
        title: `Muse · ${typename}`,
        text: `XMSG typename Muse: ${typename}`,
        body: `Render test ${typename}`,
        url: 'https://github.com/RennZSync/baileys'
    };
    if (typename === 'XMSGGenAIJarvisPayload') return { ...base, payload: { ...base } };
    if (typename === 'GenAINestedUnifiedResponse') return { ...base, nested_response: { __typename: 'GenAIUnifiedResponse', ...base } };
    if (typename === 'GenAIDashManifestResponse') return { ...base, manifest_url: base.url, dash_manifest_url: base.url };
    if (typename === 'GenAIProgressiveUrlResponse') return { ...base, progressive_url: base.url };
    if (typename === 'GenAIVideoDeliveryResponse') return { ...base, video_url: base.url, delivery_url: base.url };
    return base;
};

export function makeXmsgTypenameTest(input, { direct = false, disclaimerText = '~ RennZ & Lynna', botJid, responseId } = {}) {
    const { index, typename } = resolveXmsgTypename(input);
    const section = richSection(prim('GenAILabelPrimitive', {
        label: typename,
        title: `Tes typename ${index}. ${typename}`,
        text: `XMSG typename Muse: ${typename}`
    }));
    const built = buildRichSectionsMessage([section], {
        title: `Tes typename ${index}. ${typename}`,
        disclaimerText,
        botJid,
        responseId,
        unifiedTypename: typename,
        unifiedExtra: xmsgTypenameExtra(typename)
    });
    let message = built;
    if (direct) {
        const rich = built.botForwardedMessage.message.richResponseMessage;
        message = {
            messageContextInfo: {
                ...built.messageContextInfo,
                botMetadata: { ...built.messageContextInfo.botMetadata, richResponseSourcesMetadata: { sources: [] } }
            },
            richResponseMessage: { ...rich, contextInfo: {} }
        };
    }
    return { index, name: typename, typename, section, direct, message };
}

export async function sendXmsgTypenameTest(sock, jid, input, { direct = false, bypassDownload = true, messageId, ...options } = {}) {
    if (!sock?.relayMessage) throw new TypeError('sendXmsgTypenameTest: sock.relayMessage wajib ada');
    const test = makeXmsgTypenameTest(input, { direct, ...options });
    const id = messageId || randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    await sock.relayMessage(jid, test.message, { messageId: id });
    if (!direct && bypassDownload) await sendRichBypassEdit(sock, jid, { key: { id }, message: test.message });
    return { ...test, key: { remoteJid: jid, fromMe: true, id } };
}


export const WA_BETA_FINDINGS_2026_12 = Object.freeze([
    { id: 'loop-short-videos', name: 'Loop short videos otomatis', category: 'media', status: 'rolling-out', platform: 'android', version: '2.27.1.5', date: '2026-12-22', source: 'https://wabetainfo.com/whatsapp-is-rolling-out-a-feature-to-loop-short-videos-on-android/', evidence: 'WABetaInfo', baileys: 'bukan-baileys', note: 'pengaturan klien chat settings, default aktif, hanya video pendek; tidak ada field proto terkonfirmasi' },
    { id: 'email-reminders', name: 'Email reminders aktivitas terlewat', category: 'account', status: 'rolling-out', platform: 'android+ios', version: 'latest-beta', date: '2026-12-21', source: 'https://wabetainfo.com/whatsapp-is-rolling-out-email-reminders-on-android-and-ios/', evidence: 'WABetaInfo', baileys: 'pantau', note: 'opsional default mati, wajib email terhubung, laporan jumlah chat/panggilan/grup tanpa isi pesan; UI/server, tidak ada field proto terkonfirmasi' },
    { id: 'instant-zaps', name: 'Instant photos/videos (Zaps)', category: 'media', status: 'rolling-out', platform: 'android', version: '2.26.49.8', date: '2026-12-20', source: 'https://wabetainfo.com/whatsapp-introduces-instant-photos-and-videos-on-android/', evidence: 'WABetaInfo + proto instantImageMessage/instantVideoMessage', baileys: 'helper-zap', note: 'beberapa negara, swipe up kamera, 12 filter, video maks 12 detik, replay bebas, hilang 24 jam, screenshot diblokir di klien' },
    { id: 'ios-chat-bar', name: 'Redesigned chat bar iOS', category: 'ui', status: 'rolling-out', platform: 'ios', date: '2026-12-18', evidence: 'WABetaInfo roundup 2026-12-20', baileys: 'bukan-baileys', note: 'Liquid Glass, text field lebar penuh; murni UI klien' },
    { id: 'emoji-keyboard', name: 'Redesigned emoji/GIF/sticker keyboard', category: 'ui', status: 'beta-2.27.1.3', date: '2026-12-19', evidence: 'WABetaInfo', baileys: 'bukan-baileys', note: 'murni UI klien' },
    { id: 'chat-themes-2027', name: 'Chat themes 2027', category: 'theme', status: 'rolling-out', date: '2026-12-17', evidence: 'WABetaInfo', baileys: 'preset-sebagian', note: 'preset tema sudah ditimbun, tema festif spesifik belum ada bukti field' },
    { id: 'call-screening', name: 'Call screening nomor tak dikenal', category: 'call', status: 'rolling-out', date: '2026-12-15', evidence: 'WABetaInfo', baileys: 'pantau', note: 'ring/screen/silence, belum ada field proto/IQ terkonfirmasi' },
    { id: 'calendar-call', name: 'Calendar integration call link', category: 'call', status: 'rolling-out', date: '2026-12-14', evidence: 'WABetaInfo', baileys: 'pantau', note: 'Android + iOS 26.48.10.71, Google Calendar/Outlook, tamu non-WA masuk waiting room; permukaan companion/kalender' },
    { id: 'original-quality', name: 'Original quality media (Plus)', category: 'media', status: 'rolling-out', date: '2026-12-11', evidence: 'WABetaInfo', baileys: 'pantau', note: 'label MAX belum ada field proto, jangan dikarang' },
    { id: 'channel-insights', name: 'Channel insights per update', category: 'channel', status: 'beta', date: '2026-12-11', evidence: 'WABetaInfo', baileys: 'pantau', note: 'views/reactions/forwards/stars, query belum terbukti' },
    { id: 'scheduled-status', name: 'Scheduled status s.d. 27 hari', category: 'status', status: 'development', date: '2026-12-11', evidence: 'WABetaInfo', baileys: 'pantau', note: 'fondasi scheduled ada, permukaan status belum' },
    { id: 'post-quantum', name: 'Post-quantum encryption', category: 'security', status: 'beta', date: '2026-12-11', evidence: 'WABetaInfo', baileys: 'pantau', note: 'jangan sentuh kriptografi sesi tanpa bukti protokol' },
    { id: 'rich-group-description', name: 'Rich group description', category: 'group', status: 'beta', date: '2026-12-11', evidence: 'WABetaInfo', baileys: 'pantau', note: 'links/lists/rich text, field belum terkonfirmasi' },
    { id: 'username-key-6', name: 'Username key 6 karakter', category: 'privacy', status: 'beta', date: '2026-12-04', evidence: 'WABetaInfo', baileys: 'helper-username-ada', note: 'validasi username sudah ada' },
    { id: 'airich-2.27.1.12', name: 'AiRich primitive baru 2.27.1.12 Beta', category: 'rich', status: 'beta', date: '2026-12-21', evidence: 'info RexxHayanasi + registry APK 2.27.1.71', baileys: 'helper-airichprim', note: '15 primitive, field best-effort' },
    { id: 'xmsg-63-7', name: 'XMSG 63 primitive + 7 typename unified response', category: 'rich', status: 'beta', date: '2026-12-21', evidence: 'daftar pengguna + registry APK/fork legacy', baileys: 'helper-xmsgprim-xmsgtypename', note: 'render nunggu tes WA asli' }
]);

export const getWaBetaFindings = (category) => category
    ? WA_BETA_FINDINGS_2026_12.filter((item) => item.category === category)
    : [...WA_BETA_FINDINGS_2026_12];
