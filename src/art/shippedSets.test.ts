import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FREEHAND_SETS, SHIPPED_SETS, freehandIds, type PackSays } from './shippedSets'
import { filesHeldBy } from './testing/setSizes'

/*
 * Which shipped sets draw their lines by hand: read from each set's small file, at `brings.iconSet.lines`.
 */

const smallFileOf = (id: string): string => `../../builtin/${id}/superglass-pack.json`
const saying = (lines: unknown): PackSays => ({ name: 'A set', brings: { iconSet: { order: 8, lines } } })

describe('the sets whose small file says that their lines are drawn by hand', () => {
  it('a set that says exactly "freehand" is in, by the name of its folder', () => {
    expect([...freehandIds({ [smallFileOf('pen')]: saying('freehand'), [smallFileOf('quill-two')]: saying('freehand'), [smallFileOf('ruler')]: saying('exact') })]).toEqual(['pen', 'quill-two'])
  })

  it.each([['Freehand'], ['FREEHAND'], [' freehand'], ['freehand '], ['exact'], [''], [true], [1], [{ freehand: true }], [['freehand']], [null], [undefined]])('a set that says %j there is not in', (lines) => {
    expect(freehandIds({ [smallFileOf('pen')]: saying(lines) }).size).toBe(0)
  })

  it('a set from outside the build cannot say it', () => {
    expect(freehandIds({ [smallFileOf('x-pen')]: saying('freehand') }).size).toBe(0)
  })

  it('a pack that brings no icon set is not in, wherever it writes the word', () => {
    const elsewhere = { name: 'A pack', lines: 'freehand', brings: { lines: 'freehand', shapes: { lines: 'freehand' } } } as PackSays
    expect(freehandIds({ [smallFileOf('pen')]: elsewhere, [smallFileOf('quill')]: {}, [smallFileOf('nib')]: { brings: { iconSet: undefined } } }).size).toBe(0)
  })

  it('no small file at all gives no set', () => {
    expect(freehandIds({}).size).toBe(0)
  })

  it('every set of the build that says it is a set that the choosers list', () => {
    const listed = new Set(SHIPPED_SETS.map((set) => set.id))
    expect([...FREEHAND_SETS].filter((id) => !listed.has(id))).toEqual([])
  })
})

/*
 * The places that type the ids of the shipped sets by hand. A page, a help text, a comment and a browser file cannot
 * ask the list, so this one row holds each of them to it: a new set turns it red, and what it prints names every
 * place that does not say the new id yet. Each place is the line that begins with `from` and the lines after it.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const linesOf = (file: string): string[] => readFileSync(resolve(ROOT, file), 'utf8').split('\n')

const TYPED: readonly { file: string; from: string; lines: number }[] = [
  { file: 'cli/vocabulary.ts', from: "'shapeTheme: ", lines: 1 },
  { file: 'cli/commands/catalogue.ts', from: '--theme <theme>        sizes as this shape theme draws', lines: 3 },
  { file: 'src/api/ops.ts', from: '* The shape theme: which set of pictures', lines: 2 },
  { file: 'docs/api.md', from: 'pictures its concept shapes are drawn with.', lines: 2 },
  { file: 'docs/api.md', from: '`shapeTheme` (`tiles`', lines: 1 },
  { file: 'docs/cli.md', from: '# the pictures the whole diagram is drawn with:', lines: 1 },
  { file: 'docs/ARCHITECTURE.md', from: '`node.art` is `"<theme>/<concept id>"`. Built in:', lines: 10 },
  { file: 'skills/superglass/reference.md', from: '| `setSettings` | `background`', lines: 1 },
  { file: 'skills/superglass/reference.md', from: '| The pictures the diagram is drawn with |', lines: 1 },
  { file: 'skills/superglass/reference.md', from: '- **The look of the whole diagram**: the shape theme.', lines: 2 },
  { file: 'e2e/themes-artwork.spec.ts', from: "for (const id of ['tiles'", lines: 1 },
  { file: 'e2e/settings-packs.spec.ts', from: "'Icon tiles tiles/',", lines: 16 },
]

/** Whether a text names an id as a word of its own: `slate` is not named by "translate", nor `tiles` by "tiles-two". */
const names = (text: string, id: string): boolean => new RegExp(`(^|[^a-z0-9-])${id}([^a-z0-9-]|$)`).test(text)

describe('the places that type the shipped sets by hand', () => {
  it('each names every shipped set by its id, and one answer names all that do not', () => {
    const lacking = TYPED.flatMap(({ file, from, lines }) => {
      const all = linesOf(file)
      const at = all.findIndex((line) => line.includes(from))
      if (at < 0) return [`${file}: no line holds "${from}"`]
      const place = all.slice(at, at + lines).join('\n')
      return SHIPPED_SETS.filter((set) => !names(place, set.id)).map((set) => `${file}:${at + 1} does not name ${set.id}`)
    })
    expect(lacking).toEqual([])
  })

  it('finds an id only as a word of its own', () => {
    expect(names('`tiles`, `slate` or hand-drawn.', 'hand-drawn')).toBe(true)
    expect(names('tiles|slate|classic', 'slate')).toBe(true)
    expect(names('translate the tiles-two', 'slate')).toBe(false)
    expect(names('translate the tiles-two', 'tiles')).toBe(false)
  })

  it('the page of builtin/ counts the files of a set and of Icon tiles as the folders hold them', () => {
    const page = linesOf('builtin/README.md').join('\n')
    expect(page.match(/The sets here each hold the same (\d+) files/)?.[1]).toBe(String(filesHeldBy('slate')))
    expect(page.match(/`tiles\/iconSet\/` holds (\d+) more/)?.[1]).toBe(String(filesHeldBy('tiles') - filesHeldBy('slate')))
  })
})
