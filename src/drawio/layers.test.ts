import { describe, expect, it } from 'vitest'
import { createLayer } from '../model/defaults'
import { DRAWIO_LIMITS } from './limits'
import { arrow, box, cell, holdsOfEveryFixture, opened, wrapped } from './testing/file'

/** A layer of a file: a cell under the first cell that is no shape and no connector. */
const layer = (id: string, name = '', more = ''): string => cell(`id="${id}" value="${name}" parent="0"${more}`)

/** A file of one page whose layers the row writes. */
const layered = (...cells: string[]): string => `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`

/** A connector that lies on a layer. */
const line = (id: string, source: string, target: string, on: string): string => cell(`id="${id}" edge="1" parent="${on}" source="${source}" target="${target}"`)

/** A text of these code points. */
const marks = (...codes: number[]): string => String.fromCodePoint(...codes)

type Opened = Awaited<ReturnType<typeof opened>>

/** The layers of a diagram as a person meets them: each by its id and name, with what is not usual of it. */
const layersOf = ({ doc }: Opened): string[] => doc.layers.map((one) => [one.id, one.name, ...(one.visible ? [] : ['hidden']), ...(one.locked ? ['locked'] : [])].join(' '))

/** Each shape by its label, with the layer that it stands on. */
const standsOn = ({ nodes }: Opened): string[] => nodes.map((node) => `${node.label} ${node.layerId}`)

/** The connectors by the labels of their two ends. */
const joins = ({ doc, edges }: Opened): string[] => edges.map((edge) => `${doc.nodes[edge.source.nodeId].label} ${doc.nodes[edge.target.nodeId].label}`)

/** The name that a diagram keeps of a layer of this name, and how many things the reading counts as not read. */
async function named(name: string, style = ''): Promise<[string, number]> {
  const answer = await opened(layered(layer('1', name, ` style="${style}"`), box('a', 'Alpha', 0, 0)))
  return [answer.doc.layers[0].name, answer.count('notRead')]
}

describe('the layers of a draw.io file', () => {
  it('opens three layers as three layers in the order of the file, the first at the bottom: each under its name, the hidden one hidden, the locked one locked, every shape on its layer', async () => {
    const answer = await opened(
      layered(layer('1', 'Lower'), layer('2', 'Middle', ' visible="0"'), layer('3', 'Upper', ' style="locked=1;"'), box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), box('c', 'Gamma', 0, 200, '', '2'), box('d', 'Delta', 200, 200, '', '3')),
    )
    expect(layersOf(answer)).toEqual(['l1 Lower', 'l2 Middle hidden', 'l3 Upper locked'])
    expect(standsOn(answer)).toEqual(['Alpha l1', 'Beta l1', 'Gamma l2', 'Delta l3'])
    expect(answer.nodes.map((node) => node.id)).toEqual(['n1', 'n2', 'n3', 'n4'])
    expect(answer.doc.groundLayerId).toBe('l1')
    expect(answer.doc.layers.map((one) => one.color)).toEqual([0, 1, 2].map((at) => createLayer('', at).color))
    expect(answer.leftOut).toEqual([])
  })

  it('opens a file of one layer as a diagram of one layer named as the app names its first', async () => {
    const answer = await opened(layered(layer('1'), box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('e', 'a', 'b')))
    expect(answer.doc.layers).toEqual([createLayer('Layer 1', 0, 'l1')])
    expect([answer.doc.groundLayerId, standsOn(answer), joins(answer), answer.leftOut]).toEqual(['l1', ['Alpha l1', 'Beta l1'], ['Alpha Beta'], []])
  })

  it('opens a file with no layer as a diagram of one layer', async () => {
    const answer = await opened(layered(box('a', 'Alpha', 0, 0, '', '0')))
    expect([layersOf(answer), standsOn(answer), answer.leftOut]).toEqual([['l1 Layer 1'], ['Alpha l1'], []])
  })

  it('names a layer with no name, or with a name of blanks alone, by its place from the bottom', async () => {
    const answer = await opened(layered(layer('1', 'Lower'), layer('2'), layer('3', '   '), box('a', 'Alpha', 0, 0, '', '3')))
    expect([layersOf(answer), answer.leftOut]).toEqual([['l1 Lower', 'l2 Layer 2', 'l3 Layer 3'], []])
  })

  it('keeps a layer on which nothing lies, and two layers of one name as two', async () => {
    const answer = await opened(layered(layer('1', 'Lower'), layer('2', 'Upper'), layer('3', 'Upper'), box('a', 'Alpha', 0, 0, '', '3')))
    expect([layersOf(answer), standsOn(answer), answer.leftOut]).toEqual([['l1 Lower', 'l2 Upper', 'l3 Upper'], ['Alpha l3'], []])
  })

  it('finds a layer that the file writes after the shapes that lie on it, at its place among the layers', async () => {
    const answer = await opened(layered(layer('1', 'Lower'), box('a', 'Alpha', 0, 0, '', '3'), box('b', 'Beta', 200, 0, '', '2'), layer('2', 'Middle'), layer('3', 'Upper')))
    expect([layersOf(answer), standsOn(answer)]).toEqual([['l1 Lower', 'l2 Middle', 'l3 Upper'], ['Alpha l3', 'Beta l2']])
  })

  it('puts a shape inside a shape or a group on the layer at the top of its parents', async () => {
    const group = cell('id="g" style="group" vertex="1" parent="2"', '<mxGeometry x="10" y="10" width="300" height="300" as="geometry"/>')
    const answer = await opened(layered(layer('1', 'Lower'), layer('2', 'Upper'), box('a', 'Alpha', 0, 0, '', '2'), box('b', 'Beta', 5, 5, '', 'a'), group, box('c', 'Gamma', 5, 5, '', 'g')))
    expect([standsOn(answer), answer.leftOut]).toEqual([['Alpha l2', 'Beta l2', 'Gamma l2'], [{ kind: 'merged', count: 1 }]])
  })

  it('puts a shape whose parent is not there on the first layer, and counts it', async () => {
    const answer = await opened(layered(layer('1', 'Lower'), layer('2', 'Upper'), box('a', 'Alpha', 0, 0, '', '2'), box('b', 'Beta', 200, 0, '', 'zz')))
    expect([standsOn(answer), answer.leftOut]).toEqual([['Alpha l2', 'Beta l1'], [{ kind: 'merged', count: 1 }]])
  })

  it('reads a layer inside a wrapper as any layer, under the label of the wrapper', async () => {
    const answer = await opened(layered(layer('1', 'Lower'), wrapped('object', 'label="Upper" id="2"', cell('parent="0" visible="0"')), box('a', 'Alpha', 0, 0, '', '2')))
    expect([layersOf(answer), standsOn(answer)]).toEqual([['l1 Lower', 'l2 Upper hidden'], ['Alpha l2']])
  })

  it('keeps a name of 200 characters whole, and cuts a longer one to 200 and counts it once', async () => {
    expect(DRAWIO_LIMITS.name).toBe(200)
    expect(await named('k'.repeat(200))).toEqual(['k'.repeat(200), 0])
    expect(await named('k'.repeat(201))).toEqual(['k'.repeat(200), 1])
  })

  it('cuts a name before a pair of which only one half has room', async () => {
    expect(await named('k'.repeat(199) + marks(0x1f600))).toEqual(['k'.repeat(199), 1])
  })

  it('counts a name of more than 10,000 characters twice: where its value is cut as a label, and where it is cut as a name', async () => {
    expect(await named('k'.repeat(DRAWIO_LIMITS.labelCharacters + 1))).toEqual(['k'.repeat(200), 2])
  })

  it('keeps a name as one line of words: a line break and a tab are a blank, a control character and a mark that turns the direction of a text are taken out', async () => {
    expect(await named(`Upper${marks(10)}deck${marks(9)}two`)).toEqual(['Upper deck two', 0])
    expect(await named(`Upper&#10;deck&#9;two`)).toEqual(['Upper deck two', 0])
    // A reference to a control character is taken out where the value is read, and counted there as of any label.
    expect(await named(`Upp&#${0x1b};er`)).toEqual(['Upper', 1])
    expect(await named(`${marks(0x202e)}Upp${marks(0x2066)}er${marks(0x200f, 0x061c, 0x2069)}`)).toEqual(['Upper', 0])
    expect(await named(marks(0x202e, 0x200f))).toEqual(['Layer 1', 0])
  })

  it('keeps of a name that spells a tag its words where the style of the layer says HTML, and the text as it is written where not', async () => {
    const tag = '&lt;b onclick=&quot;go()&quot;&gt;Upper&lt;/b&gt;'
    expect(await named(tag, 'html=1;')).toEqual(['Upper', 0])
    expect(await named(tag)).toEqual(['<b onclick="go()">Upper</b>', 0])
    // A reference is read once: what it spells then is text, with or without HTML.
    const spelled = '&amp;lt;b&amp;gt;Upper'
    expect(await named(spelled)).toEqual(['&lt;b&gt;Upper', 0])
    expect(await named(spelled, 'html=1;')).toEqual(['<b>Upper', 0])
  })

  it('leaves out and counts a connector that lies on a hidden layer and joins two shapes of layers that show, and keeps one with an end on a hidden layer', async () => {
    const answer = await opened(
      layered(
        layer('1', 'Lower'),
        layer('2', 'Middle', ' visible="0"'),
        layer('3', 'Upper'),
        box('a', 'Alpha', 0, 0),
        box('b', 'Beta', 200, 0),
        box('c', 'Gamma', 0, 200, '', '2'),
        box('d', 'Delta', 200, 200, '', '3'),
        line('e', 'a', 'b', '1'),
        line('f', 'a', 'd', '1'),
        line('g', 'a', 'c', '1'),
        line('h', 'a', 'b', '2'),
        line('i', 'c', 'd', '2'),
      ),
    )
    expect(joins(answer)).toEqual(['Alpha Beta', 'Alpha Delta', 'Alpha Gamma', 'Gamma Delta'])
    expect(answer.leftOut).toEqual([{ kind: 'notRead', count: 1 }])
  })

  it('leaves out and counts a shape that is hidden of its own on a layer that shows, with what stands in it', async () => {
    const hidden = cell('id="h" value="Hush" vertex="1" parent="2" visible="0"', '<mxGeometry x="0" y="0" width="120" height="60" as="geometry"/>')
    const answer = await opened(layered(layer('1', 'Lower'), layer('2', 'Upper'), box('a', 'Alpha', 0, 0, '', '2'), hidden, box('b', 'Beta', 5, 5, '', 'h')))
    expect([standsOn(answer), answer.leftOut]).toEqual([['Alpha l2'], [{ kind: 'notRead', count: 2 }]])
  })

  it('opens a file whose every shape lies on a hidden layer, with that layer hidden', async () => {
    const answer = await opened(layered(layer('1', 'Lower', ' visible="0"'), box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), line('e', 'a', 'b', '1')))
    expect([layersOf(answer), standsOn(answer), joins(answer), answer.leftOut]).toEqual([['l1 Lower hidden'], ['Alpha l1', 'Beta l1'], ['Alpha Beta'], []])
  })

  it('reads `locked=1` of a layer alone: a shape or a connector that says it is not locked and not counted', async () => {
    const answer = await opened(layered(layer('1', 'Lower'), box('a', 'Alpha', 0, 0, 'locked=1;'), box('b', 'Beta', 200, 0), arrow('e', 'a', 'b', 'locked=1;')))
    expect([layersOf(answer), joins(answer), answer.leftOut]).toEqual([['l1 Lower'], ['Alpha Beta'], []])
    expect(answer.nodes.map((node) => node.locked ?? false)).toEqual([false, false])
  })

  describe('of more layers than a diagram has', () => {
    /** As many layers as a diagram has, each with a name, and one shape on the last of them. */
    const full = [...Array.from({ length: DRAWIO_LIMITS.layers }, (_, at) => layer(`${at + 1}`, `Deck ${at + 1}`)), box('a', 'Alpha', 0, 0, '', `${DRAWIO_LIMITS.layers}`)]
    const later = `${DRAWIO_LIMITS.layers + 1}`

    it('opens 200 layers as 200 layers', async () => {
      expect(DRAWIO_LIMITS.layers).toBe(200)
      const answer = await opened(layered(...full))
      expect(layersOf(answer)).toEqual(Array.from({ length: 200 }, (_, at) => `l${at + 1} Deck ${at + 1}`))
      expect([standsOn(answer), answer.leftOut]).toEqual([['Alpha l200'], []])
    })

    it('puts what lies on a later layer that shows on the last layer, and counts that layer once as merged: its lock is not read', async () => {
      const answer = await opened(layered(...full, layer(later, 'Attic', ' style="locked=1;"'), box('b', 'Beta', 200, 0, '', later), line('e', 'a', 'b', later)))
      expect(answer.doc.layers).toHaveLength(200)
      expect(layersOf(answer)[199]).toBe('l200 Deck 200')
      expect([standsOn(answer), joins(answer), answer.leftOut]).toEqual([['Alpha l200', 'Beta l200'], ['Alpha Beta'], [{ kind: 'merged', count: 1 }]])
    })

    it('leaves out a later layer that is hidden with all that lies on it, and counts each', async () => {
      const answer = await opened(layered(...full, layer(later, 'Attic', ' visible="0"'), box('b', 'Beta', 200, 0, '', later), line('e', 'a', 'b', later)))
      expect(answer.doc.layers).toHaveLength(200)
      expect([standsOn(answer), joins(answer), answer.leftOut]).toEqual([['Alpha l200'], [], [{ kind: 'notRead', count: 3 }]])
    })
  })

  holdsOfEveryFixture()
})
