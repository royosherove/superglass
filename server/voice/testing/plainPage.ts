import { connect } from 'node:net'
import { onTestFinished } from 'vitest'
import type { After } from '../aloud/routes'

const HEAD_END = '\r\n\r\n'

/**
 * A page as a plain connection: it sends one line to read aloud as the app's own page and takes of the answer only what its row tells
 * it to. It ends with its test.
 */
export function plainPage(url: string, name: string, line: unknown) {
  const { hostname, port, host } = new URL(url)
  const body = JSON.stringify(line)
  const socket = connect(Number(port), hostname)
  const got: Buffer[] = []
  let closed = false
  let pauseMs: number | undefined
  let until = 0
  // Paused before its listener is laid: a paused connection takes nothing until it is told to.
  socket.pause()
  socket.on('data', (piece: Buffer) => {
    got.push(piece)
    if (pauseMs !== undefined) {
      socket.pause()
      setTimeout(() => socket.resume(), pauseMs)
    } else if (taken() >= until) socket.pause()
  })
  socket.on('error', () => undefined)
  socket.on('close', () => (closed = true))
  socket.write(['POST /api/voice/aloud HTTP/1.1', `Host: ${host}`, `Origin: http://${host}`, 'Content-Type: application/json', `X-Superglass-Client: ${name}`, `Content-Length: ${Buffer.byteLength(body)}`].join('\r\n') + HEAD_END + body)
  onTestFinished(() => void socket.destroy())
  const taken = () => got.reduce((sum, piece) => sum + piece.length, 0)
  return {
    /** The bytes that it has taken of its answer, the head among them. */
    taken,
    /** True once its connection is closed. */
    closed: () => closed,
    /** Takes at least so many bytes more, then nothing again. */
    take(bytes: number): void {
      until = taken() + bytes
      socket.resume()
    },
    /** Takes its answer piece by piece from now on, with a pause after each. */
    takeSlowly(ms: number): void {
      pauseMs = ms
      socket.resume()
    },
    /** The bytes of the sound in its answer, sent in chunks, or null while the answer has not ended. */
    sound(): number | null {
      const raw = Buffer.concat(got)
      if (!raw.subarray(-HEAD_END.length - 1).equals(Buffer.from(`0${HEAD_END}`))) return null
      let bytes = 0
      for (let at = raw.indexOf(HEAD_END) + HEAD_END.length; ; ) {
        const end = raw.indexOf('\r\n', at)
        const size = Number.parseInt(raw.subarray(at, end).toString('latin1'), 16)
        if (!(size > 0)) return bytes
        bytes += size
        at = end + 2 + size + 2
      }
    },
  }
}

/** The clock of a row: every wait that was asked of it and still stands, to be fired by the row alone. */
export function rowClock() {
  const standing: { ms: number; over: () => void }[] = []
  const after: After = (ms, then) => {
    const callOff = () => void (standing.includes(wait) && standing.splice(standing.indexOf(wait), 1))
    // A wait that the row fires stands no longer; fired after it was called off, it still does what it was asked to.
    const wait = { ms, over: () => (callOff(), then()) }
    standing.push(wait)
    return callOff
  }
  /** The waits of so many milliseconds that stand now. */
  return { after, standing: (ms: number) => standing.filter((wait) => wait.ms === ms) }
}
