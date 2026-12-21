/**
 * What the first bytes of a file prove of it before a picture that fills a seat is drawn of them: that they are
 * a PNG's, a JPEG's, a GIF's or a WebP's and say a size within the bound of whoever draws. An entry of the table
 * may come without its bytes, with a kind and a size that nothing checked: the bytes are asked, and the kind
 * that they say is the kind a browser is told. Pure: bytes in, an answer out.
 */

import { tooManyPixels } from '../art/drawnSize'
import { HEAD_BYTES } from '../art/photoSize'
import { bytesOfPayload, payloadOf } from './base64'
import type { FileType } from './kinds'
import { kindRead, pictureSaid } from './pictureSize'
import type { PictureKind } from './pictureSize'

/** The kinds of picture that fill a seat, by how their first bytes are read, as the type a browser is told. */
const TOLD: Partial<Record<PictureKind, FileType>> = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

/** Why bytes prove no picture to draw: they are of no such kind, they say no size, or they say more pixels than are drawn. */
export type NotProven = 'no-picture' | 'no-size' | 'too-many-pixels'

/** What bytes prove: the type that a browser is told of them, or why nothing is drawn of them. */
export type Proof = { type: FileType; why?: undefined } | { type?: undefined; why: NotProven }

/** What the first bytes of a file prove for an asker that draws `most` pixels. */
export function provenByBytes(head: Uint8Array, most: number): Proof {
  const kind = kindRead(head)
  const type = kind === null ? undefined : TOLD[kind]
  if (type === undefined) return { why: 'no-picture' }
  const said = pictureSaid(head)
  if (said === null) return { why: 'no-size' }
  return tooManyPixels(said.frame, most) ? { why: 'too-many-pixels' } : { type }
}

/** As many letters of a base64 text as hold the first bytes that are read, a whole number of groups of four. */
const HEAD_LETTERS = Math.ceil(HEAD_BYTES / 3) * 4

/**
 * The address that a browser is handed for bytes that an entry keeps inside itself (a base64 `data:` address):
 * the address as it stands where its bytes prove the kind that it names, the same bytes under the kind that
 * they prove where it names another, or why nothing is drawn of it.
 */
export function provenAddress(address: string, most: number): { address: string; why?: undefined } | { address?: undefined; why: NotProven } {
  const payload = payloadOf(address)
  if (payload === null) return { why: 'no-picture' }
  const proof = provenByBytes(bytesOfPayload(payload.slice(0, HEAD_LETTERS)), most)
  if (proof.type === undefined) return { why: proof.why }
  const told = `data:${proof.type};base64,`
  return { address: address.startsWith(told) ? address : `${told}${payload}` }
}
