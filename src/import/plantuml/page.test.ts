import { describe, expect, it } from 'vitest'
import { FACTORY_LIMITS } from '../../model/validate'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import { IMPORT_LIMITS } from '../limits'
import { plantuml } from './format'
import { PARTICIPANT_WORDS, SEQUENCE_WORDS } from './kinds'
import { PLANTUML_LIMITS } from './limits'
import { REFUSALS } from './words'

const counted = (figure: number): string => figure.toLocaleString('en-US')
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

const MEGABYTES = String(PLANTUML_LIMITS.fileBytes / IMPORT_LIMITS.megabyte)
const OF_EACH = counted(IMPORT_LIMITS.laidOfEach)

/** The row of this format in the first table under a heading of a page: its cells after the name. */
const rowOf = (path: string, heading: string): string[] => (tableRowsOf(partUnder(read(path), heading)).find(([name]) => name === plantuml.name) ?? []).slice(1)

/** What docs/import.md says under the heading of this format, on one line. */
const section = onOneLine(read('docs/import.md').split(`\n### ${plantuml.name}\n`)[1]?.split('\n#')[0] ?? '')

describe('what the pages say of a PlantUML file, against the bounds of its reader', () => {
  it('docs/import.md says the largest file and the most shapes and connectors that open, and that the drawing is laid out here', () => {
    const [, layout, most] = rowOf('docs/import.md', 'Formats that open')
    expect(layout).toBe('Laid out by Superglass')
    expect(most).toBe(`${MEGABYTES} MB, with ${OF_EACH} shapes and ${OF_EACH} connectors`)
  })

  it('SECURITY.md says the bounds of a file in the figures of the reader and no other figure, what bounds a sequence diagram and how many steps its story tells of its messages, notes, heads of blocks and dividers, and that nothing of the file is run, included or asked', () => {
    const [said] = rowOf('SECURITY.md', 'What Superglass reads from a file of another diagram tool')
    expect(said).toContain(`A file of up to ${MEGABYTES} MB and ${counted(PLANTUML_LIMITS.lines)} lines is read as text`)
    expect(said).toContain(`Up to ${OF_EACH} shapes and zones together and ${OF_EACH} connectors open`)
    expect(said).toContain('A sequence diagram draws one connector for each pair of a sender and a receiver, so these bounds hold its participants and those pairs, and the lines of the file alone bound its messages.')
    const steps = counted(FACTORY_LIMITS.steps)
    expect(said).toContain(`The first ${steps} messages, notes, heads of blocks and dividers of a sequence diagram become the steps of its story; the messages, notes and dividers after them are counted and left out of it.`)
    expect(figuresIn(said).sort()).toEqual([MEGABYTES, counted(PLANTUML_LIMITS.lines), OF_EACH, OF_EACH, steps].sort())
    expect(said).toContain('No line of the preprocessor is run, no file that it names is included, and no address is asked.')
  })

  it('the section of docs/import.md says which diagrams open, and of each kind that is refused what its own sentence says', () => {
    for (const kind of ['component', 'deployment', 'use case', 'class', 'object', 'entity relationship', 'state']) expect(section).toContain(kind)
    expect(section).toContain('A state diagram opens too: each state becomes a rounded box with its description under its name, a state that holds other states a zone, a choice a diamond, the start a small dot and the end a small dot with a ring.')
    expect(section).toContain('Activity diagrams are not opened yet.')
    expect(REFUSALS.activity.why.endsWith('does not open yet')).toBe(true)
    expect(section).toContain('A sequence diagram opens as a drawing of who talks to whom, and its messages in their order are a story that Play walks.')
    expect(section).toContain('A file is a sequence diagram when it has messages and declares only participants: with ')
    for (const word of PARTICIPANT_WORDS.keys()) expect(section).toContain(`\`${word}\``)
    expect(section).toContain('A file that declares any other shape (`component Shop`) opens as a plain drawing.')
    for (const word of SEQUENCE_WORDS) if (word !== 'deactivate') expect(section).toContain(`\`${word}\``)
    expect(section).toContain('A class, component or state diagram that holds such a line is not opened.')
    expect(REFUSALS.mixed.why).toContain('among those of another kind of diagram')
    expect(REFUSALS.sequence.why.endsWith('that holds no message')).toBe(true)
    expect(section).toContain('A C4 file that draws with the C4 macros, such as `Person`, `Container` and `Rel`, opens with the C4 shapes')
    expect(REFUSALS.macros.why).toContain('included files or macros')
    expect(figuresIn(section)).toEqual([])
  })

  it('the section of docs/import.md says that the notes, the heads of the blocks and the dividers of a sequence diagram are steps of its story, and that its notes are not left out', () => {
    expect(section).toContain('and its messages in their order are a story that Play walks. Its notes, the heads of its blocks and its dividers are steps of that story too.')
    expect(section).toContain('Notes, colours and text styles are left out, except the notes of a sequence diagram.')
  })
})
