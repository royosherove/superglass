import { pageIsMarked } from '../../api/wire.mjs'

/**
 * Whether the server that handed this page out says it reads packs (`<meta name="superglass-packs">`). Only where
 * the mark is does the app ask for packs, so no request fails in a console where the app is newer than its
 * server, or has none. A file of its own, so that the app's start asks this and loads nothing more.
 */
export function packsAreMarked(): boolean {
  return typeof document !== 'undefined' && pageIsMarked(document, 'packs')
}
