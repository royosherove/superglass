import { base64Of } from './base64Of'

/**
 * The file of a brand's font for a page of the app, asked of its server by the hash that the drawing keeps
 * (docs/api.md, GET /api/fonts/<sha256>). The server hands out a font that it wrote anew (./fontAnew.ts); a page
 * reads no font itself. A page that no server of the app stands behind may bring the files with it instead
 * (`fontsBrought`), and then asks nobody.
 */

const WITHIN = 15_000

let brought: ReadonlyMap<string, Uint8Array> | null = null

/** Told once by a page that carries its drawing's fonts with it, or that has none and no server to ask. */
export function fontsBrought(files: ReadonlyMap<string, Uint8Array>): void {
  brought = files
}

export async function fontAsked(hash: string): Promise<Uint8Array<ArrayBuffer>> {
  if (brought) {
    const file = brought.get(hash)
    if (!file) throw new Error('No font came.')
    return new Uint8Array(file)
  }
  const answer = await fetch(`/api/fonts/${hash}`, { cache: 'no-store', signal: AbortSignal.timeout(WITHIN) })
  // A page that no server of the app answers may get a page back.
  if (!answer.ok || answer.headers.get('content-type') !== 'font/ttf') throw new Error('No font came.')
  return new Uint8Array(await answer.arrayBuffer())
}

/**
 * The address by which the text renderer reads a file: one of this page's own. A page that brings its fonts may open
 * no address at all, and there the file stands in the address (src/embed/build/dataRequests.ts).
 */
export function fontAddress(bytes: Uint8Array<ArrayBuffer>): string {
  if (!brought) return URL.createObjectURL(new Blob([bytes], { type: 'font/ttf' }))
  return `data:font/ttf;base64,${base64Of(bytes)}`
}
