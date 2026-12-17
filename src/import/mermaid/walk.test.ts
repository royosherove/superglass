import { describe, expect, it } from 'vitest'
import { DEFAULT_EDGE_STYLE } from '../../model/defaults'
import { leftOutOf } from '../leftOut'
import type { Drawn } from '../laid'
import { address, flowchart, link, node, subgraph, tag } from './testing/text'
import { walk } from './walk'

/** The drawing of a text that is read, and the count of each kind that was left out of it. */
function read(text: string): { drawn: Drawn; left: Record<string, number> } {
  const walked = walk(text)
  if ('refused' in walked) throw new Error(`refused: ${JSON.stringify(walked.refused)}`)
  return { drawn: walked.drawn, left: Object.fromEntries(leftOutOf(walked.tally).map((one) => [one.kind, one.count])) }
}

const refusal = (text: string): unknown => {
  const walked = walk(text)
  return 'refused' in walked ? walked.refused : null
}

const labels = (drawn: Drawn): string[] => drawn.shapes.map((shape) => shape.label)
const ends = (drawn: Drawn): string[] =>
  drawn.connectors.map(({ from, to }) => [from, to].map((end) => ('shape' in end ? drawn.shapes[end.shape].label : `zone ${drawn.zones[end.zone].label}`)).join(' > '))

describe('a flowchart, read into shapes, zones and connectors', () => {
  it('reads two boxes and an arrow: two shapes with their words and one connector, running down', () => {
    const { drawn, left } = read(flowchart([link(node('A', 'Start'), node('B', 'Stop'))]))
    expect(drawn).toEqual({
      shapes: [{ kind: 'box', label: 'Start' }, { kind: 'box', label: 'Stop' }],
      zones: [],
      connectors: [{ from: { shape: 0 }, to: { shape: 1 }, style: { arrowEnd: 'arrow' } }],
      direction: 'down',
    })
    expect(left).toEqual({})
  })

  it('shows the id of a node with no words, and keeps the last words of an id that is written again', () => {
    const { drawn } = read(flowchart(['A', node('B', 'first'), link('A', node('B', 'last')), 'B']))
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'A' }, { kind: 'box', label: 'last' }])
  })

  it.each([
    ['[', ']', 'box'],
    ['(', ')', 'roundedBox'],
    ['([', '])', 'roundedBox'],
    ['{', '}', 'diamond'],
    ['{{', '}}', 'hexagon'],
    ['((', '))', 'ellipse'],
    ['(-', '-)', 'ellipse'],
    ['[(', ')]', 'cylinder'],
    ['[/', '/]', 'parallelogram'],
    ['[\\', '\\]', 'parallelogram'],
  ])('a node written %s words %s is one shape of its kind, with nothing left out', (open, close, kind) => {
    const { drawn, left } = read(flowchart([node('A', 'the words', [open, close])]))
    expect(drawn.shapes).toEqual([{ kind, label: 'the words' }])
    expect(left).toEqual({})
  })

  it.each([
    ['[[', ']]', 'box'],
    ['>', ']', 'box'],
    ['[/', '\\]', 'box'],
    ['[\\', '/]', 'box'],
    ['(((', ')))', 'ellipse'],
  ])('a node written %s words %s has no kind of its own: a plain shape, counted as another shape', (open, close, kind) => {
    const { drawn, left } = read(flowchart([node('A', 'the words', [open, close])]))
    expect(drawn.shapes).toEqual([{ kind, label: 'the words' }])
    expect(left).toEqual({ otherShapes: 1 })
  })

  it('keeps words in quotes as they are, with the brackets and line ends inside them', () => {
    const { drawn } = read(flowchart([node('A', '"one [two] (three); four"'), node('B', '"over\ntwo lines"', ['(', ')'])]))
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'one [two] (three); four' },
      { kind: 'roundedBox', label: 'over\ntwo lines' },
    ])
  })

  const thick = 2 * DEFAULT_EDGE_STYLE.width
  it.each([
    ['-->', { arrowEnd: 'arrow' }, {}],
    ['---', { arrowEnd: 'none' }, {}],
    ['-.->', { arrowEnd: 'arrow', dash: 'dotted' }, {}],
    ['-.-', { arrowEnd: 'none', dash: 'dotted' }, {}],
    ['==>', { arrowEnd: 'arrow', width: thick }, {}],
    ['===', { arrowEnd: 'none', width: thick }, {}],
    ['--o', { arrowEnd: 'dot' }, {}],
    ['--x', { arrowEnd: 'bar' }, { styles: 1 }],
    ['<-->', { arrowStart: 'arrow', arrowEnd: 'arrow' }, {}],
    ['o--o', { arrowStart: 'dot', arrowEnd: 'dot' }, {}],
    ['x--x', { arrowStart: 'bar', arrowEnd: 'bar' }, { styles: 1 }],
    ['<-.->', { arrowStart: 'arrow', arrowEnd: 'arrow', dash: 'dotted' }, {}],
    ['--->', { arrowEnd: 'arrow' }, { layoutHints: 1 }],
    ['-----', { arrowEnd: 'none' }, { layoutHints: 1 }],
  ])('the link %s is one connector with its heads, dash and width', (arrow, style, leftOut) => {
    const { drawn, left } = read(flowchart([link('A', 'B', arrow)]))
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, style }])
    expect(left).toEqual(leftOut)
  })

  it.each([
    ['A -->|the words| B', { arrowEnd: 'arrow' }],
    ['A -- the words --> B', { arrowEnd: 'arrow' }],
    ['A -- the words --- B', { arrowEnd: 'none' }],
    ['A ---|the words| B', { arrowEnd: 'none' }],
    ['A -. the words .-> B', { arrowEnd: 'arrow', dash: 'dotted' }],
    ['A == the words ==> B', { arrowEnd: 'arrow', width: thick }],
    ['A-->|"the words"|B', { arrowEnd: 'arrow' }],
  ])('the words of %s are the label of its connector', (line, style) => {
    const { drawn, left } = read(flowchart([line]))
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, label: 'the words', style }])
    expect(left).toEqual({})
  })

  it('makes every connector of a chain and of two lists, in the order of the file, and one from a shape to itself', () => {
    const { drawn } = read(flowchart(['A --> B --> C', 'D & E --> F & G', 'A --> A']))
    expect(ends(drawn)).toEqual(['A > B', 'B > C', 'D > F', 'D > G', 'E > F', 'E > G', 'A > A'])
  })

  it('draws no connector for an invisible link, keeps its shapes and counts a hint for the layout', () => {
    const { drawn, left } = read(flowchart(['A ~~~ B']))
    expect(labels(drawn)).toEqual(['A', 'B'])
    expect(drawn.connectors).toEqual([])
    expect(left).toEqual({ layoutHints: 1 })
  })

  it('reads past the id of a link, and draws no shape for the details of how a link is shown', () => {
    const { drawn, left } = read(flowchart(['A e1@--> B', 'e1@{ animate: true }', 'A@{ animate: true }']))
    expect(ends(drawn)).toEqual(['A > B'])
    expect(labels(drawn)).toEqual(['A', 'B'])
    expect(left).toEqual({ styles: 2 })
  })

  it('takes the label of the details of a node and counts its shape, over lines too', () => {
    const { drawn, left } = read(flowchart(['A@{ shape: cyl, label: "The store" } --> B@{', '  shape: doc', '  label: Plain words', '}']))
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'The store' }, { kind: 'box', label: 'Plain words' }])
    expect(ends(drawn)).toEqual(['The store > Plain words'])
    expect(left).toEqual({ otherShapes: 2 })
  })

  it('breaks a line at a written break and at a break tag, and keeps the words of other tags', () => {
    const { drawn } = read(flowchart([`A["one${tag('br')}two${tag('br/')}three"]`, 'B[four\\nfive]', `C[${tag('b')}bold${tag('/b')} words]`]))
    expect(labels(drawn)).toEqual(['one\ntwo\nthree', 'four\nfive', 'bold words'])
  })

  it('makes a subgraph a zone under its title, with the shapes that are first named in it; one stands in another', () => {
    const inner = subgraph('in', [node('C', 'deep')], 'Inner room')
    const { drawn } = read(flowchart(['A', ...subgraph('out', ['A --> B', ...inner], 'Outer room'), ...subgraph('Alone', ['B --> D'])]))
    expect(drawn.zones).toEqual([{ label: 'Outer room' }, { label: 'Inner room', zone: 0 }, { label: 'Alone' }])
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'A', zone: 0 },
      { kind: 'box', label: 'B', zone: 0 },
      { kind: 'box', label: 'deep', zone: 1 },
      { kind: 'box', label: 'D', zone: 2 },
    ])
  })

  it('reads a title in quotes, and ends a link on a subgraph that is written before it on the zone', () => {
    const { drawn, left } = read(flowchart([...subgraph('"The first room"', ['A']), ...subgraph('two', ['B'], '"Second"'), 'A --> two', 'two --> B', 'two --> two']))
    expect(drawn.zones).toEqual([{ label: 'The first room' }, { label: 'Second' }])
    expect(ends(drawn)).toEqual(['A > zone Second', 'zone Second > B'])
    expect(left).toEqual({ looseConnectors: 1 })
  })

  it.each([
    ['flowchart LR', 'right', {}],
    ['flowchart TD', 'down', {}],
    ['flowchart TB', 'down', {}],
    ['flowchart', 'down', {}],
    ['graph', 'down', {}],
    ['flowchart-elk LR', 'right', {}],
    ['flowchart RL', 'right', { layoutHints: 1 }],
    ['graph BT', 'down', { layoutHints: 1 }],
  ])('%s runs %s', (header, direction, leftOut) => {
    const { drawn, left } = read(flowchart(['A --> B'], header))
    expect(drawn.direction).toBe(direction)
    expect(left).toEqual(leftOut)
  })

  it('counts a direction that a subgraph asks for as a hint, and reads on', () => {
    const { drawn, left } = read(flowchart(subgraph('one', ['direction LR', 'A --> B'])))
    expect(ends(drawn)).toEqual(['A > B'])
    expect(left).toEqual({ layoutHints: 1 })
  })

  it('reads the same text twice into the same drawing', () => {
    const text = flowchart(['A[one] --> B{two}', ...subgraph('s', ['C & D --> A'], 'Room'), 'style A fill:#f00'])
    expect(read(text)).toEqual(read(text))
  })

  it('reads the old form on one line, statements parted by semicolons', () => {
    const { drawn } = read('graph TD; A-->B{Decide}; B-->|yes|C')
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'A' }, { kind: 'diamond', label: 'Decide' }, { kind: 'box', label: 'C' }])
    expect(ends(drawn)).toEqual(['A > Decide', 'Decide > C'])
  })

  it('takes a slash, a name that begins with a dot and a name with a hyphen as ids', () => {
    const { drawn } = read(flowchart(['/ --> .workdirs', '.workdirs --> a-b', 'a-b-->/']))
    expect(labels(drawn)).toEqual(['/', '.workdirs', 'a-b'])
    expect(ends(drawn)).toEqual(['/ > .workdirs', '.workdirs > a-b', 'a-b > /'])
  })
})

describe('what a flowchart asks for and a diagram does not carry', () => {
  it('leaves styles, classes, links, icons and pictures out, counts each, and keeps no address and no name of a function', () => {
    const picture = address('pic.png')
    const { drawn, left } = read(
      flowchart([
        'A[fa:fa-car The car]:::loud --> B',
        `click A href "${address('page')}"`,
        'click B call runThis()',
        'style A fill:#f9f,stroke:#333',
        'classDef loud fill:#f00;',
        'class A,B loud',
        'linkStyle 0 stroke:#00f',
        `C@{ img: "${picture}", label: "Shown" }`,
        `D["${tag(`img src='${picture}'`)} seen ${tag(`a href='${address('more')}'`)}here${tag('/a')}"]`,
        'E["`read [the page](' + address('book') + ') first`"]',
        `F["${tag('script')}hidden()${tag('/script')}Plain"]`,
      ]),
    )
    expect(labels(drawn)).toEqual(['The car', 'B', 'Shown', 'seen here', 'read the page first', 'Plain'])
    expect(left).toEqual({ styles: 5, links: 4, icons: 1, pictures: 2 })
    const whole = JSON.stringify(drawn)
    for (const never of ['https', 'example', 'pic.png', 'runThis', 'href', 'fill', 'stroke', 'hidden']) expect(whole).not.toContain(never)
  })

  it('makes a diagram inside the diagram one plain box and reads none of its lines', () => {
    const { drawn, left } = read(flowchart(['A --> B', 'mermaid other {', '  sequenceDiagram', '  X ->> Y: hello', '}', 'B --> C']))
    expect(labels(drawn)).toEqual(['A', 'B', 'other', 'C'])
    expect(left).toEqual({ inside: 1 })
  })

  it('reads past what describes the chart for a reader who cannot see it', () => {
    const { drawn, left } = read(flowchart(['accTitle: A title', 'accDescr: One line', 'accDescr {', 'Several', 'lines', '}', 'A --> B']))
    expect(labels(drawn)).toEqual(['A', 'B'])
    expect(left).toEqual({})
  })

  it('skips a statement that it cannot read, counts it, and reads the next', () => {
    const { drawn, left } = read(flowchart(['A --> B', 'A -> B', 'C[never closed', ') --> A', 'end', 'B --> D']))
    expect(ends(drawn)).toEqual(['A > B', 'B > D'])
    expect(left).toEqual({ notRead: 4 })
  })

  it('changes nothing for comments, a front block and a directive, which it never reads', () => {
    const plain = read(flowchart(['A --> B']))
    const dressed = ['---', 'title: A --> Z', 'config: { theme: dark }', '---', '%%{init: {"theme": "forest", "securityLevel": "loose"}}%%', '%% C --> D', flowchart(['%% E --> F', 'A --> B'])].join('\n')
    expect(read(dressed)).toEqual(plain)
  })
})

describe('a text that is not opened', () => {
  it.each([
    ['a front block that never closes', '---\ntitle: one\nflowchart TD\nA --> B\n', { kind: 'notThis' }],
    ['no header at all', '%% a comment alone\n', { kind: 'notThis' }],
    ['plain words', 'flowchart of our release\nA --> B\n', { kind: 'notThis' }],
    ['a graph of another tool', 'graph TD {\n A -- B\n}\n', { kind: 'notThis' }],
    ['a graph of another tool with its brace on the next line', 'graph\n{\n A -- B\n}\n', { kind: 'notThis' }],
    ['a flowchart with no node', 'flowchart TD\n%% nothing\nstyle A fill:#f00\n', { kind: 'nothingDrawn' }],
    ['a sequence diagram', 'sequenceDiagram\nA->>B: hello\n', { kind: 'own', key: 'sequence' }],
    ['a state diagram', '%% first\nstateDiagram-v2\n[*] --> A\n', { kind: 'own', key: 'state' }],
    ['a pie chart', 'pie title Pets\n"Dogs" : 3\n', { kind: 'own', key: 'pie' }],
  ])('%s is refused', (_what, text, refused) => {
    expect(refusal(text)).toEqual(refused)
  })
})
