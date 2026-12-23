import { describe, expect, it } from 'vitest'
import { layerCommands } from './commands/defs/layers'
import { viewCommands } from './commands/defs/view'
import { acrossJoinedSays, acrossKeptSays, acrossLockedSays, fromAboveSays } from './commands/layerSend'
import type { CommandDef } from './commands/meta'
import { formatChord, type HeldKey, keyWord } from './commands/registry'
import { LAYER_SHEETS } from './factory/words/leanLines'
import { USE_CLASSIC } from './factory/words/shellSwitch'
import { FULL_UI, SIMPLE_UI } from './factory/words/uiNames'
import { MORE } from './scene/overlay/shapeMenuWords'
import { useUI } from './store/uiStore'
import { anchorOf, deadLinksOf, isThere, onOneLine, partUnder, read, tableRowsOf } from './testing/pages'
import { type HintContext, layerChangeInOneSentence, statusHint } from './ui/chrome/hints'
import { keyNames } from './ui/chrome/keyNames'
import { OPTIONS_TITLE, PLACE } from './ui/shapeOptions/words'

/** The page for people on the ways of a thing to another layer, from the root of the repository. */
const PAGE = 'docs/layers.md'
/** The page as the index of docs/ links it. */
const FROM_DOCS = PAGE.replace('docs/', '')
/** The page before it, in the table of the index. */
const PAGE_BEFORE = 'incident-response.md'
/** The page of the operations, as this page links it. */
const OPERATIONS = 'api.md'
/** The operation that moves shapes to a layer. */
const OPERATION = 'moveToLayer'

/** The most lines the page has, and the most letters of one line. */
const MOST_LINES = 72
const MOST_LETTERS = 110

/** The setting of a drawing that says whether its layer sheets show, as a source file reads it. */
const SHEETS_SHOW = 'showLayerPlanes'

/** The made-up layers of the sentences that the status bar says while a thing is held. */
const KITCHEN = { name: 'Kitchen' }
const CELLAR = { name: 'Cellar' }

/** The keys of a keyboard that is no Mac, as a sentence of the app names them. */
const KEYS = keyNames(false)
/** The key that keeps a dragged thing on its layer, on a keyboard that is no Mac and on a Mac. */
const KEEPS = keyWord('Mod', 'other')
const KEEPS_ON_A_MAC = keyWord('Mod', 'mac')

/** A command as the app declares it: one that is gone fails here. */
function commandOf(commands: readonly CommandDef[], id: string): CommandDef {
  const command = commands.find((one) => one.id === id)
  expect(command, id).toBeDefined()
  return command as CommandDef
}

/** The first key of a command, as a keyboard that is no Mac prints it. */
const keyOf = (command: CommandDef): string => formatChord(command.keys?.[0] ?? '', 'other')

/** A shortcut of one held key as a page writes it the first time: the Windows keys, then the Mac's in a bracket. */
function onBoth(command: CommandDef): string {
  const [held, key] = (command.keys?.[0] ?? '').split('+') as [HeldKey, string]
  return `${keyOf(command)} (${keyWord(held, 'mac')}+${key} on a Mac)`
}

/** What the status bar says of a selection at rest in a view. */
function atRest(selection: HintContext['selection'], viewMode: HintContext['viewMode'] = '3d'): string {
  return statusHint({ tool: 'select', gesture: null, viewMode, editing: false, placing: null, selection, empty: false, keys: KEYS })
}

/** The one word that a source file of the app writes at a place, which the pattern finds by what stands round it. */
function wordIn(file: string, place: RegExp): string {
  const word = place.exec(read(file))?.[1]
  expect(word, `${file} ${place.source}`).toBeDefined()
  return word as string
}

describe('the page on the ways of a thing to another layer', () => {
  it('docs/layers.md is there, short, and has no dead link', () => {
    expect(isThere(PAGE)).toBe(true)
    const lines = read(PAGE).trimEnd().split('\n')
    expect(lines.length).toBeLessThanOrEqual(MOST_LINES)
    expect(lines.filter((line) => line.length > MOST_LETTERS)).toEqual([])
    expect(read(PAGE)).toMatch(/\]\([^)]+\)/)
    expect(deadLinksOf(PAGE)).toEqual([])
  })

  it('docs/README.md has one row for it, after the row of incident response, in the table for people who draw, and the row names no address', () => {
    const rows = tableRowsOf(partUnder(read('docs/README.md'), 'For people who draw'))
    const at = rows.findIndex(([page]) => page === `[${FROM_DOCS}](${FROM_DOCS})`)
    expect(at).toBeGreaterThan(0)
    expect(rows[at - 1][0]).toBe(`[${PAGE_BEFORE}](${PAGE_BEFORE})`)
    expect(read('docs/README.md').split(`(${FROM_DOCS})`)).toHaveLength(2)
    expect(rows[at].join(' ')).not.toMatch(/https?:|www\.|\.com\b/)
  })

  it('names the views, the switch of the sheets and the command that splits a layer as the app names them, each with its key', () => {
    const page = onOneLine(read(PAGE))
    const view = viewCommands()
    const [in3d, in2d, fromAbove, sheets] = ['view.3d', 'view.2d', 'view.top', 'view.sheets'].map((id) => commandOf(view, id))
    expect(page).toContain(`Press ${keyOf(in3d)} for the "${in3d.title}"`)
    expect(page).toContain(`"${sheets.title}", ${onBoth(sheets)}, switches them`)
    expect(page).toContain(`in the "${in3d.title}": "${sheets.title}"`)
    expect(page).toContain(`In the "${in2d.title}", the key ${keyOf(in2d)}, `)
    expect(page).toContain(`the "${fromAbove.title}", the key ${keyOf(fromAbove)}, `)
    expect(page).toContain(`choose "${commandOf(layerCommands(), 'layer.split').title}"`)
  })

  it('names the two interfaces, the way to the advanced one, its panel of the layers and the button of the sheets as the app names them', () => {
    const page = onOneLine(read(PAGE))
    const panel = commandOf(viewCommands(), 'view.panel.layers').title.replace(/^Show /, '')
    expect(panel).toBe('layers panel')
    expect(page).toContain(`In the ${FULL_UI} ("${USE_CLASSIC}" in the status bar) the row of a layer in the L${panel.slice(1)} has`)
    expect(page).toContain(`In the ${FULL_UI} the menu of a layer's row in the L${panel.slice(1)} has it too.`)
    expect(page).toContain(`In the ${SIMPLE_UI} the button "${LAYER_SHEETS}" in the status bar does the same.`)
    expect(page).toContain(`the ${SIMPLE_UI} and the ${FULL_UI} both say the way by ${KEYS.shift}. Where the ${SIMPLE_UI} cuts the line short`)
  })

  it('names the two commands that go a floor up and down as the app names them, each with its key', () => {
    const page = onOneLine(read(PAGE))
    const [up, down] = ['layer.sendUp', 'layer.sendDown'].map((id) => commandOf(layerCommands(), id))
    expect(page).toContain(`${keyOf(up)} is "${up.title}" and ${keyOf(down)} is "${down.title}"`)
    expect(page).toContain(`and names ${keyOf(up)} and ${keyOf(down)} instead.`)
    expect(page).toContain(`${keyOf(up)} and ${keyOf(down)} work in every view.`)
    const before = useUI.getState()
    useUI.setState({ viewMode: '2d', selection: { nodeIds: ['a'], edgeIds: [] } })
    expect([up, down].map((command) => command.enabled?.())).toEqual([true, true])
    useUI.setState(before)
  })

  it('says of each drag what it asks: the one onto the sheet beside asks the sheets, the one up or down asks Shift alone', () => {
    const page = onOneLine(read(PAGE))
    const [in3d, in2d] = ['view.3d', 'view.2d'].map((id) => commandOf(viewCommands(), id))
    expect(page).toContain(`hold ${KEYS.shift} and drag a shape up or down. The other selected shapes go with it.`)
    expect(page).toContain(`In the "${in2d.title}", the key ${keyOf(in2d)}, a drag leaves a thing on its layer.`)
    expect(page).toContain(`In the "${in3d.title}" with the layer sheets off, a plain drag does too, and ${KEYS.shift} and a drag up or down still works.`)
    expect(page).toContain('until the middle of the shape or zone you hold is over the sheet of the layer beside')
    expect(read('src/scene/layerAcross/across.ts')).toContain(SHEETS_SHOW)
    expect(read('src/scene/layerCarry/carry.ts')).not.toContain(SHEETS_SHOW)
  })

  it('quotes the sentences of the status bar at rest as the app says them', () => {
    const page = onOneLine(read(PAGE))
    const shape = atRest({ nodes: 1, edges: 0, onlyKind: 'box', besideTakes: true })
    const onto = layerChangeInOneSentence(shape, KEYS)
    expect(onto).not.toBeNull()
    expect(page).toContain(`it says "${onto}"`)
    expect(page).toContain(`Of a zone it says "${layerChangeInOneSentence(atRest({ nodes: 1, edges: 0, onlyKind: 'zone', besideTakes: true }), KEYS)}"`)
    const byShift = shape.replace(`${onto} `, '')
    expect(byShift.startsWith(`Hold ${KEYS.shift} and drag up or down`)).toBe(true)
    expect(atRest({ nodes: 1, edges: 0, onlyKind: 'box' })).toContain(byShift)
    expect(page).toContain(`the way by ${KEYS.shift}: "${byShift}"`)
    expect(atRest({ nodes: 1, edges: 0, onlyKind: 'box', besideTakes: true }, '2d')).not.toContain(byShift)
    const [above, tilt] = fromAboveSays().split(/(?<=\.) /)
    expect(page).toContain(`The app says "${above}" the first time`)
    expect(tilt.startsWith('Tilt the view')).toBe(true)
    expect(page).toContain(`${KEYS.shift} and a drag up or down do not take a thing to a floor above or below: tilt the view first.`)
  })

  it('takes its words on a thing in hand from the sentences that the status bar says then, and names the key that they name', () => {
    const page = onOneLine(read(PAGE))
    const joined = acrossJoinedSays(KITCHEN, CELLAR, KEEPS)
    const kept = acrossKeptSays(CELLAR, KEEPS)
    const locked = acrossLockedSays(KITCHEN, CELLAR)
    expect(joined).toContain(`Hold ${KEEPS} to keep it on`)
    expect(kept).toContain(`while ${KEEPS} is held`)
    expect(page).toContain(`Hold ${KEEPS} (${KEEPS_ON_A_MAC} on a Mac) to keep it on its own layer while you drag. Press the key after`)
    expect(joined.endsWith(' Esc puts it back.')).toBe(true)
    expect(page).toContain('ends with "Esc puts it back."')
    expect(locked).toContain(' is locked: it stays on ')
    expect(page).toContain('says that it "is locked"')
  })

  it('names the rows and the button that take a thing to a layer by its name as the app writes them', () => {
    const page = onOneLine(read(PAGE))
    const inTheMenu = wordIn('src/scene/overlay/contextMenu.ts', /submenu\('layer', '([^']+)', moveToLayerItems\(/)
    const onTheBar = wordIn('src/ui/inspector/toolbar/parts.tsx', /<MenuButton label="([^"]+)" icon=\{<Layers \/>\}/)
    const inTheOptions = wordIn('src/ui/inspector/shapeBodies.tsx', /<Field label="([^"]+)">\s*<Select\s+value=\{current\}/)
    const ofALayer = wordIn('src/ui/layers/layerMenu.ts', /id: 'move-here',\s*label: '([^']+)'/)
    expect(onTheBar).toBe(inTheMenu)
    expect(page).toContain(`open "${MORE}" and choose "${inTheMenu}", then pick the layer.`)
    expect(page).toContain(`Select one shape: the bar over it has the button "${onTheBar}", a picture of stacked sheets`)
    const [forOne, forSeveral] = read('src/ui/inspector/toolbar/ShapeTools.tsx').split('function SeveralShapes(')
    expect(forOne).toContain('<LayerMenu ')
    expect(forSeveral).not.toContain('<LayerMenu ')
    expect(page).toContain(`choose "${OPTIONS_TITLE}": the tab "${PLACE}" has the row "${inTheOptions}"`)
    expect(page).toContain(`choose "${ofALayer}"`)
  })

  it('names the operation of an agent, links its heading in the page of the operations, and links that page by its file', () => {
    expect(read(PAGE)).toContain(`[\`${OPERATION}\`](${OPERATIONS}#${anchorOf(OPERATION)})`)
    expect(read(PAGE)).toContain(`](${OPERATIONS})`)
    expect(read(`docs/${OPERATIONS}`)).toContain(`### ${OPERATION}`)
  })
})
