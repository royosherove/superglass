import { createNode } from '../../model/defaults'
import type { NodeItem } from '../../model/types'

/**
 * Made pictures for the rows of an icon drawn as an outline: each is 96 by 96 with a body from 8 to 88, and is
 * built at `TILE_SIZE`, where the body stands 24 tall and each later filled element one `TILE_STEP` taller.
 */
export const TILE_SIZE = { width: 96, depth: 96, height: 24 }
export const TILE_STEP = 24 * 0.16
/** A dark fill, and the ink that reads on it. */
export const NIGHT = '#111827'
export const NIGHT_INK = '#f5f7fb'

const svg = (inner: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">${inner}</svg>`
const BODY = '<rect x="8" y="8" width="80" height="80" rx="10" fill="#2f7d6b" data-role="body"/>'
const BAR = '<rect x="24" y="22" width="48" height="10" fill="#17242b"/>'
const FRAME = '<path d="M28 44 H68 V76 H28 Z M38 52 V68 H58 V52 Z" fill="#17242b" fill-rule="evenodd"/>'

/** A body and a sign of two filled elements wholly inside it, the second with a hole. */
export const SIGN_ON_BODY = svg(BODY + BAR + FRAME)
/** The same body with a bar that reaches over its west edge: from x = 2 to 62, the body begins at 8. */
export const SIGN_BESIDE_BODY = svg(BODY + '<rect x="2" y="40" width="60" height="12" fill="#17242b"/>')
/** A body, a plate on it (from 20 to 76 across, 24 to 68 down) and a sign on the plate. */
export const SIGN_ON_PLATE = svg(BODY + '<rect x="20" y="24" width="56" height="44" rx="6" fill="#0f1c22" data-role="accent"/>' + '<rect x="30" y="36" width="36" height="20" fill="#e9f2ef"/>')
/** A body that its own file draws see-through, and a square sign inside it. */
export const GLASS_BY_FILE = svg('<rect x="8" y="8" width="80" height="80" fill="#2f7d6b" opacity="0.4" data-role="body"/>' + '<rect x="30" y="30" width="36" height="36" fill="#17242b"/>')
/** No element says it is the body: the first filled element is the surface. */
export const NO_BODY_SAID = svg('<rect x="10" y="14" width="76" height="68" fill="#c98a3b"/>' + '<circle cx="48" cy="48" r="14" fill="#3a2a17"/>' + '<rect x="20" y="20" width="12" height="8" fill="#f4e3c8"/>')
/** One filled element: all of it is surface, and nothing is drawn on it. */
export const SURFACE_ALONE = svg('<path d="M12 20 H84 V76 H12 Z M30 36 V52 H44 V36 Z" fill="#2f7d6b" fill-rule="evenodd"/>')
/** A body with a hole from 36 to 60, and a sign that lies over the hole. */
export const SIGN_OVER_A_HOLE = svg('<path d="M8 8 H88 V88 H8 Z M36 36 V60 H60 V36 Z" fill="#2f7d6b" fill-rule="evenodd" data-role="body"/>' + '<rect x="30" y="30" width="36" height="36" fill="#17242b"/>')
/** A picture of a hundred elements, as a person brings one in: a body and 99 small squares in rows on it. */
export const A_HUNDRED_ELEMENTS = svg(BODY + Array.from({ length: 99 }, (_, n) => `<rect x="${14 + (n % 11) * 6.4}" y="${14 + Math.floor(n / 11) * 7.6}" width="4" height="5" fill="#17242b"/>`).join(''))

/** A shape of a made picture at `TILE_SIZE`, with these words of its style over the usual ones. */
export function madeTile(artSvg: string, style: Partial<NodeItem['style']> = {}): NodeItem {
  const node = createNode({ kind: 'art', artSvg, layerId: 'l' })
  return { ...node, size: TILE_SIZE, style: { ...node.style, ...style } }
}
