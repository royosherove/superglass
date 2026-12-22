import { describe, expect, it } from 'vitest'
import { SANKEY_TABLE_LIMITS } from '../../model/sankeyTable'
import { FACTORY_LIMITS } from '../../model/validate'
import { onOneLine, partUnder, read, tableRowsOf } from '../../testing/pages'
import { IMPORT_LIMITS } from '../limits'
import { mermaid } from './format'
import { ARCHITECTURE_WORDS, BLOCK_WORDS, C4_WORDS, CLASS_WORDS, ENTITY_WORDS, MINDMAP_WORDS, SANKEY_WORDS, STATE_WORDS } from './kinds'
import { MERMAID_LIMITS } from './limits'

const counted = (figure: number): string => figure.toLocaleString('en-US')
const megabytes = `${MERMAID_LIMITS.fileBytes / IMPORT_LIMITS.megabyte} MB`
const ofEach = counted(IMPORT_LIMITS.laidOfEach)
const figuresIn = (words: string): string[] => words.match(/\b[0-9][0-9,]*\b/g) ?? []

/** The cells of Mermaid's row of the first table of a text. */
const rowOf = (text: string): string[] => tableRowsOf(text).find(([name]) => name === mermaid.name) ?? []

const listed = partUnder(read('docs/import.md'), 'Formats that open')
/** Mermaid's own section of the page: from its heading to the next heading of a format, or to the end. */
const section = onOneLine(listed.slice(listed.indexOf(`\n### ${mermaid.name}\n`)).split('\n### ')[1] ?? '')

describe('what the pages say of a Mermaid file', () => {
  it('docs/import.md says in its table that the app lays the diagram out, and the bounds as the limits hold them', () => {
    const [, , layout, most] = rowOf(listed)
    expect(layout).toBe('Laid out by Superglass')
    expect(most).toBe(`${megabytes}, with ${ofEach} shapes and ${ofEach} connectors`)
  })

  it('docs/import.md says in its section which files open, that the app lays them out, what is left out, and no figure', () => {
    expect(section).toContain('A Mermaid flowchart opens: a file that begins with `flowchart` or `graph`.')
    expect(section).toContain('so Superglass lays the diagram out, in its own colours.')
    expect(section).toContain('Styles, classes, `click` links, icons and pictures are left out.')
    expect(section).toContain('Other kinds of Mermaid diagram do not open. Git graphs, Gantt charts and pie charts do not open.')
    expect(figuresIn(section.replaceAll('C4', ''))).toEqual([])
  })

  it('docs/import.md says in its section that a state diagram opens, by each of its header words, what it needs to open, what each thing becomes, and that notes are left out', () => {
    expect(section).toContain(`A Mermaid state diagram opens too: a file that begins with ${STATE_WORDS.map((word) => `\`${word}\``).join(' or ')}.`)
    expect(section).toContain('It needs at least one transition, one state with a description (`Idle : waits for work`) or one state written with `state`: a file of single words under that first line is not opened, and the message says what it needs.')
    expect(section).toContain('Each state becomes a rounded box, a state that holds other states a zone, a choice a diamond, the start a small dot, the end a small dot with a ring, and each transition a connector with its words.')
    expect(section).toContain('Notes are left out, and the message after opening says how many.')
  })

  it('docs/import.md says in its section that entity relationship and class diagrams open, by each of their header words, what each thing becomes, and that a box keeps its first lines', () => {
    expect(section).toContain(`Mermaid entity relationship and class diagrams open too: a file that begins with ${[...ENTITY_WORDS, ...CLASS_WORDS].map((word) => `\`${word}\``).join(' or ')}.`)
    expect(section).toContain('Each entity or class becomes one box, with its attributes, fields and methods as lines under its name, and each relationship a connector with its words.')
    expect(section).toContain('A box keeps its first lines, and the message after opening says how many boxes were cut short.')
  })

  it('docs/import.md says in its section that a line keeps its angle brackets, and what of a relation and of a group is not drawn', () => {
    expect(section).toContain('A line stays as it is written, so a type such as `List<String>` keeps its angle brackets.')
    expect(section).toContain('The numbers at the ends of a class relation (`"*"`, `"many"`) are not drawn, and the message says how many relations had them.')
    expect(section).toContain('A `subgraph` of an entity diagram is not drawn as a group: its entities are boxes like the others.')
  })

  it('docs/import.md says in its section that an architecture diagram opens, by each of its header words, what each thing becomes, and that the icon of a group is left out', () => {
    expect(section).toContain(`A Mermaid architecture diagram opens too: a file that begins with ${ARCHITECTURE_WORDS.map((word) => `\`${word}\``).join(' or ')}.`)
    expect(section).toContain('Each group becomes a zone, each service a shape and each junction a small dot: a `database` or a `disk` is a cylinder, a `cloud` or the `internet` a cloud, and any other service a box.')
    expect(section).toContain('Each edge becomes a connector, on the sides of its shapes that the file names (`quay:R -- L:ledger`) where they fit the layout.')
    expect(section).toContain('The icon of a group is left out, and the message after opening says how many.')
  })

  it('docs/import.md says in its section that a mind map opens, by its header word, what each line becomes, and that the icon and the classes of a node are left out', () => {
    expect(section).toContain(`A Mermaid mind map opens too: a file that begins with ${MINDMAP_WORDS.map((word) => `\`${word}\``).join(' or ')}.`)
    expect(section).toContain('Each line becomes a shape, joined by a plain line to its parent: the nearest line above it that is set in less.')
    expect(section).toContain('A line of words alone is a rounded box, `id[words]` a box, `id(words)` a rounded box, `id((words))` an ellipse, `id{{words}}` a hexagon and `id)words(` a cloud; `id))words((` is a plain box.')
    expect(section).toContain('The icon and the classes of a node are left out, and the message after opening says how many.')
  })

  it('docs/import.md says in its section that a block diagram opens, by each of its header words, what each thing becomes, and that the app lays the blocks out itself', () => {
    expect(section).toContain(`A Mermaid block diagram opens too: a file that begins with ${BLOCK_WORDS.map((word) => `\`${word}\``).join(' or ')}.`)
    expect(section).toContain('Each block becomes a shape, by the same bracket forms as in a flowchart, a block that holds other blocks a zone, a block arrow a plain box with its words, and each edge a connector with its words.')
    expect(section).toContain('Superglass lays the blocks out itself, so the columns, the widths and the empty cells of the file are not kept, and the message after opening says how many such hints it left out.')
  })

  it('docs/import.md says in its section that a C4 diagram opens, by each of its header words, with the C4 shapes of the app, what each thing becomes and what is left out', () => {
    const words = C4_WORDS.map((word) => `\`${word}\``)
    expect(section).toContain(`A Mermaid C4 diagram opens too: a file that begins with ${words.slice(0, -1).join(', ')} or ${words.at(-1)}.`)
    expect(section).toContain('It opens with the C4 shapes of Superglass: a person, a system, a container, a component, a database and a queue each become their shape, with the name, the kind and the description as lines, a boundary and a deployment node become a zone, and each relation a connector with its words.')
    expect(section).toContain('The title line is not kept: the diagram is named after its file. Styles, tags, sprites, links and the layout settings are left out, and the message after opening says how many.')
  })

  it('docs/import.md says in its section that a Sankey opens, by each of its header words, and that a row that cannot be read is left out', () => {
    expect(section).toContain(`A Mermaid Sankey opens too: a file that begins with ${SANKEY_WORDS.map((word) => `\`${word}\``).join(' or ')}.`)
    expect(section).toContain('A row that cannot be read is left out, and the message after opening says how many.')
  })

  it('docs/import.md says in its section that a sequence diagram opens, what each thing becomes and that its messages, its notes and the heads of its blocks are a story', () => {
    expect(section).toContain('A Mermaid sequence diagram opens too, as a drawing of who talks to whom: each participant is a shape, one connector runs from each sender to each of its receivers, and the messages in their order are a story that Play walks.')
    expect(section).toContain('Its notes and the heads of its blocks are steps of that story too, each a caption at its shape.')
    expect(section).toContain('Git graphs, Gantt charts and pie charts do not open.')
    expect(section.toLowerCase().split('sequence diagram')).toHaveLength(2)
  })

  it('SECURITY.md says the same bounds, how many messages, notes and heads of blocks of a sequence diagram its story tells, and that nothing of a front block, a directive, a click or a style is read, followed or run', () => {
    const [, said] = rowOf(partUnder(read('SECURITY.md'), 'What Superglass reads from a file of another diagram tool'))
    expect(said).toContain(`A file of ${megabytes} at the most, with ${ofEach} shapes and ${ofEach} connectors at the most.`)
    expect(said).toContain('A front block, a directive, a `click` and a style are skipped: nothing in them is read, followed or run.')
    const [characters, rows] = [counted(SANKEY_TABLE_LIMITS.characters), counted(SANKEY_TABLE_LIMITS.rows)]
    expect(said).toContain(`Only a flowchart, a state diagram, an entity relationship diagram, a class diagram, an architecture diagram, a mind map, a block diagram, a sequence diagram, a C4 diagram and a Sankey are read. A Sankey is read as a table of ${characters} characters and ${rows} rows at the most.`)
    const steps = counted(FACTORY_LIMITS.steps)
    expect(said).toContain(`The first ${steps} messages, notes and heads of blocks of a sequence diagram become the steps of its story; the messages and notes after them are counted and left out of it.`)
    expect(figuresIn(said)).toEqual([megabytes.split(' ')[0], ofEach, ofEach, characters, rows, steps])
  })
})
