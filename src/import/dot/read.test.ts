import { describe, expect, it } from 'vitest'
import { box, cluster, defaults, digraph, edge, graph, node, set, subgraph } from './testing/file'
import { joinsOf, labelsOf, leftOutOf, opened, refusalOf } from './testing/read'
import { walk } from './walk'

/** The box that each cluster of a text says of itself, as it is written, in the order of the clusters. */
function boxesOf(text: string): Array<string | undefined> {
  const read = walk(text)
  read.on(Infinity)
  const walked = read.end()
  if ('kind' in walked) throw new Error(`refused: ${walked.kind}`)
  return walked.zones.map((zone) => zone.look.bb)
}

describe('a DOT graph as a drawing', () => {
  it('makes two ellipses and one connector with an arrow at its end of a digraph of two nodes and one edge', () => {
    const read = opened(digraph(node('a'), node('b'), edge(['a', 'b'])))
    expect(read.drawn.shapes).toEqual([
      { kind: 'ellipse', label: 'a' },
      { kind: 'ellipse', label: 'b' },
    ])
    expect(read.drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, style: { arrowStart: 'none', arrowEnd: 'arrow' } }])
    expect(read.drawn.zones).toEqual([])
    expect(read).toMatchObject({ parts: 1, leftOut: [] })
  })

  it('makes connectors with no heads of a graph', () => {
    const read = opened(graph(edge(['a', 'b'], undefined, '--')))
    expect(read.drawn.connectors[0].style).toEqual({ arrowStart: 'none', arrowEnd: 'none' })
  })

  it('makes one connector of two equal edges where the graph is strict, and two where it is not', () => {
    const lines = [edge(['a', 'b']), edge(['a', 'b']), edge(['b', 'a'])]
    expect(joinsOf(opened(digraph(...lines)))).toEqual(['a>b', 'a>b', 'b>a'])
    expect(joinsOf(opened(`strict ${digraph(...lines)}`))).toEqual(['a>b', 'b>a'])
    expect(joinsOf(opened(`strict ${graph(...lines.map((line) => line.replace('->', '--')))}`))).toEqual(['a>b'])
  })

  it('makes a node that is named only in an edge, one shape of a node named twice, and two connectors of a chain', () => {
    const read = opened(digraph(edge(['a', 'b', 'c']), node('b', { label: 'Second' }), node('b')))
    expect(labelsOf(read)).toEqual(['a', 'Second', 'c'])
    expect(joinsOf(read)).toEqual(['a>Second', 'Second>c'])
  })

  it('makes one connector for every pair where an end is a set', () => {
    expect(joinsOf(opened(digraph(edge(['a', set('b', 'c')]))))).toEqual(['a>b', 'a>c'])
    expect(joinsOf(opened(digraph(edge([set('a', 'b'), set('c', 'd')]))))).toEqual(['a>c', 'a>d', 'b>c', 'b>d'])
    expect(joinsOf(opened(digraph(edge([set('a', 'a', 'b'), 'c', subgraph('s', node('d'), set('e'))]))))).toEqual(['a>c', 'b>c', 'c>d', 'c>e'])
  })

  it('makes an edge from a node to itself a loop', () => {
    expect(joinsOf(opened(digraph(edge(['a', 'a']))))).toEqual(['a>a'])
  })

  it('holds defaults for what is made after them, and only inside their braces', () => {
    const read = opened(digraph(node('before'), `{ ${defaults('node', { shape: 'box' })} ${node('inside')} }`, node('after'), defaults('node', { shape: 'diamond' }), node('last'), node('before')))
    expect(read.drawn.shapes.map((shape) => `${shape.label}:${shape.kind}`)).toEqual(['before:ellipse', 'inside:box', 'after:ellipse', 'last:diamond'])
  })

  it('holds the defaults of edges the same way, and an edge takes its own list for its whole chain', () => {
    const read = opened(digraph(defaults('edge', { style: 'dashed' }), edge(['a', 'b']), edge(['b', 'c', 'd'], { style: 'dotted', label: 'next' })))
    expect(read.drawn.connectors.map((connector) => `${connector.style?.dash}:${connector.label ?? ''}`)).toEqual(['dashed:', 'dotted:next', 'dotted:next'])
  })

  it.each([
    [['box', 'rect', 'rectangle', 'square'], 'box'],
    [['ellipse', 'oval', 'circle', 'doublecircle', 'egg', 'point', 'Mcircle'], 'ellipse'],
    [['diamond', 'Mdiamond'], 'diamond'],
    [['hexagon'], 'hexagon'],
    [['parallelogram'], 'parallelogram'],
    [['cylinder'], 'cylinder'],
    [['note'], 'note'],
    [['plaintext', 'none', 'plain'], 'text'],
  ])('makes each of %j a shape of the kind %s, and counts none of them', (shapes, kind) => {
    const read = opened(digraph(...shapes.map((shape) => node(`n_${shape}`, { shape }))))
    expect(read.drawn.shapes.map((shape) => shape.kind)).toEqual(shapes.map(() => kind))
    expect(read.leftOut).toEqual([])
  })

  it('makes a rounded box of a box whose style is rounded', () => {
    const read = opened(digraph(node('a', { shape: 'box', style: 'filled, rounded' }), node('b', { shape: 'box', style: 'filled' })))
    expect(read.drawn.shapes.map((shape) => shape.kind)).toEqual(['roundedBox', 'box'])
  })

  it('makes a plain box of a shape that the app has not, and counts it', () => {
    const read = opened(digraph(node('a', { shape: 'house' }), node('b', { shape: 'folder' }), node('c', { shape: 'Box' })))
    expect(read.drawn.shapes.map((shape) => shape.kind)).toEqual(['box', 'box', 'box'])
    expect(read.leftOut).toEqual([{ kind: 'otherShapes', count: 3 }])
  })

  it('makes a box of a record with each field on a line, and counts it', () => {
    const read = opened(digraph(node('r', { shape: 'record', label: '{left|<f0> middle|right}' }), node('m', { shape: 'Mrecord', label: 'a|b' })))
    expect(read.drawn.shapes).toEqual([
      { kind: 'box', label: 'left\nmiddle\nright' },
      { kind: 'roundedBox', label: 'a\nb' },
    ])
    expect(read.leftOut).toEqual([{ kind: 'tables', count: 2 }])
  })

  it('reads a file past a node whose label stands between angle brackets: that node says the words of its table', () => {
    const read = opened(digraph(node('t', { shape: 'none', label: '<<table><tr><td port="p">one</td><td>two</td></tr></table>>' }), node('second'), node('third', { label: 'Third' }), edge(['t', 'second', 'third'])))
    expect(read.drawn.shapes).toEqual([
      { kind: 'box', label: 'one two' },
      { kind: 'ellipse', label: 'second' },
      { kind: 'ellipse', label: 'Third' },
    ])
    expect(joinsOf(read)).toEqual(['one two>second', 'second>Third'])
    expect(read.leftOut).toEqual([{ kind: 'tables', count: 1 }])
  })

  it('makes a zone of a cluster, with its title and its nodes inside; a cluster in a cluster stands inside; another subgraph makes none', () => {
    const read = opened(
      digraph(
        cluster('outer', 'Outer', node('a'), cluster('inner', 'Inner', node('b')), subgraph('plain', node('c'))),
        subgraph('loose', node('d')),
        `{ ${node('e')} }`,
        cluster('second', 'Second', node('f')),
      ),
    )
    expect(read.drawn.zones).toEqual([{ label: 'Outer' }, { label: 'Inner', zone: 0 }, { label: 'Second' }])
    expect(read.drawn.shapes.map((shape) => `${shape.label}:${shape.zone ?? ''}`)).toEqual(['a:0', 'b:1', 'c:0', 'd:', 'e:', 'f:2'])
  })

  it('stands a node that is named in several clusters in the deepest, of two as deep in the first, and wherever it was named first', () => {
    const read = opened(digraph(edge(['a', 'b']), cluster('one', 'One', node('a'), node('b'), cluster('deep', 'Deep', node('b'))), cluster('two', 'Two', node('a'))))
    expect(read.drawn.shapes.map((shape) => `${shape.label}:${shape.zone}`)).toEqual(['a:0', 'b:1'])
  })

  it('takes a cluster that is written twice as one zone, with what it said of itself the first time', () => {
    const read = opened(digraph(cluster('one', 'One', node('a')), 'subgraph cluster_one { b }'))
    expect(read.drawn.zones).toEqual([{ label: 'One' }])
    expect(read.drawn.shapes.map((shape) => shape.zone)).toEqual([0, 0])
  })

  it('hands no box down: a cluster wears the one that stands between its own braces, and none of the graph, of a cluster or of other braces around it', () => {
    const bare = 'subgraph cluster_bare { a }'
    expect(boxesOf(digraph(box('0,0,9,9'), bare))).toEqual([undefined])
    expect(boxesOf(digraph(defaults('graph', { bb: '0,0,9,9' }), bare))).toEqual([undefined])
    expect(boxesOf(digraph(subgraph('cluster_around', box('0,0,9,9'), bare)))).toEqual(['0,0,9,9', undefined])
    expect(boxesOf(digraph(`{ ${box('0,0,9,9')} ${bare} }`))).toEqual([undefined])
    expect(boxesOf(digraph(subgraph('cluster_around', `{ ${box('0,0,9,9')} }`, subgraph('row', box('1,1,8,8')), 'a')))).toEqual([undefined])
    // Its title and its direction are still those of the braces around it.
    expect(opened(digraph('label=Yard;', box('0,0,9,9'), bare)).drawn.zones).toEqual([{ label: 'Yard' }])
  })

  it('takes the box of a cluster from the bare key and from a graph statement with a list, and of a cluster that is written twice the one that it said last', () => {
    expect(boxesOf(digraph(subgraph('cluster_one', box('1,2,3,4'), 'a')))).toEqual(['1,2,3,4'])
    expect(boxesOf(digraph(subgraph('cluster_one', defaults('graph', { bb: '1,2,3,4' }), 'a')))).toEqual(['1,2,3,4'])
    expect(boxesOf(digraph(subgraph('cluster_one', box('1,2,3,4'), 'a'), subgraph('cluster_one', 'b')))).toEqual(['1,2,3,4'])
    expect(boxesOf(digraph(subgraph('cluster_one', box('1,2,3,4'), 'a'), subgraph('cluster_one', box('5,6,7,8'), 'b')))).toEqual(['5,6,7,8'])
  })

  it('joins a cluster past the thirty-second inside one another to the one around it, and counts it', () => {
    const deep = Array.from({ length: 34 }, (_, at) => `subgraph cluster_${at} {`).join(' ') + ' a ' + '}'.repeat(34)
    const read = opened(digraph(deep))
    expect(read.drawn.zones).toHaveLength(32)
    expect(read.drawn.shapes).toEqual([{ kind: 'ellipse', label: 'a', zone: 31 }])
    expect(read.leftOut).toEqual([{ kind: 'merged', count: 2 }])
  })

  it.each([
    ['LR', 'right', 0],
    ['TB', 'down', 0],
    ['RL', 'right', 1],
    ['BT', 'down', 1],
  ])('lays the flow of rankdir %s to the %s', (rankdir, direction, turned) => {
    const read = opened(digraph(`rankdir=${rankdir};`, node('a')))
    expect(read.drawn.direction).toBe(direction)
    expect(leftOutOf(read, 'notRead')).toBe(turned)
  })

  it('lays the flow down where no direction is written, and reads the direction of the graph alone', () => {
    expect(opened(digraph(node('a'))).drawn.direction).toBe('down')
    expect(opened(digraph(defaults('graph', { rankdir: 'LR' }), node('a'))).drawn.direction).toBe('right')
    expect(opened(digraph(subgraph('s', 'rankdir=LR;', node('a')))).drawn.direction).toBe('down')
  })

  it.each([
    [{ dir: 'back' }, 'arrow', 'none'],
    [{ dir: 'both' }, 'arrow', 'arrow'],
    [{ dir: 'none' }, 'none', 'none'],
    [{ dir: 'forward', arrowhead: 'dot' }, 'none', 'dot'],
    [{ arrowhead: 'odot' }, 'none', 'dot'],
    [{ arrowhead: 'tee' }, 'none', 'bar'],
    [{ arrowhead: 'none' }, 'none', 'none'],
    [{ arrowhead: 'vee' }, 'none', 'arrow'],
    [{ arrowhead: 'olnormal' }, 'none', 'arrow'],
    [{ dir: 'both', arrowtail: 'tee', arrowhead: 'inv' }, 'bar', 'arrow'],
    [{ arrowtail: 'dot' }, 'none', 'arrow'],
  ])('sets the two heads of an edge that says %j, and counts nothing', (attributes, arrowStart, arrowEnd) => {
    const read = opened(digraph(edge(['a', 'b'], attributes)))
    expect(read.drawn.connectors[0].style).toEqual({ arrowStart, arrowEnd })
    expect(read.leftOut).toEqual([])
  })

  it('draws an arrow for a head that the app has not, and counts it', () => {
    const read = opened(digraph(edge(['a', 'b'], { arrowhead: 'crow' }), edge(['a', 'c'], { arrowhead: 'invdot' }), edge(['a', 'd'], { arrowhead: 'spear' }), edge(['a', 'e'], { style: 'bold' })))
    expect(read.drawn.connectors.map((connector) => connector.style?.arrowEnd)).toEqual(['arrow', 'arrow', 'arrow', 'arrow'])
    expect(read.leftOut).toEqual([{ kind: 'styles', count: 4 }])
  })

  it('draws a dashed and a dotted edge so', () => {
    const read = opened(digraph(edge(['a', 'b'], { style: 'dashed' }), edge(['a', 'c'], { style: 'dotted' }), edge(['a', 'd'], { style: 'solid' })))
    expect(read.drawn.connectors.map((connector) => connector.style?.dash)).toEqual(['dashed', 'dotted', undefined])
  })

  it('leaves an invisible edge out, and an invisible node with its edges, and counts each', () => {
    const read = opened(digraph(node('ghost', { style: 'invis' }), edge(['a', 'ghost', 'b']), edge(['a', 'b'], { style: 'invis' }), edge(['a', 'b'])))
    expect(labelsOf(read)).toEqual(['a', 'b'])
    expect(joinsOf(read)).toEqual(['a>b'])
    expect(read.leftOut).toEqual([{ kind: 'hidden', count: 4 }])
  })

  it('reads past a port: the edge ends on the node, and the port is counted', () => {
    const read = opened('digraph { a:out:e -> b:in; c:w }')
    expect(joinsOf(read)).toEqual(['a>b'])
    expect(labelsOf(read)).toEqual(['a', 'b', 'c'])
    expect(read.leftOut).toEqual([{ kind: 'notRead', count: 3 }])
  })

  it('breaks the line of a label at its three escapes, writes out the name of the node and of the graph, and leaves the other escapes as they are written', () => {
    const read = opened('digraph plan { a [label="one\\ntwo\\lthree\\rfour\\l"]; b [label="\\N of \\G \\\\ end \\q \\E"]; c [label="say \\"hi\\"" + " twice"] }')
    expect(labelsOf(read)).toEqual(['one\ntwo\nthree\nfour', 'b of plan \\ end \\q \\E', 'say "hi" twice'])
  })

  it('reads the three comments, keywords in any letter case, a quoted keyword as a name, and statements with and without a semicolon', () => {
    const read = opened(`// a tool wrote this
# 1 "deps.gv"
/* the graph
   of the day */ STRICT DiGraph "graph" {
  NODE [shape=box] // every node
  "node" -> "Edge"; a b
  c /* between */ -> a;;
  SubGraph cluster_x { label = X d }
  EDGE [style=dashed]
  d -> "subgraph"
}`)
    expect(read.drawn.shapes.map((shape) => `${shape.label}:${shape.kind}`)).toEqual(['node:box', 'Edge:box', 'a:box', 'b:box', 'c:box', 'd:box', 'subgraph:box'])
    expect(joinsOf(read)).toEqual(['node>Edge', 'c>a', 'd>subgraph'])
    expect(read.drawn.connectors.map((connector) => connector.style?.dash)).toEqual([undefined, undefined, 'dashed'])
    expect(read.drawn.zones).toEqual([{ label: 'X' }])
  })

  it('reads the first graph of a file and counts the others', () => {
    const read = opened(`${digraph(node('a'))}\n// the second\n${graph(node('b'), '{ "}" <<a>b> }')}strict digraph third { c -> d }`)
    expect(read.parts).toBe(3)
    expect(labelsOf(read)).toEqual(['a'])
  })

  it('says what was left out by its kind, the larger count first', () => {
    const read = opened(
      digraph(
        'label="The whole graph";',
        node('a', { shape: 'star', URL: 'http://127.0.0.1:9/a', tooltip: 'more' }),
        node('b', { shape: 'tab', image: '/opt/pictures/b.png', pos: '10,20' }),
        node('c', { shape: 'cds', pos: '30,40', xlabel: 'aside' }),
        edge(['a', 'b'], { headlabel: 'h', taillabel: 't', edgehref: 'http://127.0.0.1:9/e' }),
      ),
    )
    expect(read.leftOut).toEqual([
      { kind: 'notRead', count: 4 },
      { kind: 'otherShapes', count: 3 },
      { kind: 'links', count: 2 },
      { kind: 'pictures', count: 1 },
      { kind: 'places', count: 1 },
    ])
  })

  it('counts once a shape that says a detail of its own or carries a link, and keeps no word of the detail', () => {
    const id = '123456789012'
    const read = opened(
      digraph(
        node('a', { state: 'planned', accountId: id }),
        node('b', { URL: 'http://127.0.0.1:9/b', team: 'ledger' }),
        node('c', { color: 'red', fontname: 'Arial', fillcolor: 'blue', penwidth: '2', width: '1.5', comment: 'no detail' }),
        `{ ${defaults('node', { owner: 'desk' })} ${node('d')} ${node('e')} }`,
        node('f'),
      ),
    )
    expect(read.leftOut).toEqual([{ kind: 'links', count: 4 }])
    expect(['planned', id, 'ledger', 'desk'].filter((word) => JSON.stringify(read).includes(word))).toEqual([])
  })

  it('gives the same drawing of the same text read twice', () => {
    const text = digraph(cluster('x', 'X', node('a', { shape: 'record' })), edge(['a', set('b', 'c')], { style: 'invis' }), edge(['b', 'c']))
    expect(opened(text)).toEqual(opened(text))
  })

  it.each([
    ['', 'notThis'],
    ['a -> b', 'notThis'],
    ['graph TD\n A-->B', 'notThis'],
    ['digraph { }', 'nothingDrawn'],
    ['digraph { a [style=invis] }', 'nothingDrawn'],
    ['digraph { a -> }', 'damaged'],
    ['digraph { a -> b', 'damaged'],
    ['digraph { a [label=', 'damaged'],
    ['digraph { a = }', 'damaged'],
    ['digraph { node }', 'damaged'],
    ['digraph { subgraph x a }', 'damaged'],
    ['digraph { digraph { a } }', 'damaged'],
    ['digraph { a } }', 'damaged'],
    ['digraph { a } and more', 'damaged'],
    ['digraph { a } digraph { b', 'damaged'],
    ['digraph { "a" + b }', 'damaged'],
  ])('refuses %j as %s', (text, kind) => {
    expect(refusalOf(text)).toEqual({ kind })
  })
})
