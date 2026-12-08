import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { MESSAGES_NEVER_UNDER, READ_AS_FIXED } from '../ranks.ts'

/**
 * What the messages keep off on the page and no row reads as a fixed box: a dialog is of the window (`dialogs` of
 * `NOT_OF_THE_ROOM`), and the bar over a selection is placed by the room (a row of `RANKS`, which has no selector).
 */
const NO_ROW_READS = ['[role="dialog"][aria-modal="true"]', '.seltool']

it('the messages’ own list on the page, `NEVER_UNDER` of src/ui/Toasts.tsx, names what `MESSAGES_NEVER_UNDER` names: the list stands once', () => {
  const line = /^const NEVER_UNDER = '([^']+)'$/m.exec(readFileSync(new URL('../../ui/Toasts.tsx', import.meta.url), 'utf8'))
  if (!line) throw new Error("src/ui/Toasts.tsx has no line `const NEVER_UNDER = '…'` any more: when the messages ask the room, this case holds `MESSAGES_NEVER_UNDER` against what they ask.")
  const onPage = line[1].split(', ')
  const rows = MESSAGES_NEVER_UNDER.flatMap((id) => READ_AS_FIXED.filter((row) => row.id === id)).flatMap((row) => ('selector' in row.read ? [row.read.selector] : []))
  expect(NO_ROW_READS.filter((selector) => !onPage.includes(selector))).toEqual([])
  expect(MESSAGES_NEVER_UNDER).toContain('selection-bar')
  expect(onPage.filter((selector) => !NO_ROW_READS.includes(selector)).sort()).toEqual([...rows].sort())
})
