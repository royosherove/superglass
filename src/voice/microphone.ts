import type { HearingFault } from './recogniser'
import type { Microphone } from './throughServer'

/**
 * The browser's microphone as frames of samples, by the browser's own means: `getUserMedia` (asking for echo
 * cancellation), an `AudioContext` at the machine's own rate and an `AudioWorkletProcessor` that hands the
 * samples over about twenty times a second. Chrome, Edge, Safari and Firefox on a Mac have all three; the page
 * must be on a secure address (https, localhost, 127.0.0.1), else a browser gives a page no microphone.
 */

const NAME = 'arch3d-frames'
/** Samples gathered before they are handed over: a block of the browser's is 128 today and may change. */
const FRAME = 2048

const PROCESSOR = `registerProcessor('${NAME}', class extends AudioWorkletProcessor {
  constructor() { super(); this.kept = []; this.count = 0 }
  process(inputs) {
    const channel = inputs[0][0]
    if (!channel) return true
    this.kept.push(channel.slice())
    this.count += channel.length
    if (this.count < ${FRAME}) return true
    const frame = new Float32Array(this.count)
    let at = 0
    for (const block of this.kept) { frame.set(block, at); at += block.length }
    this.kept = []
    this.count = 0
    this.port.postMessage(frame, [frame.buffer])
    return true
  }
})`

/** Why `getUserMedia` refused: the person or the browser said no, or there is no microphone. */
function faultOf(error: unknown): HearingFault {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'no-leave'
  return name === 'NotFoundError' ? 'no-microphone' : 'failed'
}

export function browserMicrophone(): Microphone {
  return {
    cannot() {
      if (!globalThis.isSecureContext) return 'no-secure-address'
      return navigator.mediaDevices?.getUserMedia === undefined || typeof AudioWorkletNode === 'undefined' ? 'not-available-here' : null
    },

    async open(onFrame, onLost) {
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } })
      } catch (error) {
        return faultOf(error)
      }
      const context = new AudioContext()
      const tracks = stream.getTracks()
      const close = (): void => {
        for (const track of tracks) {
          track.removeEventListener('ended', onLost)
          track.stop()
        }
        void context.close()
      }
      const module = URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }))
      try {
        await context.audioWorklet.addModule(module)
      } catch {
        close()
        return 'failed'
      } finally {
        URL.revokeObjectURL(module)
      }
      const node = new AudioWorkletNode(context, NAME)
      node.port.onmessage = (message: MessageEvent<Float32Array>) => onFrame(message.data, context.sampleRate)
      context.createMediaStreamSource(stream).connect(node)
      for (const track of tracks) track.addEventListener('ended', onLost)
      return close
    },
  }
}
