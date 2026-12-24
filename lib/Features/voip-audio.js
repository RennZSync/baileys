import { spawn } from 'child_process'
import { PassThrough } from 'stream'
import { pipeline } from 'stream/promises'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  AudioPlayerStatus,
  CallStatus,
  FRAME_SAMPLES,
  SAMPLE_RATE,
  StreamType,
  createAudioPlayer,
  createAudioResource
} from '../Voip/dist/index.js'

// Helper audio untuk call: ubah media jadi PCM, putar ke call, dan catat jejak call.

export const activePlayers = new WeakMap()

export function normalizeJidToken(raw = '') {
  const value = raw.trim()
  if (!value) return ''
  if (value.endsWith('@s.whatsapp.net') || value.endsWith('@lid') || value.endsWith('@g.us')) {
    return value
  }
  let digits = value.replace(/[^0-9]/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) digits = '62' + digits.slice(1)
  return `${digits}@s.whatsapp.net`
}

export function resolveTargets(m, targetText = '') {
  const cleaned = (typeof targetText === 'string' ? targetText : '').trim()
  const mentioned = Array.isArray(m.mentionedJid) ? m.mentionedJid.filter(Boolean) : []

  if (!cleaned) {
    if (mentioned.length) return mentioned
    if (m.quoted?.sender) return [m.quoted.sender]
    return []
  }

  if (cleaned.includes(',')) {
    const parts = cleaned.split(',').map(item => item.trim()).filter(Boolean)
    const jids = parts.map(normalizeJidToken).filter(Boolean)
    return jids.length ? jids : mentioned
  }

  if (mentioned.length && cleaned.split(/\s+/).every(tok => tok.startsWith('@'))) {
    return mentioned
  }

  const single = normalizeJidToken(cleaned)
  if (single) return [single]
  return mentioned
}

export function getMediaMime(msg) {
  if (!msg) return ''
  const mtype = msg.mediaType || msg.mtype || ''
  const inner = mtype && msg.mediaMessage?.[mtype]
  return msg.mimetype || inner?.mimetype || msg.msg?.mimetype || ''
}

export function isSupportedMediaMessage(msg) {
  if (!msg) return false
  const mtype = msg.mediaType || msg.mtype || ''
  const mime = getMediaMime(msg)
  if (/^(audio|video|ptv)Message$/i.test(mtype)) return true
  return /^(audio|video)\//i.test(mime) || /(ogg|opus|mp3|mpeg|wav|aac|m4a|mp4|webm)/i.test(mime)
}

function guessMediaExt(mime = '') {
  if (/ogg|opus/i.test(mime)) return '.ogg'
  if (/mpeg|mp3/i.test(mime)) return '.mp3'
  if (/mp4|m4a|aac/i.test(mime)) return '.m4a'
  if (/wav/i.test(mime)) return '.wav'
  if (/webm/i.test(mime)) return '.webm'
  return '.bin'
}

// Codec call WA tetap di dalam engine: PCM mono 16 kHz, opus/aac sumber tidak
// bisa diteruskan mentah. Yang disesuaikan per lagu: pilihan format sumber di
// scraper, lalu di sini probe codec/sample rate/channel/bitrate + level RMS,
// downmix stereo yang benar, kompresor, gain adaptif ke target RMS, limiter,
// dan resample kualitas tinggi ke 16 kHz.

const TARGET_MEAN_DB = -15
const SPEECH_MEAN_DB = -18

function runFfmpeg(args, timeoutMs = 60_000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    proc.stderr.on('data', chunk => {
      if (stderr.length < 16384) stderr += chunk.toString()
    })
    const timer = setTimeout(() => {
      proc.kill('SIGKILL')
      reject(new Error('FFmpeg timeout 60 detik saat decode audio'))
    }, timeoutMs)
    timer.unref?.()
    proc.once('error', err => {
      clearTimeout(timer)
      reject(err)
    })
    proc.once('close', code => {
      clearTimeout(timer)
      resolve({ code, stderr })
    })
  })
}

export function parseCallAudioInfo(stderr = '') {
  const stream = stderr.match(/Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?: Audio: ([^,]+), (\d+) Hz, ([^,]+)(?:, [^,]+)?(?:, (\d+) kb\/s)?/)
  if (!stream) return null
  const layout = stream[3].trim()
  const channels = layout === 'mono' ? 1
    : layout === 'stereo' ? 2
    : layout.startsWith('5.1') ? 6
    : layout.startsWith('7.1') ? 8
    : Number(layout.match(/(\d+) channels/)?.[1]) || 0
  const duration = stderr.match(/Duration: (\d+):(\d+):([\d.]+)(?:, start: [^,]*)?, bitrate: (\d+) kb\/s/)
  return {
    codec: stream[1].trim().split(' ')[0],
    sampleRate: Number(stream[2]),
    channels,
    bitrateKbps: Number(stream[4] || duration?.[4]) || 0,
    durationSec: duration ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]) : 0
  }
}

function isSpeechLike(info) {
  return !!info && info.channels <= 1 && info.bitrateKbps > 0 && info.bitrateKbps <= 40
}

function downmixFilter(info) {
  if (!info || info.channels <= 1) return ''
  if (info.channels === 2) return 'pan=mono|c0=0.5*c0+0.5*c1'
  if (info.channels === 6) return 'pan=mono|c0=0.4*c0+0.4*c1+0.6*c2+0.3*c4+0.3*c5'
  return ''
}

function dynamicsFilter(info) {
  const parts = []
  const downmix = downmixFilter(info)
  if (downmix) parts.push(downmix)
  if (isSpeechLike(info)) {
    parts.push('highpass=f=80')
  } else {
    parts.push('highpass=f=50', 'acompressor=threshold=0.125:ratio=3:attack=5:release=200')
  }
  return parts
}

export function buildCallAudioFilter(info, gainDb = 0, { soxr = true } = {}) {
  const parts = dynamicsFilter(info)
  if (gainDb) parts.push(`volume=${gainDb.toFixed(1)}dB`)
  parts.push('alimiter=limit=0.95')
  parts.push(soxr
    ? `aresample=${SAMPLE_RATE}:resampler=soxr:precision=28:dither_method=triangular_hp`
    : `aresample=${SAMPLE_RATE}:filter_size=64:cutoff=0.97:dither_method=triangular_hp`)
  return parts.join(',')
}

export async function probeCallAudio(inputPath) {
  const infoRun = await runFfmpeg(['-hide_banner', '-i', inputPath], 15_000).catch(() => null)
  const info = infoRun ? parseCallAudioInfo(infoRun.stderr) : null
  if (!info) return null
  const probe = await runFfmpeg([
    '-hide_banner', '-i', inputPath,
    '-af', [...dynamicsFilter(info), 'volumedetect'].join(','),
    '-ac', '1', '-f', 'null', '-'
  ]).catch(() => null)
  const meanDb = Number(probe?.stderr.match(/mean_volume:\s*(-?[\d.]+) dB/)?.[1])
  const maxDb = Number(probe?.stderr.match(/max_volume:\s*(-?[\d.]+) dB/)?.[1])
  const target = isSpeechLike(info) ? SPEECH_MEAN_DB : TARGET_MEAN_DB
  const gainDb = Number.isFinite(meanDb)
    ? Math.max(-12, Math.min(14, Math.round((target - meanDb) * 10) / 10))
    : 0
  return { ...info, meanDb: Number.isFinite(meanDb) ? meanDb : null, maxDb: Number.isFinite(maxDb) ? maxDb : null, gainDb, speech: isSpeechLike(info) }
}

async function transcodeToPcmFile(inputPath, outputPath, info) {
  const attempts = info
    ? [buildCallAudioFilter(info, info.gainDb, { soxr: true }), buildCallAudioFilter(info, info.gainDb, { soxr: false })]
    : []
  attempts.push('highpass=f=60,alimiter=limit=0.95')
  let lastError = ''
  for (const filter of attempts) {
    const { code, stderr } = await runFfmpeg([
      '-y', '-hide_banner', '-loglevel', 'error', '-i', inputPath,
      '-af', filter, '-f', 's16le', '-ar', String(SAMPLE_RATE), '-ac', '1', outputPath
    ])
    if (code === 0) return filter
    lastError = stderr.trim()
  }
  throw new Error(`FFmpeg gagal decode audio${lastError ? `: ${lastError}` : ''}`)
}

export async function ensureVoipTempDir() {
  const candidates = [
    process.env.VOIP_TMP_DIR,
    os.tmpdir(),
    path.join(process.cwd(), '.tmp-voip')
  ].filter(Boolean)
  let lastError = null
  for (const dir of candidates) {
    try {
      await fs.promises.mkdir(dir, { recursive: true })
      await fs.promises.access(dir, fs.constants.W_OK)
      return dir
    } catch (err) {
      lastError = err
    }
  }
  throw new Error(`Folder temp audio tidak bisa dibuat/ditulis: ${lastError?.message || lastError}`)
}

export async function bufferToPcmAudioSource(buffer, mime = '', title = 'audio', options = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new Error('File media audio kosong.')
  }

  const tmpDir = await ensureVoipTempDir()
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const rawPath = path.join(tmpDir, `voip-${id}${guessMediaExt(mime)}`)
  const pcmPath = path.join(tmpDir, `voip-${id}.pcm`)
  const paddedPath = path.join(tmpDir, `voip-${id}-pad.pcm`)
  const cleanup = async () => {
    await fs.promises.unlink(paddedPath).catch(() => {})
    await fs.promises.unlink(pcmPath).catch(() => {})
  }

  await fs.promises.writeFile(rawPath, buffer)
  let info = null
  try {
    info = await probeCallAudio(rawPath).catch(() => null)
    if (info && options.codec && !info.codec) info.codec = options.codec
    await transcodeToPcmFile(rawPath, pcmPath, info)
  } finally {
    await fs.promises.unlink(rawPath).catch(() => {})
  }

  const { size } = await fs.promises.stat(pcmPath)
  if (!size) {
    await cleanup()
    throw new Error('Audio hasil konversi FFmpeg kosong (0 byte).')
  }

  // 12 frame hening di depan supaya jalur suara lawan bicara sudah terbuka
  // sebelum audio mulai. Streaming, PCM lagu tidak ditahan utuh di RAM.
  const out = fs.createWriteStream(paddedPath)
  out.write(Buffer.alloc(FRAME_SAMPLES * 2 * 12))
  await pipeline(fs.createReadStream(pcmPath), out)
  await fs.promises.unlink(pcmPath).catch(() => {})

  const durationSec = Math.max(1, Math.round(size / (SAMPLE_RATE * 2)))
  return {
    input: paddedPath,
    inputType: StreamType.Raw,
    label: `${title} (~${durationSec}d)`,
    audio: info ? {
      codec: info.codec,
      sampleRate: info.sampleRate,
      channels: info.channels,
      bitrateKbps: info.bitrateKbps,
      meanDb: info.meanDb,
      gainDb: info.gainDb,
      speech: info.speech
    } : null,
    cleanup
  }
}

export async function resolveAudioInput(m, rawAudioArg = '') {
  const arg = rawAudioArg.trim()
  if (arg) {
    if (/^https?:\/\//i.test(arg)) {
      return { input: arg, inputType: StreamType.Arbitrary, label: arg, cleanup: null }
    }
    throw new Error('Argumen audio harus berupa URL langsung. Untuk judul/pencarian, unduh audionya di bot lalu pakai bufferToPcmAudioSource(buffer, mime, title).')
  }

  const mediaMsg = isSupportedMediaMessage(m.quoted)
    ? m.quoted
    : (isSupportedMediaMessage(m) ? m : null)

  if (!mediaMsg) return null
  if (typeof mediaMsg.download !== 'function') {
    throw new Error('Media terdeteksi tapi fungsi download() tidak tersedia.')
  }

  const buffer = await mediaMsg.download()
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new Error('Gagal mengunduh media audio.')
  }

  return await bufferToPcmAudioSource(buffer, getMediaMime(mediaMsg), 'media reply')
}

export function stopCallAudio(call) {
  const current = activePlayers.get(call)
  if (!current) return
  activePlayers.delete(call)
  try {
    current.subscription?.unsubscribe?.()
  } catch {}
  try {
    current.player?.stop?.()
  } catch {}
  if (current.cleanup) {
    Promise.resolve(current.cleanup()).catch(() => {})
  }
}

export function startCallSilenceKeepalive(call) {
  if (!call || call.status === CallStatus.Ended || activePlayers.has(call)) return
  if (call.muted) call.setMuted(false).catch(() => {})
  const stream = new PassThrough()
  const frame = Buffer.alloc(FRAME_SAMPLES * 2)
  stream.write(Buffer.concat(Array.from({ length: 20 }, () => frame)))
  const timer = setInterval(() => {
    if (call.status === CallStatus.Ended) return stopCallAudio(call)
    stream.write(frame)
  }, 60)
  timer.unref?.()
  const player = createAudioPlayer()
  const resource = createAudioResource(stream, { inputType: StreamType.Raw })
  const subscription = call.subscribe(player)
  activePlayers.set(call, {
    player, resource, subscription, label: 'silence-keepalive', silence: true,
    cleanup: () => { clearInterval(timer); stream.destroy() }
  })
  player.play(resource)
}

export function playAudioOnCall(call, audioSource, onError, onEnd) {
  let input = audioSource.input
  if (typeof input === 'string' && (audioSource.inputType ?? StreamType.Arbitrary) === StreamType.Raw) {
    input = fs.createReadStream(null, { fd: fs.openSync(input, 'r'), autoClose: true })
  }
  stopCallAudio(call)
  if (call.muted) {
    call.setMuted(false).catch(() => {})
  }

  const player = createAudioPlayer()
  const resource = createAudioResource(input, {
    inputType: audioSource.inputType ?? StreamType.Arbitrary,
    inlineVolume: false
  })
  const subscription = call.subscribe(player)
  const entry = {
    player,
    resource,
    subscription,
    cleanup: audioSource.cleanup,
    label: audioSource.label
  }
  activePlayers.set(call, entry)

  let hasStarted = false
  player.on('stateChange', (oldState, newState) => {
    console.log(`[voip-player:${call.id}] ${oldState.status} -> ${newState.status}`)
    if (newState.status === AudioPlayerStatus.Playing) {
      hasStarted = true
    } else if (newState.status === AudioPlayerStatus.Idle) {
      if (resource.error) {
        console.error('[voip-resource]', resource.error?.message || resource.error)
        onError?.(resource.error)
      }
      if ((hasStarted || resource.error) && activePlayers.get(call) === entry) {
        const finished = hasStarted && !resource.error
        stopCallAudio(call)
        if (finished && onEnd) {
          startCallSilenceKeepalive(call)
          try { onEnd() } catch {}
        }
      }
    }
  })

  player.on('error', err => {
    console.error('[voip-player]', err?.message || err)
    onError?.(err)
    if (activePlayers.get(call) === entry) {
      stopCallAudio(call)
    }
  })

  player.play(resource)
  return player
}

function pushCallTrace(call, entry) {
  if (!call) return
  if (!Array.isArray(call._trace)) call._trace = []
  call._trace.push(entry)
  if (call._trace.length > 15) call._trace.shift()
}

export function attachCallLifecycle(call) {
  if (call._lifecycleAttached) return
  call._lifecycleAttached = true
  pushCallTrace(call, `init:${call.status}`)
  if (call.status === CallStatus.Active) startCallSilenceKeepalive(call)

  call.on('error', err => {
    const msg = err?.message || String(err)
    pushCallTrace(call, `error:${msg}`)
    console.error(`[voip-call:${call.id}] error:`, msg)
  })

  call.on('debug', event => {
    if (!event?.type) return
    const extra = event.reason || event.code || event.detail || ''
    const label = extra ? `${event.type}(${extra})` : event.type
    if (event.type !== 'waitingRoomUpdated' && event.type !== 'groupUpdated') {
      pushCallTrace(call, `dbg:${label}`)
      console.log(`[voip-call:${call.id}] debug:`, label)
    }
  })

  call.on('stateChange', (oldState, newState) => {
    const line = `${oldState.status}->${newState.status}`
    pushCallTrace(call, line)
    console.log(`[voip-call:${call.id}] state:`, line, newState.endReason || '')
    if (newState.status === CallStatus.Ended) {
      stopCallAudio(call)
    } else if (newState.status === CallStatus.Active) {
      startCallSilenceKeepalive(call)
    }
  })
}

export function waitForCallActive(call, timeoutMs) {
  if (call.status === CallStatus.Active) return Promise.resolve(call)
  if (call.status === CallStatus.Ended) return Promise.reject(new Error('Panggilan berakhir sebelum tersambung'))

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error(`Timeout ${Math.round(timeoutMs / 1000)} detik (status terakhir: ${call.status})`))
    }, timeoutMs)

    const onStateChange = (_oldState, newState) => {
      if (newState.status === CallStatus.Active) {
        cleanup()
        resolve(call)
      } else if (newState.status === CallStatus.Ended) {
        cleanup()
        reject(new Error('Panggilan berakhir sebelum tersambung'))
      }
    }

    const cleanup = () => {
      clearTimeout(timer)
      call.off('stateChange', onStateChange)
    }

    call.on('stateChange', onStateChange)
  })
}

export function formatEndReason(call) {
  const reason = call?.state?.endReason
  if (!reason) return 'panggilan berakhir'
  if (reason.by === 'peer') return `ditolak/diakhiri lawan (${reason.reason || 'peer'})`
  if (reason.by === 'local') return 'diakhiri oleh bot'
  if (reason.by === 'connection') return 'koneksi WhatsApp terputus'
  if (reason.by === 'media') return `gangguan media (${reason.reason})`
  return reason.by
}

export function formatCallFailMessage(prefix, call, err, callsManager) {
  const lastStatus = call?.status
  const trace = call?._trace?.slice(-6).join(' | ')
  const detail = call?.status === CallStatus.Ended ? formatEndReason(call) : err.message
  const traceLine = trace ? `\nTrace (${lastStatus}): ${trace}` : ''
  const endpointLine = callsManager?._lastRelayEndpoint ? `\nEndpoint: ${callsManager._lastRelayEndpoint}` : ''
  const relayInfo = callsManager?._relayTrace?.length
    ? `\nRelay: ${callsManager._relayTrace.slice(-10).join(' | ')}`
    : ''
  return `${prefix}: ${detail}${traceLine}${endpointLine}${relayInfo}`
}

export function resetRelayTrace(callsManager) {
  if (!callsManager) return
  if (callsManager._relayTrace) callsManager._relayTrace.length = 0
  callsManager._lastRelayEndpoint = ''
}
