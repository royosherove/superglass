// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { createEdge, createNode, swatch } from '../../model/defaults'
import { barsOf, SANKEY_USUAL, sankeyOf } from '../../model/sankey'
import { SANKEY_STYLES, SANKEY_THEMES } from '../../model/sankeyStyle'
import { budget, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import type { SankeyLook } from '../../store/docStore'
import { keyHint } from '../context'
import type { CommandDef } from '../meta'
import { pickedSankeys, SANKEY_AMOUNTS, SANKEY_BACK, SANKEY_COLOURS_CHOICES, SANKEY_COPY_TABLE, SANKEY_PLAIN, SANKEY_SELECT_WHOLE, SANKEY_STEPS, SANKEY_STRAIGHTEN, SANKEY_STYLE_CHOICES, SANKEY_TIDY, sankeyCommands, undrawnColours, undrawnStyles } from './sankey'
import { COLOUR_NAMES, coloursReplaced, NO_SANKEY_PICKED, STYLE_NAMES } from './sankeyWords'
import { doc, resetApp, select, ui } from './testkit'

/**
 * What a person changes of the Sankeys they picked: the style and the steps down in 3D. A pick changes every
 * picked Sankey whole in one undo step, a tick stands only where all agree, and nothing answers while no bar
 * and no band of a Sankey is picked.
 */

const steps = (): number => useDoc.getState().past.length
const said = (id: ID) => sankeyOf(doc(), id)
const given = (id: ID, look: SankeyLook): void => void useDoc.getState().setSankeyLook([id], look)
const commands = (): CommandDef[] => sankeyCommands()
const command = (id: string): CommandDef => {
  const found = commands().find((one) => one.id === id)
  if (!found) throw new Error(`No command ${id}`)
  return found
}
/** The commands of the look of a Sankey: its styles, its colours and the steps down in 3D. The rest are held by sankey.rest.test.ts. */
const REST = [SANKEY_TIDY, SANKEY_COPY_TABLE, SANKEY_SELECT_WHOLE, SANKEY_AMOUNTS, SANKEY_PLAIN, SANKEY_BACK, SANKEY_STRAIGHTEN]
const ofLook = (): CommandDef[] => commands().filter((one) => !REST.includes(one.id))
const RIBBONS = 'sankey.style.ribbons'
const ONE_COLOUR = 'sankey.colours.one'
/** A style word that no build of today draws. */
const NEWER = 'woven'

/** Two Sankeys: the budget (`sk1`) and a mill (`sk2`), and one shape and one connector that belong to neither. */
function twoSankeys(): ArchDocument {
  const drawing = withSankeyOf(budget(), [['Mill', 'Flour', 40], ['Mill', 'Bran', 8]], 'sk2')
  for (const id of ['Plain', 'Other']) drawing.nodes[id] = createNode({ id, layerId: drawing.layers[0].id, x: 0, z: 0, label: id })
  drawing.edges['e-plain'] = createEdge({ id: 'e-plain', source: 'Plain', target: 'Other' })
  return drawing
}

beforeEach(() => void resetApp(twoSankeys()))

describe('the Sankeys that are picked', () => {
  it('are those of the picked bars and of the picked bands, each once, in the order made', () => {
    select(['Flour', 'Rent', 'Budget'], ['e-Mill-Bran'])
    expect(pickedSankeys().map((sankey) => sankey.id)).toEqual(['sk1', 'sk2'])
  })

  it('are none for a shape that is no bar and a connector that is no band', () => {
    select(['Plain'], ['e-plain'])
    expect(pickedSankeys()).toEqual([])
  })
})

describe('the commands of a Sankey', () => {
  it('are one for each style that this build draws, one for each of the colours that it offers, the steps down in 3D, and the seven of the rest', () => {
    const built = [...SANKEY_STYLES].filter(([, style]) => style.built).map(([word]) => `sankey.style.${word}`)
    const offered = [...SANKEY_THEMES].filter(([, colours]) => colours.built).map(([word]) => `sankey.colours.${word}`)
    expect(commands().map((one) => one.id)).toEqual([...built, ...offered, SANKEY_STEPS, ...REST])
    expect(SANKEY_STYLE_CHOICES.map((choice) => choice.id)).toEqual(built)
    expect(SANKEY_COLOURS_CHOICES.map((choice) => choice.id)).toEqual(offered)
    expect(offered).toEqual(['sankey.colours.drawing', 'sankey.colours.meaning', 'sankey.colours.one'])
  })

  it('are greyed with their reason while no bar and no band of a Sankey is picked', () => {
    select(['Plain'])
    for (const one of ofLook()) {
      expect(one.enabled?.(), one.id).toBe(false)
      expect(typeof one.meta?.unavailable === 'function' && one.meta.unavailable(), one.id).toBe(NO_SANKEY_PICKED)
    }
    select(['Rent'])
    for (const one of ofLook()) {
      expect(one.enabled?.(), one.id).toBe(true)
      expect(typeof one.meta?.unavailable === 'function' && one.meta.unavailable(), one.id).toBeUndefined()
    }
  })

  it('give a style to every picked Sankey in one step, which Undo gives back whole', () => {
    given('sk1', { style: NEWER })
    given('sk2', { style: NEWER })
    const before = doc()
    select(['Rent'], ['e-Mill-Bran'])
    void command(RIBBONS).run()
    expect([said('sk1')?.style, said('sk2')?.style]).toEqual(['ribbons', 'ribbons'])
    expect(steps()).toBe(3)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('tick a style only where every picked Sankey says it', () => {
    given('sk2', { style: NEWER })
    select(['Rent'])
    expect(command(RIBBONS).checked?.()).toBe(true)
    select(['Rent', 'Mill'])
    expect(command(RIBBONS).checked?.()).toBe(false)
  })

  it('name a style word that this build does not draw once, with whether every picked Sankey says it and the style drawn in its place', () => {
    given('sk2', { style: NEWER })
    select(['Rent', 'Mill', 'Flour'])
    expect(undrawnStyles()).toEqual([{ word: NEWER, all: false, drawnAs: STYLE_NAMES.ribbons }])
    select(['Mill', 'Flour'])
    expect(undrawnStyles()).toEqual([{ word: NEWER, all: true, drawnAs: STYLE_NAMES.ribbons }])
    select(['Rent'])
    expect(undrawnStyles()).toEqual([])
  })

  it('are named “Sankey colours” with the name of the colours, and are found by the word that the file says', () => {
    expect(SANKEY_COLOURS_CHOICES.map((choice) => command(choice.id).title)).toEqual(['Sankey colours: Drawing colours', 'Sankey colours: By meaning', 'Sankey colours: One colour'])
    for (const choice of SANKEY_COLOURS_CHOICES) expect(command(choice.id).keywords?.split(' '), choice.id).toContain('theme')
  })

  it('give colours to every picked Sankey in one step, which Undo gives back whole, and tick them where all agree', () => {
    const before = doc()
    select(['Rent'], ['e-Mill-Bran'])
    void command(ONE_COLOUR).run()
    expect([said('sk1')?.theme, said('sk2')?.theme]).toEqual(['one', 'one'])
    expect(new Set([...barsOf(doc(), 'sk1'), ...barsOf(doc(), 'sk2')].map((bar) => bar.style.fill))).toEqual(new Set([swatch('teal')]))
    expect(command(ONE_COLOUR).checked?.()).toBe(true)
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    given('sk2', { theme: 'pastel' })
    expect(command('sankey.colours.drawing').checked?.()).toBe(false)
  })

  it('say nothing where no colour of a person was replaced', () => {
    // The bars of the fixture are white: the way to One colour and back deals them the hues.
    given('sk1', { theme: 'one' })
    given('sk1', { theme: 'drawing' })
    select(['Rent'])
    void command(ONE_COLOUR).run()
    void command(ONE_COLOUR).run()
    void command('sankey.colours.drawing').run()
    expect(ui().toasts).toEqual([])
  })

  it('say once how many colours of a person were replaced, with the way back and its key', () => {
    given('sk1', { theme: 'one' })
    useDoc.getState().updateNodes(['Rent', 'Savings', 'Fun'], { style: { fill: swatch('violet') } })
    select(['Rent'])
    void command('sankey.colours.meaning').run()
    const messages = ui().toasts.map((toast) => toast.message)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toBe(coloursReplaced(COLOUR_NAMES.meaning, 3, keyHint('edit.undo')))
    expect(messages[0].length).toBeLessThanOrEqual(120)
    useDoc.getState().undo()
    expect(barsOf(doc(), 'sk1').filter((bar) => bar.style.fill === swatch('violet')).map((bar) => bar.id)).toEqual(['Rent', 'Savings', 'Fun'])
  })

  it('say one colour as one, and no key where Undo has none', () => {
    expect(coloursReplaced(COLOUR_NAMES.one, 1, ' (Ctrl+Z)')).toBe('Sankey colours: One colour. 1 colour of your own was replaced. Undo (Ctrl+Z) takes it back.')
    expect(coloursReplaced(COLOUR_NAMES.meaning, 1200, '')).toBe('Sankey colours: By meaning. 1,200 colours of your own were replaced. Undo takes them back.')
  })

  it('name a word of colours that this build does not draw once, with what is drawn in its place', () => {
    given('sk2', { theme: NEWER })
    select(['Rent', 'Mill'])
    expect(undrawnColours()).toEqual([{ word: NEWER, all: false, drawnAs: COLOUR_NAMES.drawing }])
    select(['Rent'])
    expect(undrawnColours()).toEqual([])
  })

  it('lay Sankeys that all step down flat in one step, which Undo gives back whole', () => {
    given('sk1', { fall: 40 })
    given('sk2', { fall: 120 })
    const before = doc()
    select(['Rent', 'Mill'])
    expect(command(SANKEY_STEPS).checked?.()).toBe(true)
    void command(SANKEY_STEPS).run()
    expect([said('sk1')?.fall, said('sk2')?.fall]).toEqual([0, 0])
    expect(command(SANKEY_STEPS).checked?.()).toBe(false)
    expect(steps()).toBe(3)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('step the flat ones down by the usual fall of a new Sankey, and leave a fall of its own as it is', () => {
    given('sk2', { fall: 120 })
    select(['Rent', 'Mill'])
    expect(command(SANKEY_STEPS).checked?.()).toBe(false)
    void command(SANKEY_STEPS).run()
    expect([said('sk1')?.fall, said('sk2')?.fall]).toEqual([SANKEY_USUAL.fall, 120])
  })

  it('are done by an agent with the operation setSankey', () => {
    for (const one of ofLook()) expect(agentWayOf(one.id), one.id).toEqual({ op: 'setSankey' })
  })
})

describe('the words of a Sankey', () => {
  it('say “colours”, never the word theme: that word means two other things in the app', () => {
    const words = readFileSync('src/commands/defs/sankeyWords.ts', 'utf8')
    expect(words).not.toMatch(/theme/i)
    for (const one of commands()) expect(`${one.title} ${one.meta?.hint ?? ''}`, one.id).not.toMatch(/theme/i)
  })
})
