import { appendFile, readFile } from 'fs/promises'
import { EventEmitter } from 'events'
import { BufferJSON } from './generics.js'
import { makeMutex } from './make-mutex.js'

/**
 * Rekam semua event dari event emitter Baileys ke file (satu JSON per baris).
 * Berguna untuk debug: rekam sekali, putar ulang tanpa koneksi WhatsApp.
 */
export const captureEventStream = (ev, filename) => {
    const originalEmit = ev.emit
    const writeMutex = makeMutex()
    ev.emit = function (...args) {
        const result = originalEmit.apply(ev, args)
        let line
        try {
            line = JSON.stringify({ timestamp: Date.now(), event: args[0], data: args[1] }, BufferJSON.replacer) + '\n'
        }
        catch {
            return result
        }
        writeMutex.mutex(() => appendFile(filename, line)).catch(() => { })
        return result
    }
    // kembalikan fungsi untuk berhenti merekam
    return () => {
        ev.emit = originalEmit
    }
}

/**
 * Putar ulang file hasil captureEventStream ke event emitter baru.
 * @param delayIntervalMs jeda antar event, 0 = secepatnya
 */
export const readAndEmitEventStream = async (filename, delayIntervalMs = 0) => {
    const ev = new EventEmitter()
    const lines = (await readFile(filename, 'utf8')).split('\n').filter(Boolean)
    const fireEvents = async () => {
        for (const line of lines) {
            const { event, data } = JSON.parse(line, BufferJSON.reviver)
            ev.emit(event, data)
            if (delayIntervalMs > 0) {
                await new Promise(resolve => setTimeout(resolve, delayIntervalMs))
            }
        }
    }
    // mulai setelah pemanggil sempat memasang listener
    const task = new Promise(resolve => setImmediate(resolve)).then(fireEvents)
    return { ev, task }
}
