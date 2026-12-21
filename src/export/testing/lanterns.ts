import { middleOf, runSvg } from '../../art/run'
import type { Run } from '../../art/run'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem, NodeStyle } from '../../model/types'

/** Teal at the top of a lantern to ochre at its foot. */
export const TEAL_TO_OCHRE: Run = {
  kind: 'linear',
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 100,
  stops: [
    { offset: 0, color: '#0b7285' },
    { offset: 1, color: '#e67700' },
  ],
}

/** Rose at the left edge of a lantern to navy at its right edge. */
export const ROSE_TO_NAVY: Run = {
  kind: 'linear',
  x1: 0,
  y1: 0,
  x2: 140,
  y2: 0,
  stops: [
    { offset: 0, color: '#e64980' },
    { offset: 1, color: '#1c3d7a' },
  ],
}

/** The text of a picture, 140 by 100, as the app writes it: `runs` in its head, named g1, g2 and so on in their order. */
function picture(runs: readonly Run[], elements: string): string {
  const head = runs.length > 0 ? `<defs>${runs.map((run, at) => runSvg(run, at + 1)).join('')}</defs>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100">${head}${elements}</svg>`
}

const shadeAndFlame = (shade: string, flame: string, flameIs = ''): string =>
  `<rect x="10" y="6" width="120" height="88" rx="12" fill="${shade}" data-role="body"/><circle cx="70" cy="50" r="22" fill="${flame}"${flameIs}/>`

/** A lantern: its shade (the body) runs as `shade`, the flame in it as `flame`. */
export const lantern = (shade: Run, flame: Run = shade): string => picture([shade, flame], shadeAndFlame('url(#g1)', 'url(#g2)'))

/** The same lantern with each fill in the one middle colour of its run: nothing of it runs. */
export const plainLantern = (shade: Run, flame: Run = shade): string => picture([], shadeAndFlame(middleOf(shade), middleOf(flame)))

/** A lantern whose flame is the mark of the picture: it wears the mark colour of a shape that says one. */
export const signalLantern = (shade: Run, flame: Run): string => picture([shade, flame], shadeAndFlame('url(#g1)', 'url(#g2)', ' data-role="mark"'))

/** A kite, another picture than a lantern: its sail (the body) runs as `sail`. */
export const kite = (sail: Run): string => picture([sail], '<polygon points="70,4 132,50 70,96 8,50" fill="url(#g1)" data-role="body"/>')

/** A shape of `drawingOfPictures`: the text of its picture, and what it says besides. */
export interface Wearing {
  text: string
  style?: Partial<NodeStyle>
  more?: Partial<NodeItem>
}

/** A drawing of shapes side by side (s1, s2, ...), each wearing the picture of its text in the picture's own colours but for its `style`. */
export function drawingOfPictures(shapes: readonly Wearing[], name = 'Lanterns'): ArchDocument {
  const doc = createDocument(name)
  shapes.forEach(({ text, style, more }, at) => {
    const node = createNode({ id: `s${at + 1}`, layerId: doc.layers[0].id, x: at * 260, z: 0, artSvg: text, label: `Light ${at + 1}`, style })
    doc.nodes[node.id] = { ...node, ...more }
  })
  return doc
}

/** A gradient in the text of an SVG: the id that it lies under, and its whole text. */
export interface Entry {
  id: string
  text: string
}

/** The gradients that the text of an SVG holds, in its order. */
export const entriesOf = (svg: string): Entry[] => Array.from(svg.matchAll(/<(linearGradient|radialGradient) id="([^"]*)".*?<\/\1>/g), (found) => ({ id: found[2], text: found[0] }))

/** The ids that the fills of the text of an SVG name, in its order. */
export const fillsNamed = (svg: string): string[] => Array.from(svg.matchAll(/\sfill="url\(#([^)"]*)\)(?: #[0-9a-f]{6})?"/g), (found) => found[1])

/** Every id of the text of an SVG, in its order. */
export const idsOf = (svg: string): string[] => Array.from(svg.matchAll(/\sid="([^"]*)"/g), (found) => found[1])
