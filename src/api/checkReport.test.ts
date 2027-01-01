import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { AskedError, readCheckAsked } from './asked'
import { FIT_MARGIN as EXPORT_MARGIN } from '../export/capture'
import { FIT_MARGIN } from '../geometry/fitMargin'
import { MONO_ADVANCE } from '../look/mono'
import { FACE_INSET } from '../scene/nodes/labelLayout'
import { checkDocument, checkReport, checkWork, columnsWidth, describeCheck, describeFindings, ROUTE_WORK } from './check'
import { checkSteps } from './checkBound'
import { PICTURE_SIZE, pictureNames, PLATES_GIVE_WAY, smallNames, smallWords, standingNames } from './pictureNames'
import type { FindingKind } from './check'
import { applyOps, createFromOps } from './ops'

/**
 * The check as an outside agent met it (the owner's sixty-ninth message, items 3 and 2): it says what it
 * checked, takes "diagram", finds a connector that loops over itself, and reports a label only where the app
 * cannot fit it. The drawings are the readers' and the critics', written out here.
 */

/** T1: two diagrams inside; in "Inside Back" two connectors from an east side to a west side, the second through a bend point. */
const LOOPS = [
  { op: 'addShape', kind: 'roundedBox', label: 'Front', position: { x: 0, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Back', position: { x: 400, z: 0 } },
  { op: 'connect', from: 'Front', to: 'Back' },
  { op: 'createSubDiagram', shape: 'Front', name: 'Inside Front' },
  { op: 'createSubDiagram', shape: 'Back', name: 'Inside Back' },
  { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'F one', position: { x: 0, z: 0 } },
  { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'F two', position: { x: 300, z: 0 } },
  { op: 'connect', diagram: 'g1', from: 'F one', to: 'F two' },
  { op: 'addShape', diagram: 'g2', kind: 'roundedBox', label: 'B one', position: { x: 0, z: 0 } },
  { op: 'addShape', diagram: 'g2', kind: 'roundedBox', label: 'B two', position: { x: 400, z: 0 } },
  { op: 'addShape', diagram: 'g2', kind: 'roundedBox', label: 'B three', position: { x: 0, z: 300 } },
  { op: 'addShape', diagram: 'g2', kind: 'roundedBox', label: 'B four', position: { x: 400, z: 300 } },
  { op: 'connect', diagram: 'g2', from: 'B one', to: 'B two', fromSide: 'e', toSide: 'w', label: 'sends' },
  { op: 'connect', diagram: 'g2', from: 'B three', to: 'B four', fromSide: 'e', toSide: 'w', waypoints: [{ x: 200, z: 380 }], label: 'asks' },
]
/** The end shapes moved west of their sources, as an agent moves them: the connectors keep their sides and bend points. */
const MOVED = [
  { op: 'updateShape', diagram: 'g2', shape: 'B two', position: { x: -300, z: 40 } },
  { op: 'updateShape', diagram: 'g2', shape: 'B four', position: { x: -300, z: 260 } },
]

const drawn = (): ArchDocument => createFromOps('Loops', LOOPS).doc
const moved = (): ArchDocument => applyOps(drawn(), MOVED).doc
const kinds = (doc: ArchDocument): FindingKind[] => checkDocument(doc).map((finding) => finding.kind)
/** The operation a finding's sentence ends in, as an agent would send it. */
const cure = (message: string): unknown => JSON.parse(message.slice(message.indexOf('{ "op"')))

describe('the check says what it checked', () => {
  it('ends with every diagram it looked at, the main one first, each with what was found in it', () => {
    const text = describeCheck(checkReport(drawn()))
    expect(text).toBe(
      [
        'Nothing to fix: no shapes overlap, no connector runs through a shape, along another or round on itself, no shown layer is left empty, every label has room on its shape at the size the document draws it. Judged flat, and in 3D from the usual view only.',
        'Checked 3 diagrams:',
        '- main: 2 shapes, 1 connector: nothing to fix',
        '- g1 "Inside Front" (inside "Front"): 2 shapes, 1 connector: nothing to fix',
        '- g2 "Inside Back" (inside "Back"): 4 shapes, 2 connectors: nothing to fix',
        '',
      ].join('\n'),
    )
  })

  it('counts the findings a diagram: the rows add up to the findings', () => {
    const report = checkReport(moved())
    expect(report.checked.map((row) => [row.diagram, row.findings])).toEqual([[null, 0], ['g1', 0], ['g2', 2]])
    expect(report.checked.reduce((sum, row) => sum + (row.findings ?? 0), 0)).toBe(report.findings.length)
    expect(report.notChecked).toEqual([])
    expect(describeCheck(report)).toContain('Checked 3 diagrams:\n- main: 2 shapes, 1 connector: nothing to fix\n- g1 "Inside Front" (inside "Front"): 2 shapes, 1 connector: nothing to fix\n- g2 "Inside Back" (inside "Back"): 4 shapes, 2 connectors: 2 to look at\n')
  })

  it('a document with no diagram inside names the main one', () => {
    const { doc } = createFromOps('Plain', [{ op: 'addShape', kind: 'roundedBox', label: 'Only' }])
    expect(describeCheck(checkReport(doc))).toMatch(/^Nothing to fix.*\nChecked 1 diagram:\n- main: 1 shape, 0 connectors: nothing to fix\n$/)
  })
})

describe('"diagram": one diagram alone', () => {
  it('by its id: the findings of that diagram, and the ones that were not checked', () => {
    const report = checkReport(moved(), { diagram: 'g2' })
    expect(report.findings).toHaveLength(2)
    const text = describeCheck(report)
    expect(text).toContain('Checked 1 diagram of 3:\n- g2 "Inside Back" (inside "Back"): 4 shapes, 2 connectors: 2 to look at\nNot checked: main, g1 "Inside Front". Leave "diagram" out to check them all.\n')
  })

  it('by its name, whatever the case; "main" is always the main diagram', () => {
    expect(checkReport(moved(), { diagram: 'inside back' }).checked.map((row) => row.diagram)).toEqual(['g2'])
    const main = checkReport(moved(), { diagram: 'main' })
    expect(main.checked.map((row) => row.diagram)).toEqual([null])
    expect(main.findings).toEqual([])
    expect(describeCheck(main)).toContain('Not checked: g1 "Inside Front", g2 "Inside Back".')
  })

  it('a diagram inside that is itself named "main" is asked by its id', () => {
    const { doc } = createFromOps('Named main', [
      { op: 'addShape', kind: 'roundedBox', label: 'Holder' },
      { op: 'createSubDiagram', shape: 'Holder', name: 'main' },
      { op: 'addShape', diagram: 'g1', kind: 'zone', label: 'Empty', size: { width: 300, depth: 200 } },
    ])
    expect(checkReport(doc, { diagram: 'main' }).findings).toEqual([])
    expect(checkReport(doc, { diagram: 'g1' }).findings.map((finding) => finding.kind)).toEqual(['empty-zone'])
  })

  it('a word that names none is refused with the field and every diagram by id and name', () => {
    expect(() => checkReport(moved(), { diagram: 'g9' })).toThrow(AskedError)
    expect(() => checkReport(moved(), { diagram: 'g9' })).toThrow('The check\'s "diagram" "g9" is no diagram of this drawing. It takes "main", or a diagram inside a shape by its id or its name. The diagrams inside shapes: g1 "Inside Front", g2 "Inside Back". Leave "diagram" out to check them all.')
  })

  it('a query that gives "diagram" twice is refused: the first is not dropped in silence', () => {
    expect(() => readCheckAsked(new URLSearchParams('diagram=g2&diagram=g1'))).toThrow('The check takes "diagram", "cures" once: "diagram" is given more than once.')
    expect(readCheckAsked(new URLSearchParams('diagram=g2'))).toEqual({ diagram: 'g2' })
    expect(() => readCheckAsked(new URLSearchParams('diagrm=g2'))).toThrow(AskedError)
  })

  it('the one reader refuses a word it does not know, and a "diagram" that says nothing', () => {
    expect(readCheckAsked({})).toEqual({})
    expect(readCheckAsked({ diagram: ' g2 ' })).toEqual({ diagram: 'g2' })
    expect(() => readCheckAsked({ diagrm: 'g2' })).toThrow('The check takes "diagram", "cures" and nothing else: "diagrm" is not known.')
    expect(() => readCheckAsked({ diagram: '' })).toThrow(AskedError)
    expect(() => readCheckAsked({ diagram: 3 })).toThrow(AskedError)
  })
})

describe('a connector that loops over itself', () => {
  it('before the shapes are moved there is nothing to fix', () => {
    expect(kinds(drawn())).toEqual([])
  })

  it('goes round its own end: each is named in its diagram with the operation that straightens it', () => {
    const findings = checkDocument(moved())
    expect(findings.map((finding) => [finding.kind, finding.diagram, finding.connectors])).toEqual([
      ['loop', 'g2', ['e3']],
      ['loop', 'g2', ['e4']],
    ])
    const text = describeFindings(findings)
    expect(text).toMatch(/^2 things to look at: 2 connectors loop over themselves\.\n- \[g2\] Connector e3 "sends" \("B one" \(n5\) to "B two" \(n6\)\) goes round its own end: /)
    expect(findings[0].message.endsWith('Let the app choose its sides: { "op": "updateConnector", "diagram": "g2", "connector": "e3", "fromSide": "auto", "toSide": "auto" }')).toBe(true)
    // The second runs out to a bend point that now lies behind it: with the sides freed alone it would double back there, so its bend point goes too.
    expect(findings[1].message.endsWith('Take its bend points out and let the app choose its sides: { "op": "updateConnector", "diagram": "g2", "connector": "e4", "fromSide": "auto", "toSide": "auto", "waypoints": [] }')).toBe(true)
  })

  it('the operation each finding names, sent as written, clears it', () => {
    const doc = moved()
    const cured = applyOps(doc, checkDocument(doc).map((finding) => cure(finding.message))).doc
    expect(kinds(cured)).toEqual([])
  })

  it('one wide turn back made by two bend points (a U) is no finding', () => {
    const { doc } = createFromOps('U', [
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 0, z: 300 } },
      { op: 'connect', from: 'A', to: 'B', fromSide: 'e', toSide: 'e', waypoints: [{ x: 300, z: 0 }, { x: 300, z: 300 }] },
    ])
    expect(kinds(doc)).toEqual([])
  })

  it('a way round that a person laid out corner by corner is no finding: the reference\'s and the review bottleneck\'s arcs stay', () => {
    for (const [sample, connector] of [['agent-platform-2027', 'e_console_to_session'], ['review-bottleneck', 'e_join_to_reviewers']] as const) {
      const doc = loadSample(sample) as ArchDocument
      expect(doc.edges[connector].waypoints?.length, connector).toBe(4)
      expect(checkDocument(doc).filter((finding) => finding.kind === 'loop'), connector).toEqual([])
    }
  })

  it('bend points that make it cut itself: "crosses itself", with the operation that takes them out', () => {
    const { doc } = createFromOps('Knot', [
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 600, z: 0 } },
      { op: 'connect', from: 'A', to: 'B', waypoints: [{ x: 400, z: 0 }, { x: 400, z: 200 }, { x: 200, z: 200 }, { x: 200, z: -200 }, { x: 500, z: -200 }, { x: 500, z: 0 }] },
    ])
    const loops = checkDocument(doc).filter((finding) => finding.kind === 'loop')
    expect(loops).toHaveLength(1)
    expect(loops[0].message).toMatch(/^Connector e1 \("A" \(n1\) to "B" \(n2\)\) (crosses itself|doubles back on itself)\. Take its bend points out: \{ "op": "updateConnector", "connector": "e1", "waypoints": \[\] \}$/)
    expect(kinds(applyOps(doc, [cure(loops[0].message)]).doc).filter((kind) => kind === 'loop')).toEqual([])
  })

  it('bend points with both sides free: an end shape moved to their far side leaves a ring round the start shape, and it is named', () => {
    const made = createFromOps('Ring', [
      { op: 'addShape', kind: 'roundedBox', label: 'P', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Q', position: { x: 600, z: 0 } },
      { op: 'connect', from: 'P', to: 'Q', label: 'pq', waypoints: [{ x: 300, z: 0 }] },
    ]).doc
    expect(kinds(made)).toEqual([])
    const doc = applyOps(made, [{ op: 'updateShape', shape: 'Q', position: { x: -500, z: 0 } }]).doc
    const loops = checkDocument(doc)
    expect(loops.map((finding) => finding.message)).toEqual([
      'Connector e1 "pq" ("P" (n1) to "Q" (n2)) goes round its own end: its bend points lead it past "P" (n1) on both sides, and the line is 1088 units longer than the app\'s own way between the two shapes. Take its bend points out: { "op": "updateConnector", "connector": "e1", "waypoints": [] }',
    ])
    expect(kinds(applyOps(doc, [cure(loops[0].message)]).doc)).toEqual([])
  })

  it('a held side whose line turns back twice to go round a shape in its way is no finding: the shape makes the turn', () => {
    const doc = createDocument('Round a wall')
    const layerId = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId })
    doc.nodes.b = createNode({ id: 'b', x: 480, z: -480, layerId })
    // As wide as the gap between the two shapes: no line from the east side of one to the west side of the other passes it without a turn back.
    doc.nodes.wall = createNode({ id: 'wall', x: 250, z: -240, kind: 'box', size: { width: 330, depth: 100 }, layerId })
    doc.edges.held = createEdge({ id: 'held', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w' })
    expect(kinds(doc)).toEqual([])
    // Between the two shapes alone the same line turns back nowhere: the held sides ask for no turn.
    const { wall: _wall, ...alone } = doc.nodes
    expect(kinds({ ...doc, nodes: alone })).toEqual([])
  })

  it('a detour that bend points lead round no shape of its own is no finding, though it turns back twice', () => {
    const { doc } = createFromOps('Detour', [
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 900, z: 300 } },
      { op: 'connect', from: 'A', to: 'B', waypoints: [{ x: 600, z: 0 }, { x: 600, z: 150 }, { x: 300, z: 150 }, { x: 300, z: 300 }] },
    ])
    expect(kinds(doc)).toEqual([])
  })

  it('bend points that close a ring on the connector\'s own line: "crosses itself", though no leg cuts through another', () => {
    const { doc } = createFromOps('Ring on the line', [
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 700, z: 0 } },
      { op: 'connect', from: 'A', to: 'B', label: 'there and back', waypoints: [{ x: 450, z: 0 }, { x: 250, z: 0 }] },
    ])
    const loops = checkDocument(doc)
    expect(loops.map((finding) => finding.message)).toEqual(['Connector e1 "there and back" ("A" (n1) to "B" (n2)) crosses itself. Take its bend points out: { "op": "updateConnector", "connector": "e1", "waypoints": [] }'])
    expect(kinds(applyOps(doc, [cure(loops[0].message)]).doc)).toEqual([])
  })

  it('two connectors that cross each other are no finding', () => {
    const { doc } = createFromOps('Cross', [
      { op: 'addShape', kind: 'roundedBox', label: 'West', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'East', position: { x: 600, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'North', position: { x: 300, z: -300 } },
      { op: 'addShape', kind: 'roundedBox', label: 'South', position: { x: 300, z: 300 } },
      { op: 'connect', from: 'West', to: 'East' },
      { op: 'connect', from: 'North', to: 'South' },
    ])
    expect(kinds(doc).filter((kind) => kind === 'loop')).toEqual([])
  })

  it('no shipped sample gains a finding by the loop\'s three sentences or by the label\'s rule', () => {
    const counts = Object.fromEntries(
      SAMPLES.map((sample) => {
        const count: Partial<Record<FindingKind, number>> = {}
        for (const kind of kinds(loadSample(sample.id) as ArchDocument)) count[kind] = (count[kind] ?? 0) + 1
        return [sample.id, count]
      }).filter(([, count]) => Object.keys(count).length > 0),
    )
    // Main's counts, but for art-test, whose one "tight" label the app fits ("Small and turned"),
    // and for the shape pack, where every zone holds nothing: Strands Box is its eighth.
    expect(counts).toEqual({
      'agent-platform-2027': { shared: 50 },
      'factory-pack': { 'empty-zone': 8 },
      kitchen: { stacked: 4, overlap: 1, label: 2, through: 3, shared: 1 },
    })
  })
})

describe('layout does not count a loop', () => {
  it('without "force" a drawing whose only findings are loops is left as it is, and one clause names check_diagram', () => {
    const before = moved()
    const applied = applyOps(before, [{ op: 'layout', diagram: 'g2' }])
    expect(applied.doc.diagrams?.g2.nodes).toEqual(before.diagrams?.g2.nodes)
    expect(applied.warnings.filter((warning) => warning.includes('loop'))).toEqual(['ops[0] (layout): arranging does not straighten the 2 connectors that loop over themselves: the check says what to do, for each.'])
  })

  it('aimed at the main diagram while the loops stand in a diagram inside: nothing moves, and the clause says where they are', () => {
    const before = moved()
    const applied = applyOps(before, [{ op: 'layout' }])
    expect(applied.doc.nodes).toEqual(before.nodes)
    expect(applied.warnings.filter((warning) => warning.includes('loop'))).toEqual(['ops[0] (layout): arranging does not straighten the 2 connectors that loop over themselves (in g2): the check says what to do, for each.'])
  })

  it('two connectors that operations bend into loops in a diagram inside, between two layouts of the main diagram, are in what the second layout says', () => {
    const applied = applyOps(drawn(), [{ op: 'layout' }, ...MOVED, { op: 'layout' }])
    expect(applied.warnings.filter((warning) => warning.includes('loop'))).toEqual([`ops[${MOVED.length + 1}] (layout): arranging does not straighten the 2 connectors that loop over themselves (in g2): the check says what to do, for each.`])
  })

  it('says nothing of loops where there is none', () => {
    expect(applyOps(drawn(), [{ op: 'layout', diagram: 'g2' }]).warnings.filter((warning) => warning.includes('loop'))).toEqual([])
  })
})

describe('a label is reported only where the app cannot fit it', () => {
  const box = (label: string, size = { width: 260, depth: 90 }): ArchDocument => createFromOps('Label', [{ op: 'addShape', kind: 'box', label, size }]).doc

  it('a two-line label whose second line has 39 characters is fitted by the app: no finding', () => {
    expect(kinds(box('Controller\npayer-account-switch-controller-01234'))).toEqual([])
  })

  it('labels main\'s rough rule reported and the app draws inside are no finding', () => {
    // The readers' drawing 2b: main reported each of these as "too long for the shape".
    for (const label of ['Solid box 33\npayer-account-switch-controller-xy', 'Rounded 45\npayer-account-switch-controller-for-all-yes']) expect(kinds(box(label)), label).toEqual([])
  })

  it('nine one-letter lines on a box of 260 x 90: line breaks are kept, and the sentence says how much', () => {
    const findings = checkDocument(box('Nine\na\nb\nc\nd\ne\nf\ng\nh'))
    expect(findings.map((finding) => finding.kind)).toEqual(['tight-label'])
    expect(findings[0].message).toBe(
      'The label of "Nine a b c d e f g h" (n1) does not fit its shape: at the smallest letters the app draws (60 per cent of style.fontSize 15) it is 9 lines, 19 px taller than the shape\'s room. Shorten it, lower style.fontSize or widen the shape.',
    )
  })

  it('a line in the monospace font is judged by that font\'s advance: what the app fits so is no finding', () => {
    // Thirty box characters on a box of 260 x 90: at the smallest letters 270 px by a whole em each, 163 px in the font.
    const doc = box('─'.repeat(30))
    expect(kinds(doc)).toEqual(['tight-label'])
    const inMono = Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, { ...node, style: { ...node.style, font: 'mono' as const } }]))
    expect(kinds({ ...doc, nodes: inMono })).toEqual([])
  })

  it('a word that is wider than the shape at the smallest letters is reported', () => {
    const findings = checkDocument(box('Supercalifragilisticexpialidocious-and-then-some-more', { width: 120, depth: 200 }))
    expect(findings.map((finding) => finding.kind)).toEqual(['tight-label'])
    expect(findings[0].message).toBe(
      'The label of "Supercalifragilisticexpialidocious-and-t…" (n1) does not fit its shape: at the smallest letters the app draws (60 per cent of style.fontSize 15) a word is wider than the shape. Shorten it, lower style.fontSize or widen the shape.',
    )
    const two = checkDocument(box('Supercalifragilisticexpialidocious Internationalization', { width: 70, depth: 200 }))
    expect(two[0].message).toContain('2 words are wider than the shape')
  })

  it('monospace words of one long word that runs past its free text or note still name the width that holds them', () => {
    for (const kind of ['text', 'note'] as const) {
      const node = createNode({ layerId: 'l', kind, label: 'Internationalization', size: { width: 60 }, style: { font: 'mono' } })
      expect(columnsWidth(node), kind).toBe(Math.ceil(20 * MONO_ADVANCE * node.style.fontSize) + FACE_INSET * 2)
      expect(columnsWidth({ ...node, size: { ...node.size, width: 400 } }), kind).toBeNull()
    }
  })
})

/**
 * The critic's wide drawing: in "Inside Platform" a zone
 * 2,500 wide and 42 boxes and rounded boxes of 260 x 90, each with a two-line name whose second line has 34 to 39 characters.
 */
const WIDE = [
  { op: 'addShape', kind: 'roundedBox', label: 'Platform', position: { x: 0, z: 0 } },
  { op: 'createSubDiagram', shape: 'Platform', name: 'Inside Platform' },
  { op: 'addShape', diagram: 'g1', kind: 'zone', label: 'Accounts', position: { x: 1020, z: 420 }, size: { width: 2500, depth: 1100 } },
  ...Array.from({ length: 42 }, (_, i) => ({
    op: 'addShape',
    diagram: 'g1',
    kind: i % 2 === 0 ? 'roundedBox' : 'box',
    label: `Service ${i + 1}\npayer account switch controller ${['prod eu', 'pro', 'pr'][i % 3]}`,
    size: { width: 260, depth: 90 },
    position: { x: (i % 7) * 340, z: Math.floor(i / 7) * 170 },
  })),
]

describe('what a picture does to names is said, and is no finding', () => {
  const wide = (): ArchDocument => createFromOps('Wide', WIDE).doc

  it('the margin of a fitted picture is the export\'s own, and the size reckoned with is the size a picture is taken at', () => {
    expect(EXPORT_MARGIN).toBe(FIT_MARGIN)
    expect(PICTURE_SIZE).toEqual({ width: 1600, height: 1000 })
    // With the margin the wide drawing's 42 names are all counted at that size; at the frame's bare width only 14 would be.
    expect(smallNames(wide(), 'g1', PICTURE_SIZE)).toHaveLength(42)
    expect(smallNames(wide(), 'g1', { width: PICTURE_SIZE.width / (1 - FIT_MARGIN), height: PICTURE_SIZE.height / (1 - FIT_MARGIN) })).toHaveLength(14)
  })

  it('the check finds nothing in the wide drawing, and the diagram\'s line says how many names a picture of the whole of it draws small', () => {
    const report = checkReport(wide())
    expect(report.findings).toEqual([])
    expect(report.checked.map((row) => row.smallNames)).toEqual([undefined, 42])
    expect(describeCheck(report)).toContain(
      '- g1 "Inside Platform" (inside "Platform"): 43 shapes, 0 connectors: nothing to fix. In a picture of 1600 x 1000 px at least 42 names are under 11 px: they are drawn again beside their shapes, wider than them. A picture of 1900 x 1200 px makes them 11 px.\n',
    )
  })

  it('a picture twice as large has the names on the faces, and one of the diagram outside has none', () => {
    expect(smallNames(wide(), 'g1', { width: 1280, height: 800 })).toHaveLength(42)
    expect(smallNames(wide(), 'g1', { width: 3200, height: 2000 })).toEqual([])
    expect(smallNames(wide(), null, { width: 1600, height: 1000 })).toEqual([])
  })

  it('says how many of them find no room to be drawn again: with the boxes close side by side a name has its place under every second one', () => {
    const shelves = createFromOps('Bakery', Array.from({ length: 300 }, (_, i) => ({ op: 'addShape', kind: 'roundedBox', label: `Shelf of rye bread ${i}`, position: { x: (i % 20) * 220, z: Math.floor(i / 20) * 160 } }))).doc
    const [row] = checkReport(shelves).checked
    expect(row).toMatchObject({ smallNames: 300 })
    expect(row.smallNamesLeft).toBeGreaterThan(100)
    expect(row.smallNamesLeft).toBeLessThan(160)
    expect(describeCheck(checkReport(shelves))).toContain(`In a picture of 1600 x 1000 px at least 300 names are under 11 px: they are drawn again beside their shapes, wider than them, but at least ${row.smallNamesLeft} find no room there and stay that small. Take the picture in parts ("shapes", some at a time).\n`)
  })

  it('names no size where it was not looked at whether each of them finds room', () => {
    const unread = checkReport(wide(), {}, undefined, { reading: checkSteps(1) }).checked.find((row) => row.smallNames !== undefined)
    expect(unread).toMatchObject({ smallNames: 42, smallNamesStep: 'Take the picture in parts ("shapes", some at a time).' })
    expect(unread).not.toHaveProperty('smallNamesLeft')
  })

  it('names the least of the larger pictures that has none of them, and parts where there is none: the option of a layer only where several have shapes', () => {
    const bakery = (apart: number, more: object[] = []): ArchDocument =>
      createFromOps('Bakery', [...['Rye bread with caraway and honey', 'Oat'].map((label, at) => ({ op: 'addShape', kind: 'roundedBox', label, position: { x: at * apart, z: 0 }, size: { width: 160, depth: 60 } })), ...more] as never).doc
    const line = (doc: ArchDocument): string => describeCheck(checkReport(doc)).trimEnd().split('\n').at(-1)!
    const near = bakery(3000)
    const [, size] = /In a picture of 1600 x 1000 px at least 1 name is under 11 px: .*\. A picture of (\d+) x \d+ px makes it 11 px\.$/.exec(line(near))!
    const drawnIn = (width: number): number => smallNames(near, null, { width, height: width / 1.6 }).length
    expect([drawnIn(Number(size)), drawnIn(Number(size) - 100)]).toEqual([0, 1])
    const far = (...more: object[]): string => line(bakery(30_000, more))
    expect(far()).toMatch(/ Take the picture in parts \("shapes", some at a time\)\.$/)
    expect(far({ op: 'addLayer', name: 'Empty' })).toMatch(/ Take the picture in parts \("shapes", some at a time\)\.$/)
    expect(far({ op: 'addLayer', name: 'Upstairs' }, { op: 'addShape', layer: 'Upstairs', kind: 'roundedBox', label: 'Oven', position: { x: 900, z: 900 } })).toMatch(/ Take the picture in parts \("shapes" or "layer"\)\.$/)
  })

  it('says it of one name, and of names that all stay small', () => {
    expect(smallWords(1)).toBe('at least 1 name is under 11 px: it is drawn again beside its shape, wider than it.')
    expect(smallWords(1, 1)).toBe('at least 1 name is under 11 px: it finds no room beside its shape and stays that small.')
    expect(smallWords(3, 3)).toBe('at least 3 names are under 11 px: they find no room beside their shapes and stay that small.')
    expect(smallWords(3, 1)).toBe('at least 3 names are under 11 px: they are drawn again beside their shapes, wider than them, but at least 1 finds no room there and stays that small.')
  })

  it('the scale is of what a picture frames: a connector\'s way round, far from its shapes, makes the picture smaller and the names small', () => {
    const shapes = ['Order intake and its checks', 'Payment with its retries'].map((label, place) => ({ op: 'addShape', kind: 'roundedBox', label, position: { x: place * 600, z: 0 } }))
    const joined = { op: 'connect', from: shapes[0].label, to: shapes[1].label }
    const near = createFromOps('Near', [...shapes, joined]).doc
    const far = createFromOps('Far', [...shapes, { ...joined, waypoints: [{ x: 0, z: 4000 }, { x: 600, z: 4000 }] }]).doc
    expect(smallNames(near, null, PICTURE_SIZE)).toEqual([])
    expect(smallNames(far, null, PICTURE_SIZE).map((node) => node.label)).toEqual(shapes.map((shape) => shape.label))
  })

  it('a 3D picture with the names turned to the camera says that they stand on plates, and which have more than one line', () => {
    expect(standingNames(wide(), 'g1')).toHaveLength(42)
    expect(pictureNames(wide(), { diagram: 'g1', facing: true, framed: (node) => node.id === 'n3' })).toBe(
      'Names written on their shapes stand on plates above them in this picture; 1 has more than one line and may lie over what stands behind: "Service 1 payer account switch controller prod eu"; a name under a picture shape lies on its layer. For names on the faces: "labels": "flat" or "view": "2d".',
    )
    expect(pictureNames(wide(), { diagram: null, facing: true })).toBe('Names written on their shapes stand on plates above them in this picture; a name under a picture shape lies on its layer. For names on the faces: "labels": "flat" or "view": "2d".')
    expect(pictureNames(wide(), { diagram: 'g1', facing: false })).toBeNull()
  })

  it('a 3D picture of a diagram that shows a text or a sticky note says what a plate does there: the name is plain words on or beside its shape', () => {
    const facing = { diagram: null, facing: true }
    const desk = (words: string): ArchDocument =>
      createFromOps('Desk', [
        { op: 'addShape', kind: 'box', label: 'Clerk' },
        { op: 'addShape', kind: 'text', label: words },
      ]).doc
    expect(PLATES_GIVE_WAY).toBe('A name whose plate would cover a text or a sticky note is plain words on or beside its shape instead, a name of three or more lines by its first line.')
    expect(pictureNames(desk('Ledger of the week'), facing)).toBe(`Names written on their shapes stand on plates above them in this picture; a name under a picture shape lies on its layer. ${PLATES_GIVE_WAY} For names on the faces: "labels": "flat" or "view": "2d".`)
    // A text with no words covers nothing, and a text on a layer that the picture leaves out is not in it.
    const bare = pictureNames(desk(' '), facing)
    expect(bare).not.toContain(PLATES_GIVE_WAY)
    const hidden = desk('Ledger of the week')
    const text = Object.values(hidden.nodes).find((node) => node.kind === 'text')!
    const away = { ...hidden, layers: [...hidden.layers.map((layer) => ({ ...layer })), { ...hidden.layers[0], id: 'away', name: 'Away', visible: false }], nodes: { ...hidden.nodes, [text.id]: { ...text, layerId: 'away' } } }
    expect(pictureNames(away, facing)).toBe(bare)
  })

  it('a 3D picture of picture shapes alone says nothing of plates: a name under a picture shape lies on its layer', () => {
    const { doc } = createFromOps('Tiles', [
      { op: 'addShape', concept: 'agent', label: 'Planner' },
      { op: 'addShape', concept: 'agent', label: 'Coder' },
    ])
    expect(pictureNames(doc, { diagram: null, facing: true })).toBeNull()
  })
})

describe('what a check holds against what, reckoned before it runs', () => {
  it('five shapes, two zones and three connectors: every shape against every other, each zone against the shapes twice and against the zones, every connector against every shape and every other connector, and a route for every connector; no place is read', () => {
    const doc = createDocument('Reckoned')
    const stand = (id: string, kind?: 'zone'): void => {
      doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: 0, z: 0, label: id, ...(kind && { kind }) })
      for (const key of ['position', 'size'] as const) {
        Object.defineProperty(doc.nodes[id], key, {
          get: () => {
            throw new Error(`the ${key} of ${id} was read`)
          },
        })
      }
    }
    for (const id of ['a', 'b', 'c', 'd', 'e']) stand(id)
    for (const id of ['y', 'z']) stand(id, 'zone')
    for (const [id, source, target] of [['ab', 'a', 'b'], ['bc', 'b', 'c'], ['cd', 'c', 'd']]) doc.edges[id] = createEdge({ id, source, target })
    expect(checkWork(doc)).toBe(10 + 2 * (2 * 5 + 2) + 3 * (5 + ROUTE_WORK) + 3)
    expect(checkWork({ nodes: {}, edges: {} })).toBe(0)
  })
})
