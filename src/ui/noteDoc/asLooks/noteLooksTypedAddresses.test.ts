import { describe, expect, it } from 'vitest'
import { linkOf } from '../../../model/explanationRead'
import type { ExplanationBlock, ExplanationRun } from '../../../model/types'
import { typed, wordsByLine } from './noteDocSteps'
import type { Stepped } from './noteDocSteps'
import { endOf, heldAfter, typedOneByOne } from './noteDocStepsTestkit'
import { blocksOfNote, sign } from './noteDocStepsTexts'

/*
 * Addresses typed by hand into a note as it looks, each as the address of [words](address) after a first word,
 * letter by letter to its closing bracket. What an address is, the one reader says (`linkOf`): these rows hold
 * that the look asks it, and that the look wears the reader's spelling of an address and never the typed one.
 */

const AT = sign(0x40)
const FIRST = 'Read'
const WORDS = 'the guide'
/** The two signs of the table that are not seen: a step types each as the blank that the reader makes of it. */
const UNSEEN = [sign(0x202e), sign(0x200b)]
/** From this length an address is laid whole before its closing bracket is typed. */
const LAID_WHOLE = 300

const STAY: ReadonlyArray<readonly [name: string, address: string]> = [
  ['a script', 'javascript:void0'],
  ['a script, in capitals', 'JAVASCRIPT:void0'],
  ['a script of another kind', 'vbscript:msgbox'],
  ['data', 'data:text/html,hello'],
  ['a file', 'file:///srv/notes/a.txt'],
  ['a transfer of files', 'ftp://files.example/a'],
  ['one slash after the scheme', 'https:/notes.example/a'],
  ['a name and a password before the host', `https://name:word${AT}notes.example/`],
  ['no host', 'https://'],
  ['a blank inside', 'https://notes.example/a b'],
  ['a sign that turns the writing round inside', `https://notes.example/a${UNSEEN[0]}b`],
  ['a blank of no width inside', `https://notes.example/a${UNSEEN[1]}b`],
  ['2,049 characters', `https://notes.example/${'a'.repeat(2_049 - 22)}`],
  ['a second mailbox', `mailto:one${AT}notes.example,two${AT}notes.example`],
  ['a round bracket in the path', 'https://notes.example/a_(b)'],
]

const BECOME: ReadonlyArray<readonly [name: string, address: string, worn: string]> = [
  ['a host in capitals, which is written small', 'HTTPS://Notes.EXAMPLE/Path', 'https://notes.example/Path'],
  ['a host alone, which gains its slash', 'https://notes.example', 'https://notes.example/'],
  ['a port', 'https://notes.example:8443/a', 'https://notes.example:8443/a'],
  ['a query and a fragment', 'https://notes.example/a?b=c#d', 'https://notes.example/a?b=c#d'],
  ['a host in another script, which is written in its xn form', `https://b${sign(0xfc)}cher.example/`, 'https://xn--bcher-kva.example/'],
  ['a mailbox', `mailto:desk${AT}notes.example`, `mailto:desk${AT}notes.example`],
  ['the scheme without the s', 'http://notes.example/', 'http://notes.example/'],
]

/** The note after the words and the address of a link were typed at the end of the first word, to the closing bracket. */
function typedAsALink(address: string): Extract<Stepped, { ok: true }> {
  const blocks = blocksOfNote(FIRST)
  const whole = address.length >= LAID_WHOLE
  const begun = typedOneByOne(blocks, endOf(blocks), whole ? ` [${WORDS}](` : ` [${WORDS}](${address}`)
  const open = whole ? typed(begun.blocks, begun.caret, address) : begun
  heldAfter(open)
  return typedOneByOne(open.blocks, open.caret, ')')
}

const runsOf = (blocks: readonly ExplanationBlock[]): ExplanationRun[] => blocks.flatMap((block) => (block.block === 'text' ? block.runs : []))

describe('an address typed by hand as the address of a link, in a note as it looks', () => {
  it.each(STAY)('stays the letters that were typed where the reader takes no such address: %s', (_name, address) => {
    const closed = typedAsALink(address)
    const letters = UNSEEN.reduce((seen, one) => seen.replace(one, ' '), address)
    expect(wordsByLine(closed.blocks)).toEqual([`${FIRST} [${WORDS}](${letters})`])
    expect(runsOf(closed.blocks).every((run) => run.link === undefined)).toBe(true)
    expect(closed.caret.bare).toBeUndefined()
  })

  it.each(BECOME)('becomes a link that wears the address as the reader spells it: %s', (_name, address, worn) => {
    const closed = typedAsALink(address)
    expect(wordsByLine(closed.blocks)).toEqual([`${FIRST} ${WORDS}`])
    expect(runsOf(closed.blocks)).toEqual([{ text: `${FIRST} ` }, { text: WORDS, link: worn }])
    expect(linkOf(worn)?.href).toBe(worn)
    expect(closed.caret.bare).toBe(true)
  })
})
