import type { FaceLaid } from './laidStyles.ts'

/**
 * A style sheet of the stage as a module of the viewer's build: each face of a font by `layFace` with the
 * bytes of its first file, the rest of the rules by `layStyle` (./laidStyles.ts). It throws where a rule asks
 * for a file that is no face: the frame could not fetch it.
 */

/** The file of a face: its bytes in base64, or the module of the stage that gives them as a data address. */
export type FaceFile = { bytes: string } | { module: string }

const FACE = /@font-face\s*\{([^}]*)\}/g
const COMMENT = /\/\*[\s\S]*?\*\//g
const ADDRESS = /url\(\s*['"]?([^'")]+)['"]?\s*\)/

/** What a face's rule says under a name, without its quotation marks. */
const said = (rule: string, name: string): string | undefined => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`).exec(rule)?.[1].trim().replace(/^(['"])(.*)\1$/, '$2')

function faceOf(rule: string): { address: string; face: Omit<FaceLaid, 'bytes'> } {
  const family = said(rule, 'font-family')
  const address = ADDRESS.exec(said(rule, 'src') ?? '')?.[1]
  if (family === undefined || address === undefined) throw new Error('A face of a font names no family or no file.')
  const face: Omit<FaceLaid, 'bytes'> = { family }
  for (const [key, name] of [['style', 'font-style'], ['weight', 'font-weight'], ['unicodeRange', 'unicode-range']] as const) {
    const value = said(rule, name)
    if (value !== undefined) face[key] = value
  }
  return { address, face }
}

/**
 * The text of the module. `fileOf` hands over the file that a face names; `laidStyles` is the address of
 * ./laidStyles.ts as the build imports it.
 */
export function styleModule(sheet: string, fileOf: (address: string) => FaceFile, laidStyles: string): string {
  const plain = sheet.replace(COMMENT, '')
  const imports = [`import { layFace, layStyle } from ${JSON.stringify(laidStyles)}`]
  const faces = [...plain.matchAll(FACE)].map(([, rule], i) => {
    const { address, face } = faceOf(rule)
    const file = fileOf(address)
    if ('bytes' in file) return JSON.stringify({ ...face, bytes: file.bytes })
    imports.push(`import file${i} from ${JSON.stringify(file.module)}`)
    return `{ ...${JSON.stringify(face)}, bytes: file${i} }`
  })
  const rules = plain.replace(FACE, '').trim()
  if (ADDRESS.test(rules)) throw new Error('A style sheet of the stage asks for a file that is no face of a font.')
  return [...imports, ...faces.map((face) => `layFace(${face})`), ...(rules ? [`layStyle(${JSON.stringify(rules)})`] : [])].join('\n')
}
