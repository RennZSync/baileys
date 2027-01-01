/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { getNativeFlowNameByButtonName, nativeFlowButton } from './native-flow.js';
import { buildGalaxyFlowButton } from './galaxy-form.js';
import { buildFormNativeFlow, FORM_NATIVE_FLOW, parseFormAnswers } from './form-message.js';
import { FLOW_NAME, ORDER_RESPONSE_NAME, getAdditionalNode } from '../WABinary/generic-utils.js';
import { jidDecode } from '../WABinary/jid-utils.js';

const MIXED_NATIVE_FLOW = 'mixed';
const MAX_QUICK_REPLY_BUTTONS = 10;
const MAX_CTA_BUTTONS = 3;

export const buildNativeFlowButton = button => {
    if (!('type' in button)) {
        const { name, buttonParamsJson, params, ...rest } = button;
        return {
            name,
            buttonParamsJson: buttonParamsJson ?? JSON.stringify(params ?? rest)
        };
    }
    switch (button.type) {
        case 'quick_reply':
            return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: button.text, id: button.id }) };
        case 'cta_url': {
            const webview = button.webviewInteraction ?? button.webview_interaction;
            return {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                    display_text: button.text,
                    url: button.url,
                    ...(button.merchantUrl || button.merchant_url || webview
                        ? { merchant_url: button.merchantUrl || button.merchant_url || button.url }
                        : {}),
                    ...(webview ? { webview_presentation: button.webviewPresentation || button.webview_presentation || 'full', webview_interaction: true } : {})
                })
            };
        }
        case 'cta_catalog':
            return { name: 'cta_catalog', buttonParamsJson: JSON.stringify(catalogParams(button)) };
        case 'catalog_message':
            return { name: 'catalog_message', buttonParamsJson: JSON.stringify(catalogParams(button, true)) };
        case 'cta_call':
            return {
                name: 'cta_call',
                buttonParamsJson: JSON.stringify({ display_text: button.text, phone_number: button.phoneNumber })
            };
        case 'cta_copy':
            return {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({ display_text: button.text, copy_code: button.code })
            };
        case 'single_select':
            if (!button.sections.some(section => section.rows.length)) {
                throw new Boom('single_select needs at least one row', { statusCode: 400 });
            }
            return {
                name: 'single_select',
                buttonParamsJson: JSON.stringify({
                    title: button.title,
                    sections: button.sections.map(section => ({
                        title: section.title,
                        ...(section.highlightLabel ? { highlight_label: section.highlightLabel } : {}),
                        rows: section.rows.map(row => ({
                            header: row.header ?? '',
                            title: row.title,
                            description: row.description ?? '',
                            id: row.id
                        }))
                    }))
                })
            };
        case 'galaxy_message':
            return buildGalaxyFlowButton(button);
        case 'send_location':
            return {
                name: 'send_location',
                buttonParamsJson: JSON.stringify(button.text ? { display_text: button.text } : {})
            };
        default:
            if (getNativeFlowNameByButtonName(button.type)) {
                const { type, ...params } = button;
                return nativeFlowButton(type, params);
            }
    }
};

export const catalogPhoneDigits = value => {
    const digits = String(value ?? '').replace(/\D/g, '');
    if (!digits) {
        throw new Boom('catalog business_phone_number is required (digits only, phone number not LID)', { statusCode: 400 });
    }
    return digits;
};
const catalogParams = (button, thumbnail = false) => ({
    business_phone_number: catalogPhoneDigits(button.businessPhoneNumber ?? button.business_phone_number ?? button.phone ?? button.phoneNumber),
    ...(button.catalogProductId || button.catalog_product_id
        ? { catalog_product_id: String(button.catalogProductId || button.catalog_product_id) }
        : {}),
    ...(thumbnail && (button.thumbnailProductRetailerId || button.thumbnail_product_retailer_id)
        ? { thumbnail_product_retailer_id: String(button.thumbnailProductRetailerId || button.thumbnail_product_retailer_id) }
        : {})
});
export const makeCtaCatalogButton = (options = {}) => ({
    name: 'cta_catalog',
    buttonParamsJson: JSON.stringify(catalogParams(options))
});
export const makeCatalogMessageContent = (options = {}) => {
    const header = options.header || (options.productHeader ? {
        hasMediaAttachment: true,
        productMessage: options.productHeader
    } : undefined);
    return {
        interactiveMessage: {
            ...(header ? { header } : {}),
            body: { text: options.body ?? options.text ?? 'Browse our catalog' },
            ...(options.footer ? { footer: { text: options.footer } } : {}),
            nativeFlowMessage: {
                messageVersion: 1,
                buttons: [{ name: 'catalog_message', buttonParamsJson: JSON.stringify(catalogParams(options, true)) }]
            },
            ...(options.contextInfo ? { contextInfo: options.contextInfo } : {})
        }
    };
};

const checkNativeFlowButtonGrouping = (buttons, logger) => {
    const first = buttons[0];
    if (!first) {
        return;
    }
    const firstIsQuickReply = first.name === 'quick_reply';
    const max = firstIsQuickReply ? MAX_QUICK_REPLY_BUTTONS : MAX_CTA_BUTTONS;
    const mixed = buttons.some(b => (b.name === 'quick_reply') !== firstIsQuickReply);
    if (mixed || buttons.length > max) {
        logger?.warn({ count: buttons.length, max, mixed }, 'native flow buttons break WhatsApp grouping rules; recipients may not see this message');
    }
};

const buildInteractiveHeader = async (header = {}, prepareMedia) => {
    const media = [header.image, header.video, header.document, header.location, header.imageMessage, header.videoMessage, header.documentMessage, header.productMessage].filter(m => m !== undefined);
    if (media.length > 1) {
        throw new Boom('An interactive header can carry only one of image, video, document or location', {
            statusCode: 400
        });
    }
    const result = {
        title: header.title,
        subtitle: header.subtitle,
        hasMediaAttachment: media.length === 1
    };
    if (header.image) {
        result.imageMessage = (await prepareMedia({ image: header.image })).imageMessage;
    }
    else if (header.video) {
        result.videoMessage = (await prepareMedia({ video: header.video })).videoMessage;
    }
    else if (header.document) {
        if (!header.mimetype) {
            throw new Boom('A document header needs a mimetype', { statusCode: 400 });
        }
        result.documentMessage = (await prepareMedia({
            document: header.document,
            mimetype: header.mimetype,
            fileName: header.fileName
        })).documentMessage;
    }
    else if (header.location) {
        result.locationMessage = header.location;
    }
    else if (header.imageMessage) {
        result.imageMessage = header.imageMessage;
    }
    else if (header.videoMessage) {
        result.videoMessage = header.videoMessage;
    }
    else if (header.documentMessage) {
        result.documentMessage = header.documentMessage;
    }
    else if (header.productMessage) {
        result.productMessage = header.productMessage;
    }
    else if (header.jpegThumbnail) {
        result.jpegThumbnail = header.jpegThumbnail;
    }
    return result;
};

export const mergeLimitedTimeOfferParams = (offer, existingParamsJson) => {
    if (!offer) {
        return existingParamsJson;
    }
    let baseParams = {};
    if (existingParamsJson) {
        try {
            const parsed = JSON.parse(existingParamsJson);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                baseParams = parsed;
            }
        }
        catch {
            baseParams = {};
        }
    }
    const expirationTime = offer.expirationTime instanceof Date ? offer.expirationTime.getTime() : offer.expirationTime;
    return JSON.stringify({
        ...baseParams,
        limited_time_offer: {
            text: offer.text,
            url: offer.url ?? '',
            ...(offer.copyCode !== undefined ? { copy_code: offer.copyCode } : {}),
            ...(expirationTime !== undefined ? { expiration_time: expirationTime } : {})
        }
    });
};

export const buildInteractiveMessage = async (options, prepareMedia, logger) => {
    const nativeFlow = options.nativeFlow ?? options.aiFlow;
    if ([nativeFlow, options.form, options.carousel].filter(Boolean).length !== 1) {
        throw new Boom('Set exactly one of interactive.nativeFlow, interactive.form or interactive.carousel', { statusCode: 400 });
    }
    const message = {};
    const header = typeof options.header === 'string' ? { title: options.header } : options.header;
    const body = typeof options.body === 'string' ? options.body : options.body?.text;
    const footer = typeof options.footer === 'string' ? options.footer : options.footer?.text;
    if (header) {
        message.header = await buildInteractiveHeader(header, prepareMedia);
    }
    if (body !== undefined) {
        message.body = { text: body };
    }
    if (footer !== undefined) {
        message.footer = { text: footer };
    }
    if (nativeFlow) {
        const buttons = nativeFlow.buttons.map(buildNativeFlowButton);
        checkNativeFlowButtonGrouping(buttons, logger);
        message.nativeFlowMessage = {
            buttons,
            messageParamsJson: mergeLimitedTimeOfferParams(nativeFlow.limitedTimeOffer, nativeFlow.messageParamsJson),
            messageVersion: nativeFlow.messageVersion ?? 1
        };
    }
    else if (options.form) {
        message.nativeFlowMessage = buildFormNativeFlow(options.form);
    }
    else if (options.carousel) {
        const { cards } = options.carousel;
        if (!cards.length) {
            throw new Boom('A carousel needs at least one card', { statusCode: 400 });
        }
        message.carouselMessage = {
            cards: await Promise.all(cards.map(async card => {
                const header = await buildInteractiveHeader(card.header, prepareMedia);
                if (!header.imageMessage && !header.videoMessage && !header.productMessage) {
                    throw new Boom('Each carousel card needs an image or video header', { statusCode: 400 });
                }
                const buttons = card.buttons.map(buildNativeFlowButton);
                if (buttons.some(b => b.name === 'cta_catalog') && !buttons.some(b => b.name === 'cta_url')) {
                    logger?.warn?.('carousel card has cta_catalog without cta_url; phone may drop the card, pair cta_url + cta_catalog');
                }
                checkNativeFlowButtonGrouping(buttons, logger);
                return {
                    header,
                    body: card.body !== undefined ? { text: typeof card.body === 'string' ? card.body : card.body?.text } : undefined,
                    footer: card.footer !== undefined ? { text: typeof card.footer === 'string' ? card.footer : card.footer?.text } : undefined,
                    nativeFlowMessage: { buttons, messageVersion: 1 }
                };
            })),
            carouselCardType: options.carousel.cardType,
            messageVersion: options.carousel.messageVersion ?? 1
        };
    }
    return message;
};

const buildHeaderMedia = async (header, prepareMedia) => {
    const count = [header.image, header.video, header.document, header.location].filter(m => m !== undefined).length;
    if (count > 1) {
        throw new Boom('A header can carry only one of image, video, document or location', { statusCode: 400 });
    }
    if (header.image) {
        return { type: 'IMAGE', media: { imageMessage: (await prepareMedia({ image: header.image })).imageMessage } };
    }
    if (header.video) {
        return { type: 'VIDEO', media: { videoMessage: (await prepareMedia({ video: header.video })).videoMessage } };
    }
    if (header.document) {
        if (!header.mimetype) {
            throw new Boom('A document header needs a mimetype', { statusCode: 400 });
        }
        const { documentMessage } = await prepareMedia({
            document: header.document,
            mimetype: header.mimetype,
            fileName: header.fileName
        });
        return { type: 'DOCUMENT', media: { documentMessage } };
    }
    if (header.location) {
        return { type: 'LOCATION', media: { locationMessage: header.location } };
    }
    return undefined;
};

export const buildButtonsMessage = async (options, prepareMedia) => {
    const message = {
        contentText: options.body,
        footerText: options.footer,
        buttons: buildReplyButtons(options.buttons),
        headerType: proto.Message.ButtonsMessage.HeaderType.EMPTY
    };
    const header = options.header && (await buildHeaderMedia(options.header, prepareMedia));
    if (header) {
        Object.assign(message, header.media);
        message.headerType = proto.Message.ButtonsMessage.HeaderType[header.type];
    }
    else if (options.header?.title) {
        message.text = options.header.title;
        message.headerType = proto.Message.ButtonsMessage.HeaderType.TEXT;
    }
    return message;
};

export const buildTemplateMessage = async (options, prepareMedia) => {
    const template = {
        hydratedContentText: options.body,
        hydratedFooterText: options.footer,
        hydratedButtons: buildTemplateButtons(options.buttons),
        templateId: options.templateId
    };
    const header = options.header && (await buildHeaderMedia(options.header, prepareMedia));
    if (header) {
        Object.assign(template, header.media);
    }
    else if (options.header?.title) {
        template.hydratedTitleText = options.header.title;
    }
    return { hydratedTemplate: template, hydratedFourRowTemplate: template, templateId: options.templateId };
};

export const buildListMessage = options => ({
    title: options.title,
    description: options.body,
    buttonText: options.buttonText,
    footerText: options.footer,
    listType: proto.Message.ListMessage.ListType.SINGLE_SELECT,
    sections: buildListSections(options.sections)
});

export const buildReplyButtons = buttons => {
    if (!buttons.length) {
        throw new Boom('buttons must not be empty', { statusCode: 400 });
    }
    return buttons.map(button => 'text' in button && 'id' in button
        ? {
            buttonId: button.id,
            buttonText: { displayText: button.text },
            type: proto.Message.ButtonsMessage.Button.Type.RESPONSE
        }
        : { type: proto.Message.ButtonsMessage.Button.Type.RESPONSE, ...button });
};

export const buildTemplateButtons = buttons => {
    if (!buttons.length) {
        throw new Boom('templateButtons must not be empty', { statusCode: 400 });
    }
    return buttons.map((button, index) => {
        if (!('type' in button)) {
            return { index, ...button };
        }
        switch (button.type) {
            case 'quick_reply':
                return { index, quickReplyButton: { displayText: button.text, id: button.id } };
            case 'url':
                return { index, urlButton: { displayText: button.text, url: button.url } };
            case 'call':
                return { index, callButton: { displayText: button.text, phoneNumber: button.phoneNumber } };
        }
    });
};

export const buildListSections = sections => {
    if (!sections.some(section => section.rows.length)) {
        throw new Boom('A list needs at least one row', { statusCode: 400 });
    }
    return sections.map(section => ({
        title: section.title,
        rows: section.rows.map(row => 'id' in row
            ? { rowId: row.id, title: row.title, description: row.description }
            : { rowId: row.rowId, title: row.title, description: row.description })
    }));
};

export const buildNativeFlowResponse = options => ({
    body: { text: options.body ?? '' },
    nativeFlowResponseMessage: {
        name: options.name,
        paramsJson: options.paramsJson ?? JSON.stringify(options.params ?? {}),
        version: options.version ?? 1
    }
});

const KNOWN_FLOW_NAMES = new Set([
    'review_and_pay',
    'payment_info',
    'review_order',
    'order_status',
    'payment_status',
    'payment_method',
    'open_webview',
    'message_with_link_status',
    'cta_url',
    'cta_call',
    'quick_reply',
    'catalog_message',
    'cta_catalog',
    'cta_copy',
    'galaxy_message',
    'payment_reminder',
    'booking_confirmation',
    'booking_status',
    'call_permission_request',
    'payment_request',
    'api_signup',
    'inapp_signup',
    'cta_app',
    'form_message',
    'split_payment',
    'offer_payment_account',
    'br_payment_state',
    'send_location',
    'wa_payment_transaction_details',
    'automated_greeting_message_view_catalog',
    'menu_options',
    'a2ui_reply_action',
    'account_authentication_request',
    'address_message',
    'mpm',
    'cta_reminder',
    'cta_app_link',
    'cta_pix_code_copy',
    'review_and_pay_v2',
    'send_payment',
    'landline_call',
    'video_call',
    'voice_call',
    'view_product',
    'appointment',
    'agent_api_key',
    'psi_nux_opt_in',
    'psi_tos_opt_in',
    'psi_opt_outs',
    'request_contact_info',
    'otp',
    'payment_key_info',
    'wa_payment_fbpin_reset',
    'payments_care_csat',
    'wa_payment_learn_more',
    'offsite_card_pay',
    'location_request_message',
    'ctwa_lightweight_conversation_feedback'
]);

const nativeFlowByButtonName = name => {
    if (!name || !KNOWN_FLOW_NAMES.has(name)) {
        return MIXED_NATIVE_FLOW;
    }
    return getNativeFlowNameByButtonName(name) ?? MIXED_NATIVE_FLOW;
};

export const getNativeFlowName = content => {
    const interactive = content?.interactiveMessage;
    const buttons = interactive?.nativeFlowMessage?.buttons;
    if (buttons?.length) {
        const names = buttons.map(b => b?.name);
        const quick = names.filter(n => n === 'quick_reply').length;
        if ((quick && quick < names.length) || quick > 10 || (!quick && names.length > 3) || names.some(n => nativeFlowByButtonName(n) === MIXED_NATIVE_FLOW)) {
            return MIXED_NATIVE_FLOW;
        }
        return nativeFlowByButtonName(buttons[0].name);
    }
    const legacyButtons = content?.buttonsMessage?.buttons;
    if (legacyButtons?.length === 1 && legacyButtons[0].nativeFlowInfo?.name) {
        return nativeFlowByButtonName(legacyButtons[0].nativeFlowInfo.name);
    }
    if (interactive && !interactive.shopStorefrontMessage) {
        return MIXED_NATIVE_FLOW;
    }
    return undefined;
};

const unwrap = content => {
    for (let i = 0; i < 5 && content; i++) {
        const inner = content.ephemeralMessage ||
            content.viewOnceMessage ||
            content.viewOnceMessageV2 ||
            content.viewOnceMessageV2Extension ||
            content.documentWithCaptionMessage ||
            content.editedMessage ||
            content.futureProofMessage ||
            content.spoilerMessage ||
            content.groupStatusMessage ||
            content.groupStatusMessageV2 ||
            content.botForwardedMessage ||
            content.deviceSentMessage;
        if (!inner?.message) {
            break;
        }
        content = inner.message;
    }
    return content;
};

const CTA_COPY_NATIVE_FLOW = 'cta_copy';
const BUSINESS_PLATFORMS = new Set(['smba', 'smbi', 'business', 'wa_business', 'whatsapp_business']);

export const isBusinessPlatform = platform => BUSINESS_PLATFORMS.has(String(platform || '').toLowerCase());

const firstFlowButton = content => {
    const flow = content?.interactiveMessage?.nativeFlowMessage;
    if (flow?.buttons?.length) return { button: flow.buttons[0], flow };
    const cards = content?.interactiveMessage?.carouselMessage?.cards || [];
    for (const card of cards) {
        const cardFlow = card?.nativeFlowMessage;
        if (cardFlow?.buttons?.length) return { button: cardFlow.buttons[0], flow: cardFlow };
    }
    return { button: undefined, flow };
};

const numericMetadata = (flow, options) => {
    const metadata = {};
    let params = {};
    try { params = JSON.parse(flow?.messageParamsJson || '{}') || {}; } catch {}
    for (const key of ['well_version', 'flow_message_version']) {
        const raw = options?.nativeFlowMetadata?.[key] ?? params[key];
        if (raw === undefined || raw === null || raw === '') continue;
        if (/^\d+$/.test(String(raw))) metadata[key] = String(raw);
        else options?.logger?.warn?.({ key, value: raw }, 'dropping non numeric native flow metadata');
    }
    return metadata;
};

export const getNativeFlowEnvelope = (content, options = {}) => {
    const unwrapped = unwrap(content) || content;
    const { button, flow } = firstFlowButton(unwrapped);
    const ctaCopy = button?.name === CTA_COPY_NATIVE_FLOW;
    const business = options.isBusiness ?? isBusinessPlatform(options.platform ?? options.accountType);
    const metadata = numericMetadata(flow, options);
    let name = options.nativeFlowName;
    if (!name) {
        name = button?.name === FORM_NATIVE_FLOW ? FORM_NATIVE_FLOW : MIXED_NATIVE_FLOW;
    }
    if (!name) return undefined;
    const version = name === FORM_NATIVE_FLOW
        ? undefined
        : name === MIXED_NATIVE_FLOW
            ? '9'
            : metadata.flow_message_version ?? (ctaCopy && name === CTA_COPY_NATIVE_FLOW ? String(flow?.messageVersion ?? 1) : '2');
    return { name, version, ctaCopy, business: !!business, metadata };
};

export const getNativeFlowNode = envelope => {
    const attrs = envelope.name === FORM_NATIVE_FLOW || envelope.version === undefined
        ? { name: envelope.name }
        : envelope.ctaCopy && envelope.name === CTA_COPY_NATIVE_FLOW
            ? { name: envelope.name, v: envelope.version }
            : { v: envelope.version, name: envelope.name };
    if (!Object.keys(envelope.metadata || {}).length || envelope.name === 'galaxy_message') {
        return { tag: 'native_flow', attrs };
    }
    return {
        tag: 'native_flow',
        attrs: { ...attrs, ...envelope.metadata },
        content: [{ tag: 'extensions_metadata', attrs: {} }]
    };
};

export const getBizNodeForMessage = (message, options = {}) => {
    const content = unwrap(message);
    if (!content) {
        return undefined;
    }
    if (content.listMessage) {
        return { tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] };
    }
    const flowButtons = [
        ...(content.interactiveMessage?.nativeFlowMessage?.buttons || []),
        ...(content.interactiveMessage?.carouselMessage?.cards || []).flatMap(card => card?.nativeFlowMessage?.buttons || [])
    ];
    if (flowButtons.length || content.interactiveMessage?.carouselMessage) {
        const names = flowButtons.map(b => b?.name?.toLowerCase()).filter(Boolean);
        if (names[0] === FORM_NATIVE_FLOW) {
            return getAdditionalNode(FORM_NATIVE_FLOW)[0];
        }
        return {
            tag: 'biz',
            attrs: {},
            content: [{
                tag: 'interactive',
                attrs: { type: 'native_flow', v: '1' },
                content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
            }]
        };
    }
    if (content.buttonsMessage) {
        return getAdditionalNode('buttons')[0];
    }
    return undefined;
};

const noCopyButtonPatch = new WeakSet();

const hasCopyButton = message => !!message?.nativeFlowMessage?.buttons?.some(button => button.name === CTA_COPY_NATIVE_FLOW);

const hasHeaderMedia = header => !!(header?.imageMessage || header?.videoMessage || header?.documentMessage || header?.locationMessage || header?.productMessage);

const parseCopyButtonParams = button => {
    try {
        const parsed = JSON.parse(button?.buttonParamsJson ?? '');
        if (typeof parsed?.copy_code !== 'string' || !parsed.copy_code) {
            return undefined;
        }
        return {
            displayText: typeof parsed.display_text === 'string' ? parsed.display_text : undefined,
            copyCode: parsed.copy_code
        };
    }
    catch {
        return undefined;
    }
};

const toCopyOfferMessage = message => {
    const buttons = message.nativeFlowMessage?.buttons ?? [];
    if (hasHeaderMedia(message.header) || message.nativeFlowMessage?.messageParamsJson) {
        return undefined;
    }
    const copyIndex = buttons.findIndex(button => button.name === CTA_COPY_NATIVE_FLOW);
    if (copyIndex < 0) {
        return undefined;
    }
    const parsed = parseCopyButtonParams(buttons[copyIndex]);
    if (!parsed) {
        return undefined;
    }
    return {
        ...message,
        ...(message.header ? { header: { ...message.header, title: undefined } } : {}),
        nativeFlowMessage: {
            ...message.nativeFlowMessage,
            buttons: buttons.filter((_, index) => index !== copyIndex),
            messageParamsJson: JSON.stringify({
                limited_time_offer: {
                    text: message.header?.title || parsed.displayText || 'Copy code',
                    url: '',
                    copy_code: parsed.copyCode
                }
            })
        }
    };
};

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const containsWholeValue = (text, value, extraChars) => new RegExp(`(?<![A-Za-z0-9_${extraChars}])${escapeRegExp(value)}(?![A-Za-z0-9_${extraChars}])`).test(text);

const withoutOfferCard = (message, buttons, paramsJson, bodyText) => {
    let remainingParams;
    try {
        const parsed = JSON.parse(paramsJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const { limited_time_offer, ...rest } = parsed;
            remainingParams = Object.keys(rest).length ? JSON.stringify(rest) : undefined;
        }
    }
    catch {
        remainingParams = undefined;
    }
    const nativeFlowMessage = { ...message.nativeFlowMessage, buttons };
    if (remainingParams !== undefined) {
        nativeFlowMessage.messageParamsJson = remainingParams;
    }
    else {
        delete nativeFlowMessage.messageParamsJson;
    }
    return {
        ...message,
        ...(bodyText !== undefined ? { body: { ...message.body, text: bodyText } } : {}),
        nativeFlowMessage
    };
};

const toLinkedDeviceOfferMessage = message => {
    const paramsJson = message.nativeFlowMessage?.messageParamsJson;
    if (!paramsJson) {
        return undefined;
    }
    let offer;
    try {
        const parsed = JSON.parse(paramsJson);
        if (parsed?.limited_time_offer && typeof parsed.limited_time_offer === 'object') {
            offer = parsed.limited_time_offer;
        }
    }
    catch {
        return undefined;
    }
    if (!offer) {
        return undefined;
    }
    const buttons = message.nativeFlowMessage?.buttons ?? [];
    const canAddButton = buttons.length < MAX_CTA_BUTTONS && !buttons.some(button => button.name === 'quick_reply');
    const displayText = typeof offer.text === 'string' && offer.text ? offer.text : 'Copy code';
    const copyCode = typeof offer.copy_code === 'string' && offer.copy_code ? offer.copy_code : undefined;
    const offerUrl = typeof offer.url === 'string' && offer.url ? offer.url : undefined;
    if (copyCode) {
        const sameCopy = buttons.some(button => parseCopyButtonParams(button)?.copyCode === copyCode);
        if (sameCopy) {
            return withoutOfferCard(message, buttons, paramsJson);
        }
        const label = displayText.includes(copyCode) ? displayText : `${displayText}: ${copyCode}`;
        if (canAddButton) {
            return withoutOfferCard(message, [...buttons, {
                name: CTA_COPY_NATIVE_FLOW,
                buttonParamsJson: JSON.stringify({ display_text: label, copy_code: copyCode })
            }], paramsJson);
        }
        const body = message.body?.text ?? '';
        const nextBody = containsWholeValue(body, copyCode, '-') ? undefined : body ? `${body}\n\n${label}` : label;
        if (buttons.some(button => button.name === CTA_COPY_NATIVE_FLOW)) {
            return withoutOfferCard(message, buttons, paramsJson, nextBody);
        }
        return nextBody === undefined ? undefined : { ...message, body: { ...message.body, text: nextBody } };
    }
    if (offerUrl) {
        const sameUrl = buttons.some(button => {
            if (button.name !== 'cta_url') {
                return false;
            }
            try {
                return JSON.parse(button.buttonParamsJson ?? '')?.url === offerUrl;
            }
            catch {
                return false;
            }
        });
        if (sameUrl) {
            return undefined;
        }
        if (canAddButton) {
            return {
                ...message,
                nativeFlowMessage: {
                    ...message.nativeFlowMessage,
                    buttons: [...buttons, {
                        name: 'cta_url',
                        buttonParamsJson: JSON.stringify({ display_text: displayText, url: offerUrl, merchant_url: offerUrl })
                    }]
                }
            };
        }
        const body = message.body?.text ?? '';
        if (containsWholeValue(body, offerUrl, '/:.?#&=%~+-')) {
            return undefined;
        }
        const line = `${displayText}: ${offerUrl}`;
        return { ...message, body: { ...message.body, text: body ? `${body}\n\n${line}` : line } };
    }
    return undefined;
};

export const patchInteractiveMessageForDevice = (message, recipientJid) => {
    if (!message || typeof message !== 'object') {
        return message;
    }
    if (message.deviceSentMessage?.message) {
        const patchedInner = patchInteractiveMessageForDevice(message.deviceSentMessage.message, recipientJid);
        return patchedInner === message.deviceSentMessage.message
            ? message
            : { ...message, deviceSentMessage: { ...message.deviceSentMessage, message: patchedInner } };
    }
    const interactive = message.interactiveMessage;
    if (!interactive || noCopyButtonPatch.has(interactive)) {
        return message;
    }
    if ((jidDecode(recipientJid)?.device ?? 0) > 0) {
        const forLinked = toLinkedDeviceOfferMessage(interactive);
        return forLinked ? { ...message, interactiveMessage: forLinked } : message;
    }
    if (!hasCopyButton(interactive)) {
        return message;
    }
    const asOffer = toCopyOfferMessage(interactive);
    if (asOffer) {
        return { ...message, interactiveMessage: asOffer };
    }
    const { messageContextInfo, ...inner } = message;
    return {
        documentWithCaptionMessage: { message: inner },
        ...(messageContextInfo ? { messageContextInfo } : {})
    };
};

export const applyCopyButtonFormat = (interactiveMessage, nativeFlow, logger) => {
    const format = nativeFlow?.copyButtonFormat ?? 'auto';
    if (nativeFlow && hasCopyButton(interactiveMessage)) {
        if (format === 'interactive') {
            noCopyButtonPatch.add(interactiveMessage);
            return { interactiveMessage };
        }
        if (format === 'offer') {
            const asOffer = toCopyOfferMessage(interactiveMessage);
            if (asOffer) {
                noCopyButtonPatch.add(asOffer);
                return { interactiveMessage: asOffer };
            }
            logger?.warn('copyButtonFormat "offer" applies only to a text-only cta_copy message without custom messageParamsJson');
            noCopyButtonPatch.add(interactiveMessage);
            return { interactiveMessage };
        }
        if (format === 'wrapped') {
            if (!hasHeaderMedia(interactiveMessage.header)) {
                logger?.warn('a wrapped text-only cta_copy message is hidden on consumer Android in 1:1 chats from non-enterprise accounts; add header media or use copyButtonFormat "auto" / "offer"');
            }
            return { documentWithCaptionMessage: { message: { interactiveMessage } } };
        }
    }
    return { interactiveMessage };
};

export const buildInteractiveContent = async (options, prepareMedia, logger) => {
    const interactiveMessage = await buildInteractiveMessage(options, prepareMedia, logger);
    return applyCopyButtonFormat(interactiveMessage, options.nativeFlow ?? options.aiFlow, logger);
};

const isWebMessageInfo = value => 'key' in value || 'message' in value;

export const getInteractiveResponse = message => {
    if (!message) {
        return undefined;
    }
    const content = unwrap(isWebMessageInfo(message) ? message.message : message);
    if (!content) {
        return undefined;
    }
    const quoted = contextInfo => ({
        quotedId: contextInfo?.stanzaId ?? undefined,
        quotedParticipant: contextInfo?.participant ?? undefined
    });
    if (content.buttonsResponseMessage) {
        const res = content.buttonsResponseMessage;
        return {
            type: 'buttons',
            id: res.selectedButtonId ?? '',
            text: res.selectedDisplayText ?? '',
            ...quoted(res.contextInfo)
        };
    }
    if (content.templateButtonReplyMessage) {
        const res = content.templateButtonReplyMessage;
        return {
            type: 'template',
            id: res.selectedId ?? '',
            text: res.selectedDisplayText ?? '',
            index: res.selectedIndex ?? 0,
            carouselCardIndex: res.selectedCarouselCardIndex ?? undefined,
            ...quoted(res.contextInfo)
        };
    }
    if (content.listResponseMessage) {
        const res = content.listResponseMessage;
        return {
            type: 'list',
            id: res.singleSelectReply?.selectedRowId ?? '',
            title: res.title ?? '',
            description: res.description ?? undefined,
            ...quoted(res.contextInfo)
        };
    }
    if (content.interactiveResponseMessage) {
        const res = content.interactiveResponseMessage;
        const flow = res.nativeFlowResponseMessage;
        let params;
        try {
            params = flow?.paramsJson ? JSON.parse(flow.paramsJson) : undefined;
        }
        catch {
            params = undefined;
        }
        const id = params && typeof params === 'object' && typeof params.id === 'string'
            ? params.id
            : undefined;
        return {
            type: 'native_flow',
            name: flow?.name ?? '',
            version: flow?.version ?? undefined,
            paramsJson: flow?.paramsJson ?? undefined,
            params,
            ...(flow?.name === FORM_NATIVE_FLOW ? { answers: parseFormAnswers(params) } : {}),
            id,
            text: res.body?.text ?? '',
            ...quoted(res.contextInfo)
        };
    }
    return undefined;
};
