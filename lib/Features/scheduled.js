/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'crypto'
import { proto } from '../../WAProto/index.js'

export const SCHEDULED_MSG_META_TYPE = 'scheduled_message'
export const SCHEDULED_MSG_MAX_PER_CHAT = 30
export const SCHEDULED_MSG_MAX_MEDIA = 1
export const SCHEDULED_MSG_RESOURCE_LIMIT_NACK_CODE = 419
export const SCHEDULED_MSG_REVEAL_KEY_BYTES = 32
export const SCHEDULED_MSG_REVEAL_KEY_IV_BYTES = 12
export const SCHEDULED_MSG_REVEAL_KEY_RETENTION_DAYS = 30
export const SCHEDULED_MSG_TAG_BYTES = 16

export const SCHEDULED_MSG_WINDOW = Object.freeze({
    chat: { minSeconds: 600, maxSeconds: 1209600 },
    newsletter: { minSeconds: 600, maxSeconds: 2592000 }
})

export const generateRevealKey = () => randomBytes(SCHEDULED_MSG_REVEAL_KEY_BYTES)

export const generateRevealKeyId = () => randomUUID()

export const encryptWithRevealKey = (plaintext, revealKey) => {
    const key = Buffer.from(revealKey)
    if (key.length !== SCHEDULED_MSG_REVEAL_KEY_BYTES) {
        throw new TypeError(`reveal key must be ${SCHEDULED_MSG_REVEAL_KEY_BYTES} bytes`)
    }
    const encIv = randomBytes(SCHEDULED_MSG_REVEAL_KEY_IV_BYTES)
    const cipher = createCipheriv('aes-256-gcm', key, encIv)
    const body = Buffer.concat([cipher.update(Buffer.from(plaintext)), cipher.final()])
    return { encIv, encPayload: Buffer.concat([body, cipher.getAuthTag()]) }
}

export const decryptWithRevealKey = (encPayload, encIv, revealKey) => {
    const key = Buffer.from(revealKey)
    const payload = Buffer.from(encPayload)
    if (payload.length < SCHEDULED_MSG_TAG_BYTES) {
        throw new TypeError('encrypted payload is too short to carry an auth tag')
    }
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(encIv))
    decipher.setAuthTag(payload.subarray(payload.length - SCHEDULED_MSG_TAG_BYTES))
    return Buffer.concat([
        decipher.update(payload.subarray(0, payload.length - SCHEDULED_MSG_TAG_BYTES)),
        decipher.final()
    ])
}

export const buildConditionalRevealMessage = ({ encPayload, encIv, revealKeyId }) => ({
    conditionalRevealMessage: {
        conditionalRevealMessageType: proto.Message.ConditionalRevealMessage.ConditionalRevealMessageType.SCHEDULED_MESSAGE,
        encPayload: Buffer.from(encPayload),
        encIv: Buffer.from(encIv),
        revealKeyId
    }
})

export const encodeScheduledMessage = (message, revealKey = generateRevealKey()) => {
    const plaintext = proto.Message.encode(proto.Message.fromObject(message)).finish()
    const { encIv, encPayload } = encryptWithRevealKey(plaintext, revealKey)
    const revealKeyId = generateRevealKeyId()
    return {
        revealKey,
        revealKeyId,
        encIv,
        encPayload,
        message: buildConditionalRevealMessage({ encPayload, encIv, revealKeyId })
    }
}

export const decodeScheduledMessage = (conditionalRevealMessage, revealKey) => {
    const inner = conditionalRevealMessage?.conditionalRevealMessage ?? conditionalRevealMessage
    if (!inner?.encPayload || !inner?.encIv) {
        throw new TypeError('conditionalRevealMessage is missing encPayload or encIv')
    }
    return proto.Message.decode(decryptWithRevealKey(inner.encPayload, inner.encIv, revealKey))
}

export const buildScheduledMsgMetaNode = ({ kind = 'schedule', scheduledTimestampS, revealKeyId, revealKey }) => {
    if (!revealKeyId) {
        throw new TypeError('revealKeyId is required')
    }
    if (kind === 'schedule' && !revealKey) {
        throw new TypeError('scheduling requires the reveal key')
    }
    const attrs = { type: SCHEDULED_MSG_META_TYPE }
    if (kind === 'schedule') {
        if (!Number.isFinite(Number(scheduledTimestampS))) {
            throw new TypeError('scheduledTimestampS must be a unix timestamp in seconds')
        }
        attrs.st = String(Math.floor(Number(scheduledTimestampS)))
    }
    return {
        tag: 'meta',
        attrs,
        content: [{
            tag: 'key',
            attrs: { rkid: revealKeyId },
            content: kind === 'schedule' ? Buffer.from(revealKey) : undefined
        }]
    }
}

export const buildUnscheduleProtocolMessage = (key) => ({
    protocolMessage: {
        key,
        type: proto.Message.ProtocolMessage.Type.MESSAGE_UNSCHEDULE
    }
})

export const isScheduledTimeValid = (scheduledTimestampS, nowSeconds = Math.floor(Date.now() / 1000), window = SCHEDULED_MSG_WINDOW.chat) => {
    const rounded = Math.floor(nowSeconds / 60) * 60
    return scheduledTimestampS - rounded >= window.minSeconds && scheduledTimestampS - nowSeconds <= window.maxSeconds
}

export const decryptConditionalRevealMessage = (message, revealKey) => {
    const inner = decodeScheduledMessage(message, revealKey)
    const outerSecret = message?.messageContextInfo?.messageSecret
    const unwrapped = inner.associatedChildMessage?.message
    const result = unwrapped ? { ...unwrapped } : inner
    const contextInfo = inner.messageContextInfo || result.messageContextInfo
    if (contextInfo || outerSecret) {
        result.messageContextInfo = { ...contextInfo }
        if (!result.messageContextInfo.messageSecret && outerSecret) {
            result.messageContextInfo.messageSecret = outerSecret
        }
    }
    return result
}

export const parseScheduledRevealNotification = (data) => {
    const reveal = data?.xwa2_notify_scheduled_message_reveal
    if (reveal?.rkid) {
        const revealKey = reveal.rk ? Buffer.from(String(reveal.rk), 'base64url') : undefined
        if (!revealKey || revealKey.length !== SCHEDULED_MSG_REVEAL_KEY_BYTES) return undefined
        return { kind: 'reveal', revealKeyId: String(reveal.rkid), revealKey }
    }
    const post = data?.xwa2_notify_scheduled_message_post
    if (post?.rkid) {
        return { kind: 'post', revealKeyId: String(post.rkid), status: post.status }
    }
    return undefined
}

export const SCHEDULED_REVEAL_CACHE_MAX = 100
export const SCHEDULED_REVEAL_CACHE_MAX_BYTES = 8 * 1024 * 1024
export const createScheduledRevealCache = ({ maxEntries = SCHEDULED_REVEAL_CACHE_MAX, maxBytes = SCHEDULED_REVEAL_CACHE_MAX_BYTES, ttlMs = SCHEDULED_MSG_REVEAL_KEY_RETENTION_DAYS * 24 * 60 * 60 * 1000 } = {}) => {
    const pending = new Map()
    const orphans = new Map()
    let bytes = 0
    const prune = () => {
        const now = Date.now()
        for (const [id, entry] of pending) {
            if (now - entry.storedAt > ttlMs) {
                bytes -= entry.bytes
                pending.delete(id)
            }
        }
        for (const [id, entry] of orphans) {
            if (now - entry.storedAt > ttlMs) orphans.delete(id)
        }
        while (pending.size > maxEntries || bytes > maxBytes) {
            const first = pending.entries().next().value
            if (!first) break
            bytes -= first[1].bytes
            pending.delete(first[0])
        }
        while (orphans.size > maxEntries) orphans.delete(orphans.keys().next().value)
    }
    return {
        putPending(revealKeyId, entry) {
            prune()
            const size = Buffer.from(entry.message?.conditionalRevealMessage?.encPayload || []).length
            if (size > maxBytes) return false
            const old = pending.get(revealKeyId)
            if (old) bytes -= old.bytes
            pending.set(revealKeyId, { ...entry, bytes: size, storedAt: Date.now() })
            bytes += size
            prune()
            return pending.has(revealKeyId)
        },
        takePending(revealKeyId) {
            prune()
            const entry = pending.get(revealKeyId)
            if (entry) {
                bytes -= entry.bytes
                pending.delete(revealKeyId)
            }
            return entry
        },
        peekPending(revealKeyId) {
            prune()
            return pending.get(revealKeyId)
        },
        putOrphan(revealKeyId, revealKey) {
            prune()
            orphans.set(revealKeyId, { revealKey, storedAt: Date.now() })
            prune()
        },
        takeOrphan(revealKeyId) {
            prune()
            const entry = orphans.get(revealKeyId)
            orphans.delete(revealKeyId)
            return entry?.revealKey
        },
        get size() { return pending.size }
    }
}
