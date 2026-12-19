// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as reader from '../../drawio'
import { arrow, box, bytesOf, drawn } from '../../drawio/testing/file'
import { parseDocument } from '../../model/validate'
import { keepOthers, otherReadings } from '../../persistence/drawioAsShapes'
import { useDoc } from '../../store/docStore'
import { inNewTab } from '../../ui/docTabs/openTabs'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, isEnabled } from '../registry'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

/*
 * The command that opens the draw.io page of a Sankey as shapes is in the registry only while there is such a
 * page to open. The drawing is made up: a quarry whose mill fills a yard and a tip.
 */

const ID = 'file.openAsShapes'
const thick = (width: number): string => `strokeWidth=${width};endArrow=none`
const WORKS = bytesOf(drawn(box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), box('d', 'Tip', 480, 120), arrow('e1', 'a', 'b', thick(50)), arrow('e2', 'b', 'c', thick(30)), arrow('e3', 'b', 'd', thick(20))))

/** The commands that the list shows for what is typed, by their ids. */
const listed = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))

/** A file opened and put in front, with its other reading kept: the command that the message would offer. */
async function inFront(bytes: Uint8Array): Promise<string | undefined> {
  const read = await reader.readDrawio(bytes, 'works.drawio')
  if ('refused' in read) throw new Error('refused')
  const { doc } = parseDocument(read.pages[0].doc)
  useDoc.getState().setDocument(doc)
  return keepOthers(await otherReadings(reader, bytes, 'works.drawio', read.pages, [doc.id]), [doc.id])
}

/** The works opened as a Sankey and put in front. */
const sankeyInFront = (): Promise<string | undefined> => inFront(WORKS)

/** Another diagram in front, in a tab of its own: the tab of the draw.io page stands behind it, so its other reading is kept. */
const anotherInFront = (): Promise<void> => inNewTab(() => useDoc.getState().setDocument({ ...useDoc.getState().doc, id: 'another', name: 'Another' }))

/** No file opened with another reading: nothing is kept. */
const nothingKept = (): void => void keepOthers(new Map(), [])

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  nothingKept()
})

describe('the command that opens the draw.io page of a Sankey as shapes', () => {
  it('is no command, and no row of the list, while no draw.io page stands open as a Sankey', () => {
    expect(getCommand(ID)).toBeUndefined()
    expect(listed('open as shapes')).not.toContain(ID)
  })

  it('is laid with such a Sankey, says what it does in its title, has no key, and can run while that Sankey is in front', async () => {
    await sankeyInFront()
    const command = getCommand(ID)!
    expect({ title: command.title, group: command.group, keys: command.keys ?? [] }).toEqual({ title: 'Open as shapes instead', group: 'File', keys: [] })
    expect(isEnabled(command)).toBe(true)
    expect(listed('open as shapes')[0]).toBe(ID)
  })

  it('says why it cannot run while another diagram is in front, and goes when nothing is kept', async () => {
    await sankeyInFront()
    await anotherInFront()
    expect(isEnabled(getCommand(ID)!)).toBe(false)
    expect(commandUnavailable(ID)).toBe('The diagram in front is not the Sankey of a draw.io page that can still be opened as shapes')
    nothingKept()
    expect(getCommand(ID)).toBeUndefined()
  })

  it.each(['open', 'open diagram', 'sankey', 'shape', 'shapes', 'draw.io', 'drawio', 'page', 'as', 'tab'])('takes the first row of the list from no command that led for “%s” before it was laid', async (typed) => {
    const before = listed(typed)[0]
    await sankeyInFront()
    expect(listed(typed)[0]).toBe(before)
  })

  it('leads for “instead” while it can run, where a command of that word that cannot run led greyed', async () => {
    expect(listed('instead')[0]).toBe('edit.pasteAsText')
    expect(isEnabled(getCommand('edit.pasteAsText')!)).toBe(false)
    await sankeyInFront()
    expect(listed('instead').slice(0, 2)).toEqual([ID, 'edit.pasteAsText'])
  })
})

describe('the command that opens a draw.io page whose wide connectors were turned down as a Sankey as one', () => {
  const AS_SANKEY = 'file.openAsSankey'
  /** A year of a farm, which ends where it began. */
  const YEAR = bytesOf(drawn(box('a', 'Sow', 0, 0), box('b', 'Reap', 240, 0), box('c', 'Store', 480, 0), arrow('e1', 'a', 'b', thick(10)), arrow('e2', 'b', 'c', thick(10)), arrow('e3', 'c', 'a', thick(9))))

  it('is no command while no such page stands open, also while a Sankey of a draw.io page does', async () => {
    expect(getCommand(AS_SANKEY)).toBeUndefined()
    await sankeyInFront()
    expect(getCommand(AS_SANKEY)).toBeUndefined()
  })

  it('is laid with such a page, says what it does in its title, has no key, and can run while that page is in front', async () => {
    await inFront(YEAR)
    const command = getCommand(AS_SANKEY)!
    expect({ title: command.title, group: command.group, keys: command.keys ?? [] }).toEqual({ title: 'Open as a Sankey instead', group: 'File', keys: [] })
    expect(isEnabled(command)).toBe(true)
    expect(getCommand(ID)).toBeUndefined()
    await anotherInFront()
    expect(isEnabled(getCommand(AS_SANKEY)!)).toBe(false)
    expect(commandUnavailable(AS_SANKEY)).toBe('The diagram in front is not a draw.io page with wide connectors that can still be opened as a Sankey')
  })

  it.each(['open', 'open diagram', 'sankey', 'shape', 'shapes', 'draw.io', 'drawio', 'page', 'as', 'tab'])('takes the first row of the list from no command that led for “%s” before it was laid', async (typed) => {
    const before = listed(typed)[0]
    await inFront(YEAR)
    expect(listed(typed)[0]).toBe(before)
  })
})

describe('the command that the message about a draw.io file offers', () => {
  const YEAR = bytesOf(drawn(box('a', 'Sow', 0, 0), box('b', 'Reap', 240, 0), box('c', 'Store', 480, 0), arrow('e1', 'a', 'b', thick(10)), arrow('e2', 'b', 'c', thick(10)), arrow('e3', 'c', 'a', thick(9))))

  it('is a command of that message alone, with the title of the command of the list, in no list, and can run while another diagram is in front', async () => {
    const offered = (await sankeyInFront())!
    expect(offered).not.toBe(ID)
    const command = getCommand(offered)!
    expect({ title: command.title, hidden: command.hidden }).toEqual({ title: 'Open as shapes instead', hidden: true })
    expect(listed('open as shapes')).toEqual(expect.not.arrayContaining([offered]))
    await anotherInFront()
    expect([isEnabled(command), isEnabled(getCommand(ID)!)]).toEqual([true, false])
  })

  it('goes when the next draw.io file is opened, which has a command of its own', async () => {
    const first = (await sankeyInFront())!
    const second = (await inFront(YEAR))!
    expect(second).not.toBe(first)
    expect(getCommand(first)).toBeUndefined()
    expect(getCommand(second)!.title).toBe('Open as a Sankey instead')
    nothingKept()
    expect(getCommand(second)).toBeUndefined()
  })
})
