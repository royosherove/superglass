import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * The one reader of a style sheet, for the tests that hold a rule by what a sheet says: the edge of a floating
 * thing (`src/styles/floatEdge.test.ts`), the tutorials' ring (`src/ui/tutorials/ring.css.test.ts`) and the line
 * round the tutorial's card (`src/ui/tutorials/cardLine.css.test.ts`). It reads the text and lays nothing out:
 * what a page paints is measured in the running app.
 */

const SRC = new URL('../../', import.meta.url)

/** A sheet's text without its comments, by its path from `src` (`styles/tokens.css`). */
export const sheet = (path: string): string => readFileSync(fileURLToPath(new URL(path, SRC)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** The path from `src` of every sheet of the app, for a rule that holds of all of them. */
export const sheets = (): string[] =>
  readdirSync(fileURLToPath(SRC), { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.css'))
    .map((path) => path.replaceAll('\\', '/'))
    .toSorted()

/** What a sheet holds at its top level: a rule's selectors or an at-rule's first line, and what stands in its braces. */
type Block = { head: string; body: string }

/** The blocks of a sheet at its top level. The rules inside an at-rule (`@media`, `@keyframes`) are its body, uncut. */
export function blocks(css: string): Block[] {
  const found: Block[] = []
  let depth = 0
  let headFrom = 0
  let bodyFrom = 0
  for (let at = 0; at < css.length; at++) {
    if (css[at] === '{' && depth++ === 0) bodyFrom = at + 1
    if (css[at] === '}' && --depth === 0) {
      found.push({ head: css.slice(headFrom, bodyFrom - 1).trim(), body: css.slice(bodyFrom, at) })
      headFrom = at + 1
    }
  }
  return found
}

/** Every rule of a sheet, those inside an at-rule that holds rules (`@media`, `@keyframes`) among them. */
export const rules = (css: string): Block[] => blocks(css).flatMap((block) => (block.head.startsWith('@') && block.body.includes('{') ? rules(block.body) : [block]))

/** What stands inside an at-rule of a sheet, named by its first line as the sheet writes it. */
export const inside = (css: string, atRule: string): string =>
  blocks(css)
    .filter((block) => block.head === atRule)
    .map((block) => block.body)
    .join('\n')

export type Declarations = Map<string, string>

/** What a rule's braces declare, in the order written: each property with what it is set to. */
export const declared = (body: string): [property: string, value: string][] =>
  body.split(';').flatMap((declaration): [string, string][] => {
    const colon = declaration.indexOf(':')
    return colon > 0 ? [[declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()]] : []
  })

/**
 * The declarations of every rule of a sheet whose selector list names `selector`, a later rule over an earlier one.
 * A rule inside an at-rule is not among them: it holds on some screens only (read it from `inside`).
 */
export function declarations(css: string, selector: string): Declarations {
  const found: Declarations = new Map()
  for (const { head, body } of blocks(css)) {
    if (!head.split(',').some((one) => one.trim() === selector)) continue
    for (const [property, value] of declared(body)) found.set(property, value)
  }
  return found
}

/** A value with every `var(--name)` that `tokens` name followed to what they say it is; any other stays as it is written. */
export function followed(value: string, tokens: Declarations): string {
  return value.replace(/var\((--[\w-]+)\)/g, (written, name: string) => {
    const said = tokens.get(name)
    return said === undefined ? written : followed(said, tokens)
  })
}

/** The layers of a shadow, from the one painted on top to the one underneath. A comma inside brackets belongs to a colour. */
export function layers(shadow: string): string[] {
  const found: string[] = []
  let depth = 0
  let from = 0
  for (let at = 0; at <= shadow.length; at++) {
    if (shadow[at] === '(') depth++
    if (shadow[at] === ')') depth--
    if (at === shadow.length || (shadow[at] === ',' && depth === 0)) {
      found.push(shadow.slice(from, at).trim())
      from = at + 1
    }
  }
  return found
}

/** A line round a thing: how far out of the thing's box it reaches, and what it is painted in. */
export type Line = { width: number; colour: string }

/** The line a layer of a shadow draws round a thing, when it draws one: a shadow with no offset and no blur. */
export function lineOf(layer: string): Line | null {
  const [, width, colour] = /^0 0 0 (\d+)px (.+)$/.exec(layer) ?? []
  return colour === undefined ? null : { width: Number(width), colour }
}

/** The line an outline draws round a thing. An outline that is not there, or is not solid, is a line of no width. */
export function outlineOf(outline: string): Line {
  const [, width = '0', colour = ''] = /^(\d+)px solid (.+)$/.exec(outline) ?? []
  return { width: Number(width), colour }
}
