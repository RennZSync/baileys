import { proto } from '../../WAProto/index.js'

// Tambahan bentuk pesan: ditulis sebagai konten `raw` (sudah berbentuk proto) supaya langsung bisa dikirim lewat sock.sendMessage.

const need = (value, name) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new TypeError(`${name} must be an object`)
    }
    return value
}

/** { flowReply: { name, text, paramsJson, version } } -> balasan native flow */
export const makeFlowReplyMessage = input => {
    const data = need(input, 'flowReply')
    if (!data.name) throw new TypeError('flowReply.name is required')
    return {
        interactiveResponseMessage: proto.Message.InteractiveResponseMessage.create({
            body: { format: data.format ?? proto.Message.InteractiveResponseMessage.Body.Format.DEFAULT, text: data.text ?? '' },
            nativeFlowResponseMessage: {
                name: data.name,
                paramsJson: typeof data.paramsJson === 'string' ? data.paramsJson : JSON.stringify(data.paramsJson ?? {}),
                version: data.version ?? 1
            }
        })
    }
}

/** { pollResult: { name, votes: [{ name, voteCount }], pollType: 0 | 1 } } -> ringkasan hasil poll / kuis */
export const makePollResultMessage = input => {
    const data = need(input, 'pollResult')
    if (!Array.isArray(data.votes)) throw new TypeError('pollResult.votes must be an array')
    const snapshot = {
        name: data.name,
        pollVotes: data.votes.map(vote => ({ optionName: vote.name, optionVoteCount: parseInt(vote.voteCount, 10) || 0 }))
    }
    if (data.pollType === 1) {
        return { pollResultSnapshotMessageV3: proto.Message.PollResultSnapshotMessage.create({ ...snapshot, pollType: proto.Message.PollType.QUIZ }) }
    }
    return { pollResultSnapshotMessage: proto.Message.PollResultSnapshotMessage.create({ ...snapshot, pollType: proto.Message.PollType.POLL }) }
}

/** { paymentInviteServiceType: 1 | 2 | 3 } -> undangan pembayaran */
export const makePaymentInviteMessage = serviceType => ({
    paymentInviteMessage: proto.Message.PaymentInviteMessage.create({
        serviceType,
        expiryTimestamp: Math.floor(Date.now() / 1000) + 7 * 86400
    })
})

/** { adminInvite: { jid, name, caption, expiration, thumbnail } } -> undangan jadi admin saluran */
export const makeAdminInviteMessage = input => {
    const data = need(input, 'adminInvite')
    const jid = data.jid ?? data.newsletterJid
    if (!jid) throw new TypeError('adminInvite.jid is required')
    return {
        newsletterAdminInviteMessage: proto.Message.NewsletterAdminInviteMessage.create({
            newsletterJid: jid,
            newsletterName: data.name ?? data.newsletterName,
            jpegThumbnail: data.thumbnail ?? data.jpegThumbnail,
            caption: data.caption ?? data.text,
            inviteExpiration: data.expiration ?? data.inviteExpiration,
            contextInfo: data.contextInfo
        })
    }
}

/**
 * { text, footer, title, subtitle, interactiveButtons: [{ name, buttonParamsJson }] }
 * -> kartu tombol native flow. Node <biz> ditambahkan otomatis oleh relayMessage.
 */
export const makeInteractiveButtonsMessage = (input, content = {}) => {
    if (!Array.isArray(input) || !input.length) throw new TypeError('interactiveButtons must be a non-empty array')
    const buttons = input.map((button, index) => {
        if (!button?.name) throw new TypeError(`interactiveButtons[${index}].name is required`)
        return {
            name: button.name,
            buttonParamsJson: typeof button.buttonParamsJson === 'string' ? button.buttonParamsJson : JSON.stringify(button.buttonParamsJson ?? {})
        }
    })
    const interactiveMessage = proto.Message.InteractiveMessage.create({
        header: { title: content.title ?? '', subtitle: content.subtitle ?? '', hasMediaAttachment: false },
        body: { text: content.text ?? content.caption ?? '' },
        footer: content.footer ? { text: content.footer } : undefined,
        nativeFlowMessage: { buttons, messageParamsJson: content.messageParamsJson ?? '', messageVersion: 1 },
        contextInfo: content.contextInfo
    })
    return {
        viewOnceMessage: {
            message: {
                messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
                interactiveMessage
            }
        }
    }
}

export const prepareExtraMessageContent = content => {
    if (!content || typeof content !== 'object' || Array.isArray(content)) return content
    if (content.flowReply != null) return { raw: true, ...makeFlowReplyMessage(content.flowReply) }
    if (content.pollResult != null) return { raw: true, ...makePollResultMessage(content.pollResult) }
    if (content.paymentInviteServiceType != null) return { raw: true, ...makePaymentInviteMessage(content.paymentInviteServiceType) }
    if (content.adminInvite != null) return { raw: true, ...makeAdminInviteMessage(content.adminInvite) }
    if (content.interactiveButtons != null) return { raw: true, ...makeInteractiveButtonsMessage(content.interactiveButtons, content) }
    return content
}
