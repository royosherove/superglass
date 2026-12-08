// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { styleCommands } from '../../../commands/defs/style'
import { DASH_CYCLE, ROUTING_CYCLE } from '../../../commands/styleOps'
import { CONNECTOR_DASHES, CONNECTOR_PATH, DASH_STYLES, DASHES, EDGE_ROUTINGS, PATH } from '../../inspector/options'

/**
 * One name for one thing: the kind of a connector's line is said with the same words
 * by the bar's picker, by the panel's field and by the command that goes round the kinds, whose title
 * stands in the palette, in the menus and on the sheet of shortcuts.
 */
describe('the words for a kind of line', () => {
  const command = styleCommands().find((def) => def.id === 'style.cycleRouting')

  it('are the picker\'s own in the title of the command that goes round them, in the order the key goes round', () => {
    const words = EDGE_ROUTINGS.map((kind) => kind.label)
    expect(words).toEqual(['Right-angled', 'Straight', 'Curved'])
    expect(command?.title).toBe('Next connector path: right-angled, straight, curved')
    expect(command?.title).toBe(`Next connector path: ${words.map((word) => word.toLowerCase()).join(', ')}`)
    // The title says the three kinds, so no second line repeats them.
    expect(command?.meta?.hint).toBeUndefined()
  })

  it('has a sibling for the dashes, titled the same way', () => {
    expect(styleCommands().find((def) => def.id === 'style.cycleDash')?.title).toBe('Next connector dashes: solid, dashed, dotted')
  })

  it('names the path and the dashes from one stem each (the owner’s row 43): the Design tab’s two fields, the bar’s two buttons and the two commands', () => {
    expect([PATH, DASHES]).toEqual(['Path', 'Dashes'])
    expect([CONNECTOR_PATH, CONNECTOR_DASHES]).toEqual(['Connector path', 'Connector dashes'])
    expect(command?.title.startsWith(`Next ${CONNECTOR_PATH.toLowerCase()}: `)).toBe(true)
    expect(styleCommands().find((def) => def.id === 'style.cycleDash')?.title.startsWith(`Next ${CONNECTOR_DASHES.toLowerCase()}: `)).toBe(true)
  })

  it('stand in one order everywhere, the one the two keys go round in: the bar’s pickers and the Design tab’s fields read these two lists', () => {
    expect(EDGE_ROUTINGS.map((kind) => kind.value)).toEqual(ROUTING_CYCLE)
    expect(DASH_STYLES.map((dash) => dash.value)).toEqual(DASH_CYCLE)
  })

  it('never say "routing", "elbow" or "right angles" where a person reads them', () => {
    for (const text of [command?.title ?? '', String(command?.meta?.hint ?? ''), ...EDGE_ROUTINGS.map((kind) => `${kind.label} ${kind.tip ?? ''}`)]) {
      expect(text).not.toMatch(/routing|elbow|right angles|waypoint|\bedge\b/i)
    }
  })
})
