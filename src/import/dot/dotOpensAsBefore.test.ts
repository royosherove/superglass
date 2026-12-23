import { describe, expect, it } from 'vitest'
import { box, cluster, defaults, digraph, edge, graph, node } from './testing/file'
import { answerOf, diagramOf } from './testing/read'

/**
 * DOT files of many makes, and what the reader answers of each, to the letter, in the text beside this row: a
 * change of the reader that turns the drawing of one of them shows there.
 */

/** How Graphviz draws a node, as its output writes it: never read. */
const DRAWING = 'c 7 -#000000 e 99 18 54 18 '
const drawn = (name: string, pos: string, width: string, more: Record<string, string> = {}): string => node(name, { ...more, pos, width, height: '0.5', _draw_: DRAWING })

/** An observatory as the output of Graphviz writes it: a box on the graph, a place and two sides on every node, a route and a place of the label on every edge. */
const observatory = (...more: string[]): string =>
  digraph(
    defaults('graph', { bb: '0,0,414,252' }),
    drawn('dome', '99,234', '2.75', { label: 'Dome' }),
    drawn('lens', '99,162', '1', { label: 'Lens', shape: 'box' }),
    drawn('mount', '27,90', '0.75'),
    drawn('chart', '171,90', '0.75', { shape: 'note' }),
    drawn('clock', '333,18', '1.25', { shape: 'cylinder' }),
    ...more,
    edge(['dome', 'lens'], { label: 'turns', pos: 'e,99,180.1 99,215.7 99,208 99,199 99,190.5', lp: '120,198' }),
    edge(['lens', 'mount'], { pos: 'e,42.5,105.6 83.4,143.9 73.6,134.8 60.9,122.9 49.9,112.6' }),
    edge(['lens', 'chart'], { pos: 'e,155.5,105.6 114.6,143.9 124.4,134.8 137.1,122.9 148.1,112.6' }),
    edge(['chart', 'clock'], { pos: 'e,300.1,33.2 198.1,77.3 223.6,66.2 262.4,49.5 291.8,36.8' }),
  )

/** A number written with noughts in front of it, as long as the longest number that is read. */
const longest = (number: string): string => number.padStart(32, '0')

const THOUSAND = 1000
const ACROSS = 40

/** Each made file under its name. `brief`: its shapes and connectors are said by a count and a sum, not one by one. */
const FILES: ReadonlyArray<readonly [name: string, text: string, brief?: boolean]> = [
  ['a graph as Graphviz writes it', observatory()],
  [
    'the same with two clusters that each say a box, one inside the other',
    observatory(cluster('wing', 'Wing', box('250,100,410,250'), drawn('vault', '300,200', '1'), cluster('niche', 'Niche', box('330,110,400,170'), drawn('stair', '365,140', '0.75')))),
  ],
  ['placed nodes beside a cluster that says no box', observatory(cluster('porch', 'Porch', drawn('annex', '300,200', '1')))],
  ['a default place for all nodes and one node elsewhere', digraph(defaults('node', { pos: '60,60', shape: 'box', width: '1', height: '0.5' }), node('dome'), node('lens'), node('mount', { pos: '260,60' }))],
  ['a small box on the middle of a large one', digraph(node('vault', { shape: 'box', pos: '150,150', width: '5', height: '3' }), node('clock', { shape: 'box', pos: '150,150', width: '1', height: '0.5' }))],
  ['a pos with a third number and a mark of exclamation', digraph(node('dome', { pos: '90,40,12!' }), node('lens', { pos: '200,40!' }), node('mount', { pos: '200,160,7' }), edge(['dome', 'lens']))],
  [
    'the longest numbers that read',
    digraph(node('dome', { pos: `${longest('150')},${longest('275')}`, width: longest('1.5'), height: longest('0.75') }), node('lens', { pos: `${longest('40.5')},${longest('75')}!` }), edge(['dome', 'lens'])),
  ],
  ['a blank round each number', digraph(node('dome', { pos: ' 30 , 60 ', width: ' 1.5 ', height: ' 0.75 ' }), node('lens', { pos: ' 130 , 60 ' }), edge(['dome', 'lens']))],
  [
    'a placed graph with a record, an invisible node, a dashed edge with a label and an edge from a node to itself',
    digraph(
      node('chart', { shape: 'record', label: '{chart|north|south}', pos: '60,200' }),
      node('shade', { style: 'invis', pos: '10,10' }),
      node('lens', { pos: '60,60' }),
      node('mount', { shape: 'box', pos: '220,60' }),
      edge(['chart', 'lens'], { label: 'feeds', style: 'dashed' }),
      edge(['lens', 'lens']),
      edge(['lens', 'mount']),
      edge(['shade', 'mount']),
    ),
  ],
  ['rankdir RL on a placed graph', digraph('rankdir=RL;', node('dome', { pos: '0,0' }), node('lens', { pos: '200,0' }), node('mount', { pos: '200,120' }), edge(['dome', 'lens', 'mount']))],
  [
    'a wide drawing just inside the bounds: two million units from middle to middle',
    digraph(node('dome', { pos: '-500000,0', width: '1', height: '1' }), node('lens', { pos: '500000,0', width: '1', height: '1' }), edge(['dome', 'lens'])),
  ],
  ['a graph with no pos at all', digraph(node('dome'), node('lens', { shape: 'box' }), node('mount'), edge(['dome', 'lens', 'mount']))],
  ['one node with no pos among placed ones', digraph(node('dome', { pos: '0,0' }), node('lens', { pos: '200,0' }), node('mount'), edge(['dome', 'lens', 'mount']))],
  ['one pos that does not read', digraph(node('dome', { pos: '0,0' }), node('lens', { pos: 'left,0' }), node('mount', { pos: '200,120' }), edge(['dome', 'lens', 'mount']))],
  [
    'a file of two graphs',
    digraph(node('dome', { pos: '0,0' }), node('lens', { pos: '200,0' }), edge(['dome', 'lens'])) + graph(node('vault', { pos: '0,0' }), node('stair', { pos: '0,90' }), edge(['vault', 'stair'], undefined, '--')),
  ],
  [
    'a thousand placed nodes on a grid',
    digraph(...Array.from({ length: THOUSAND }, (_, at) => node(`seat${at}`, { pos: `${(at % ACROSS) * 90},${Math.floor(at / ACROSS) * 70}` })), edge(Array.from({ length: ACROSS }, (_, at) => `seat${at}`))),
    true,
  ],
]

describe('DOT files of many makes', () => {
  it('each opens to the drawing that the text beside this row says, to the letter', async () => {
    const said: string[] = []
    for (const [name, text, brief] of FILES) said.push(`# ${name}`, ...answerOf(await diagramOf(text, 'observatory.gv'), brief === true), '')
    expect(FILES).toHaveLength(16)
    await expect(said.join('\n')).toMatchFileSnapshot('./dotOpensAsBefore.txt')
  })
})
