import type { FaceLaid } from './laidStyles.ts'

/**
 * A style sheet of the stage as a module of the viewer's build: each face of a font by `layFace` with the
 * bytes of its first file, the rest of the rules by `layStyle` (./laidStyles.ts). It throws where a rule asks
 * for a file that is no face: the frame could not fetch it.
 */

const FACE = /@font-face\s*\{([^}]*)\}/g
const COMMENT = /\/\*[\s\S]*?\*\//g
const ADDRESS = /url\(\s*['"]?([^'")]+)['"]?\s*\)/

/** What a face's rule says under a name, without its quotation marks. */
const said = (rule: string, name: string): string | undefined => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`).exec(rule)?.[1].trim().replace(/^(['"])(.*)\1$/, '$2')

function faceOf(rule: string, bytesOf: (address: string) => string): FaceLaid {
  const family = said(rule, 'font-family')
  const address = ADDRESS.exec(said(rule, 'src') ?? '')?.[1]
  if (family === undefined || address === undefined) throw new Error('A face of a font names no family or no file.')
  const face: FaceLaid = { family, bytes: bytesOf(address) }
  for (const [key, name] of [['style', 'font-style'], ['weight', 'font-weight'], ['unicodeRange', 'unicode-range']] as const) {
    const value = said(rule, name)
    if (value !== undefined) face[key] = value
  }
  return face
}

/**
 * The text of the module. `bytesOf` hands over the bytes of a file that a face names, in base64; `laidStyles`
 * is the address of ./laidStyles.ts as the build imports it.
 */
export function styleModule(sheet: string, bytesOf: (address: string) => string, laidStyles: string): string {
  const plain = sheet.replace(COMMENT, '')
  const faces = [...plain.matchAll(FACE)].map(([, rule]) => faceOf(rule, bytesOf))
  const rules = plain.replace(FACE, '').trim()
  if (ADDRESS.test(rules)) throw new Error('A style sheet of the stage asks for a file that is no face of a font.')
  const calls = [...faces.map((face) => `layFace(${JSON.stringify(face)})`), ...(rules ? [`layStyle(${JSON.stringify(rules)})`] : [])]
  return [`import { layFace, layStyle } from ${JSON.stringify(laidStyles)}`, ...calls].join('\n')
}
