import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LABEL_AS_IS, OPS } from '../../cli/vocabulary'
import { OP_NAMES } from '../../src/api/ops'
import { SETTINGS_TABS } from '../../src/ui/settings/tabs'
import { SETTINGS } from '../../src/ui/settings/words'
import { systemPrompt } from './context'
import { CHAT_TOOLS } from './harnesses'
import { toolsNamed } from './testkit'
import { NO_WEB } from './web'

/**
 * What the chat's agent is told so that an everyday ask is done in its first call: the operation, the field or
 * the argument that answers it, each named once in fixed words, with what of the look is the drawing's and what
 * is the person's own, and that no operation writes a link.
 */

const OPERATIONS =
  '- copyShapes copies or duplicates shapes with the connectors between them, alignShapes lines shapes up or spaces them evenly, splitLayer splits a layer in two, setSankey draws a Sankey and removeSankey takes one away. With "contents": true, moveToLayer and copyShapes take a zone with the shapes in it.'
const FIELDS =
  '- updateLayer moves a layer with its shapes ("moveBy") and shapes its sheet ("sheetShape"). setSettings bundles curved connectors ("bundles") and changes the icon set of the drawing ("shapeTheme": get_catalogue with "packs" lists the sets). A gradient is fillFrom, fillTo and fillDirection in the style of a shape; "labelAs": "markdown" makes a sticky note read as Markdown.'
const CANVAS =
  '- setSettings changes the background of a drawing and what the tab Look of Settings saves with it; its "palette" (dark, neon or none) turns the colours of the drawing itself. Dark or light of the app is the person\'s own switch, which no operation and no tool sets: asked for it, name "Switch between dark and light" in the list of commands.'
const LINKS =
  '- No operation writes a link: an explanation keeps one as plain words for the person to add by hand, none sets the address of a linked diagram (linkSubDiagram gives shapes a diagram inside the same document), and a link in a Markdown note is shown and never opened.'
const STARTS_FROM = '- Only when the message asks, create_diagram starts from an example of the app ("example") or as a copy of another diagram ("copyOf").'
const VIEW =
  '- set_view does more, only when the message asks: "orbit" goes round the diagram, "projection" turns perspective on or off, "pose" sets the whole camera, "phase" puts a phase on the canvas; "drawing" brings another diagram of the workspace to the front and "record" starts, stops, plays or discards a take of what happens on the canvas, each alone in its call; the person\'s own take is theirs to discard. A diagram that you made is not on the stage: the chat shows the button Open it, the person\'s press.'

/** The points under "Drawing well", in their order, and the one under "What the person sees". */
const UNDER_DRAWING_WELL: readonly string[] = [OPERATIONS, FIELDS, CANVAS, LINKS, STARTS_FROM]
const LAID: readonly string[] = [...UNDER_DRAWING_WELL, VIEW]

/** Each thing that the lines say: the words that say it, which stand once, and the part under which they stand. */
const SAID: readonly { thing: string; words: string; part: string }[] = [
  { thing: 'a copy of shapes', words: 'copyShapes copies or duplicates shapes with the connectors between them', part: 'Drawing well' },
  { thing: 'shapes lined up', words: 'alignShapes lines shapes up or spaces them evenly', part: 'Drawing well' },
  { thing: 'a layer split', words: 'splitLayer splits a layer in two', part: 'Drawing well' },
  { thing: 'a Sankey', words: 'setSankey draws a Sankey and removeSankey takes one away', part: 'Drawing well' },
  { thing: 'a layer moved', words: 'updateLayer moves a layer with its shapes ("moveBy")', part: 'Drawing well' },
  { thing: 'the outline of a sheet', words: 'shapes its sheet ("sheetShape")', part: 'Drawing well' },
  { thing: 'bundled connectors', words: 'setSettings bundles curved connectors ("bundles")', part: 'Drawing well' },
  { thing: 'the icon set of a drawing', words: 'the icon set of the drawing ("shapeTheme": get_catalogue with "packs" lists the sets)', part: 'Drawing well' },
  { thing: 'a gradient', words: 'A gradient is fillFrom, fillTo and fillDirection in the style of a shape', part: 'Drawing well' },
  { thing: 'a note as Markdown', words: '"labelAs": "markdown" makes a sticky note read as Markdown', part: 'Drawing well' },
  { thing: 'a zone with what stands in it', words: 'With "contents": true, moveToLayer and copyShapes take a zone with the shapes in it', part: 'Drawing well' },
  { thing: 'a diagram from an example or as a copy', words: 'create_diagram starts from an example of the app ("example") or as a copy of another diagram ("copyOf")', part: 'Drawing well' },
  { thing: 'another diagram on the stage', words: '"drawing" brings another diagram of the workspace to the front', part: 'What the person sees' },
  { thing: 'a diagram that the agent made', words: 'the chat shows the button Open it, the person\'s press', part: 'What the person sees' },
  { thing: 'the camera round the diagram', words: '"orbit" goes round the diagram, "projection" turns perspective on or off', part: 'What the person sees' },
  { thing: 'a take', words: '"record" starts, stops, plays or discards a take of what happens on the canvas', part: 'What the person sees' },
  { thing: 'a phase on the canvas', words: '"phase" puts a phase on the canvas', part: 'What the person sees' },
  { thing: 'the whole camera', words: '"pose" sets the whole camera', part: 'What the person sees' },
  { thing: 'the look of the drawing', words: 'its "palette" (dark, neon or none) turns the colours of the drawing itself', part: 'Drawing well' },
  { thing: 'dark or light of the app', words: 'Dark or light of the app is the person\'s own switch', part: 'Drawing well' },
  { thing: 'links', words: 'No operation writes a link', part: 'Drawing well' },
]

/** The fields that the lines name, by the operation that takes each. */
const FIELDS_NAMED: Readonly<Record<string, readonly string[]>> = {
  copyShapes: ['contents'],
  moveToLayer: ['contents'],
  updateLayer: ['moveBy', 'sheetShape'],
  setSettings: ['bundles', 'shapeTheme', 'palette', 'background'],
  updateShape: ['labelAs', 'style'],
  addShape: ['labelAs', 'style'],
}
/** The words of a gradient, which stand inside the style of a shape. */
const GRADIENT = ['fillFrom', 'fillTo', 'fillDirection']
/** The arguments of tools that the lines name: a row of the tools' own list holds each to its tool. */
const ARGUMENTS = ['copyOf']

/** The most that the lines add to the standing instructions, with their line feeds, where a double quote counts twice as a command line on Windows counts it. */
const MOST = 2000

const STARTS = [false, true].flatMap((inFolder) => ([NO_WEB, ['pages.example.org'], 'all'] as const).map((web) => ({ inFolder, web })))
const lines = (): string[] => systemPrompt().split('\n')
const source = (file: string): string => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
const opOf = (name: string) => OPS.find((doc) => doc.op === name)!
/** The words of a text that are written as an operation or a field is: lower case with a capital inside. */
const camelWords = (text: string): string[] => [...new Set(text.match(/\b[a-z]+[A-Z][A-Za-z]*\b/g) ?? [])]

describe('the standing instructions, on what an everyday ask is done with', () => {
  it.each(STARTS)('say each thing once, under its part (in a folder: $inFolder, the web: $web)', ({ inFolder, web }) => {
    const all = systemPrompt(inFolder, web).split('\n')
    for (const { thing, words, part } of SAID) {
      expect(all.join('\n').split(words), thing).toHaveLength(2)
      const at = all.findIndex((line) => line.includes(words))
      expect(all.slice(0, at).findLast((line) => line !== '' && !line.startsWith('- ') && !line.startsWith('You are ')), thing).toBe(part)
    }
  })

  it.each(STARTS)('say each line once (in a folder: $inFolder, the web: $web)', ({ inFolder, web }) => {
    for (const line of LAID) expect(systemPrompt(inFolder, web).split(`\n${line}\n`), line.slice(0, 40)).toHaveLength(2)
  })

  it('lay the five points on operations together, after the point on layers and before the point on a diagram someone arranged', () => {
    const all = lines()
    const at = all.indexOf(OPERATIONS)
    expect(all.slice(at, at + UNDER_DRAWING_WELL.length)).toEqual(UNDER_DRAWING_WELL)
    expect(all[at - 1].startsWith('- Layers are tiers or concerns ')).toBe(true)
    expect(all[at + UNDER_DRAWING_WELL.length].startsWith('- When you add to a diagram someone arranged, ')).toBe(true)
  })

  it('lay the point on the view after the point that the view is changed only on an ask to see', () => {
    const all = lines()
    const before = all[all.indexOf(VIEW) - 1]
    expect(before.startsWith('- You can change the view in their tab as well as the diagram: ')).toBe(true)
    expect(before.endsWith('Do not delete or restyle shapes to hide them: use the view tools.')).toBe(true)
  })

  it.each(STARTS)(`add ${MOST} at the most, a double quote counted twice (in a folder: $inFolder, the web: $web)`, ({ inFolder, web }) => {
    const whole = systemPrompt(inFolder, web)
    const without = whole.split('\n').filter((line) => !LAID.includes(line)).join('\n')
    const added = LAID.reduce((sum, line) => sum + line.length + 1 + line.split('"').length - 1, 0)
    expect(whole.length - without.length).toBe(LAID.reduce((sum, line) => sum + line.length + 1, 0))
    expect(added).toBeLessThanOrEqual(MOST)
  })

  it('say each in plain ASCII on one line, with no brace and no address', () => {
    for (const line of LAID) {
      expect(line).toMatch(/^- [ -~]+$/)
      expect(line).not.toMatch(/[{}]|:\/\/|www\.|\b[a-z0-9-]+\.(?:com|org|net|io|dev)\b/i)
    }
  })
})

describe('the names that those lines give', () => {
  const named = camelWords(LAID.join('\n'))
  const fields = Object.values(FIELDS_NAMED).flat()

  it('are operations that the app has, fields that the lines give to them, and nothing else', () => {
    const operations = named.filter((word) => !fields.includes(word) && !GRADIENT.includes(word) && !ARGUMENTS.includes(word))
    expect(operations.sort()).toEqual(['alignShapes', 'copyShapes', 'linkSubDiagram', 'moveToLayer', 'removeSankey', 'setSankey', 'setSettings', 'splitLayer', 'updateLayer'])
    for (const op of operations) expect(OP_NAMES, op).toContain(op)
    for (const word of [...GRADIENT, ...fields.filter((field) => /[A-Z]/.test(field))]) expect(named, word).toContain(word)
  })

  it.each(Object.entries(FIELDS_NAMED))('%s takes the fields that the lines name for it', (op, its) => {
    expect(OP_NAMES).toContain(op)
    expect(opOf(op).fields).toEqual(expect.arrayContaining([...its]))
  })

  it('a shape takes the three words of a gradient in its style, and a sticky note the word markdown', () => {
    for (const op of ['addShape', 'updateShape']) for (const word of GRADIENT) expect(opOf(op).signature, `${op} ${word}`).toMatch(new RegExp(`style \\{[^}]*\\b${word}\\b`))
    expect(LABEL_AS_IS.startsWith('"markdown", on a sticky note alone')).toBe(true)
    expect(LABEL_AS_IS).toContain('a link is shown and never opened')
  })

  it('a look of the whole drawing is dark, neon or none, and its background a setting beside it', () => {
    expect(opOf('setSettings').signature).toContain('palette: dark|neon|none ')
    expect(opOf('setSettings').signature).toContain('background (')
  })

  it('are tools that the chat has, and no other tool', () => {
    expect(toolsNamed(LAID.join('\n'))).toEqual(['create_diagram', 'get_catalogue', 'set_view'])
    for (const tool of toolsNamed(LAID.join('\n'))) expect(CHAT_TOOLS, tool).toContain(tool)
  })
})

describe('the standing instructions, asked for dark or light', () => {
  it('name the command that switches the app by its title, and the dialog and its tab by the words of the screen', () => {
    expect(source('src/commands/defs/view.ts')).toMatch(/id: 'view\.theme',\s+title: 'Switch between dark and light',/)
    expect(CANVAS).toContain('asked for it, name "Switch between dark and light" in the list of commands.')
    expect(CANVAS).toContain(`what the tab ${SETTINGS_TABS.find((tab) => tab.id === 'look')!.title} of ${SETTINGS} saves with it`)
  })

  it('give the agent no way to switch it: the lines name no tool of the view for it and no operation sets a theme of the app', () => {
    expect(toolsNamed(CANVAS)).toEqual([])
    expect(OPS.flatMap((doc) => doc.fields).filter((field) => /^theme$|appTheme|darkMode/.test(field))).toEqual(['theme'])
    expect(OPS.filter((doc) => doc.fields.includes('theme')).map((doc) => doc.op)).toEqual(['setSankey'])
  })
})

describe('the standing instructions, on what is done only when the message asks', () => {
  it('say so in the point on the view and in the point on a diagram from an example or a copy', () => {
    expect(VIEW.startsWith('- set_view does more, only when the message asks: ')).toBe(true)
    expect(STARTS_FROM.startsWith('- Only when the message asks, create_diagram ')).toBe(true)
  })

  it('leave a take that the person began, and the press that opens a diagram, to the person', () => {
    expect(VIEW).toContain('the person\'s own take is theirs to discard.')
    expect(VIEW.endsWith('A diagram that you made is not on the stage: the chat shows the button Open it, the person\'s press.')).toBe(true)
    expect(source('src/ui/agent/Conversation.tsx')).toMatch(/data-agent-open-made=\{id\}.*>\s+Open it\s+<\/Button>/)
  })
})
