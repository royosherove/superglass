import { bytesOfBase64 } from './bytesOfBase64.ts'

/**
 * The label fonts of the stage stand inside the viewer's file as data addresses. The text library asks for a
 * font by XMLHttpRequest, and the policy of the frame refuses every request, a data address too. So in the
 * frame the request is answered here from the address's own text. Any other address is answered with an
 * error: the frame asks no host.
 */

const OF_DATA = /^data:[^,]*;base64,(.*)$/

/** The bytes that a data address holds in base64; nothing for any other address. */
export function bytesOfData(address: string): ArrayBuffer | undefined {
  const held = OF_DATA.exec(address)?.[1]
  return held === undefined ? undefined : bytesOfBase64(held).buffer
}

/** As much of a request as the text library uses: an address is opened, sent, and answered with its bytes. */
class DataRequest {
  responseType = ''
  response: ArrayBuffer | null = null
  status = 0
  onload: (() => void) | null = null
  onerror: ((why: Error) => void) | null = null
  #address = ''

  open(_method: string, address: string): void {
    this.#address = address
  }

  send(): void {
    queueMicrotask(() => {
      const bytes = bytesOfData(this.#address)
      if (!bytes) return this.onerror?.(new Error('The viewer asks no host.'))
      this.response = bytes
      this.status = 200
      this.onload?.()
    })
  }
}

/** From here on a request of the frame reads a data address and nothing else. */
export function answerDataAlone(): void {
  Object.assign(globalThis, { XMLHttpRequest: DataRequest })
}
