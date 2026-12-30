import { describe, expect, it } from 'vitest'
import { DocumentError, parseDocument, serializeDocument } from '../model/validate'
import { loadSample } from '../samples'
import { roomFor } from '../testing/time'
import { at, clone, expectSound, full, FULL, handwritten, negativeZeros, paths, random } from './testing/documents'
import type { Random, Raw } from './testing/documents'

/** `parseDocument` against files that are hostile, wrong in every possible place, or plain random. */

/* ------------------------------------------------------------- hostile input */

describe('parseDocument is not fooled by hostile files', () => {
  const POLLUTION = '{"polluted": "yes", "isAdmin": true, "toString": "pwned"}'

  function expectUnpolluted(): void {
    const fresh: Raw = {}
    expect(fresh.polluted).toBeUndefined()
    expect(fresh.isAdmin).toBeUndefined()
    expect(typeof fresh.toString).toBe('function')
    expect(Object.keys(Object.prototype)).toEqual([])
  }

  it('ignores prototype-polluting keys at every level of a file', () => {
    // Built as text: only JSON.parse creates an own property that is really called "__proto__".
    const text = serializeDocument(FULL, { compact: true })
      .replace('{"format"', `{"__proto__": ${POLLUTION}, "constructor": {"prototype": ${POLLUTION}}, "format"`)
      .replace('"nodes":{', `"nodes":{"__proto__": ${POLLUTION}, "constructor": ${POLLUTION}, "prototype": ${POLLUTION}, `)
      .replace('"edges":{', `"edges":{"__proto__": {"id": "e_evil", "source": {"nodeId": "n_a"}, "target": {"nodeId": "n_b"}}, `)
      .replace('"style":{', `"style":{"__proto__": ${POLLUTION}, `)
      .replace('"settings":{', `"settings":{"__proto__": ${POLLUTION}, "constructor": {"prototype": ${POLLUTION}}, `)
      .replace('"position":{', `"position":{"__proto__": {"x": 999}, `)
    expect(text).toContain('"nodes":{"__proto__"')

    const { doc, warnings } = expectSound(text)
    expectUnpolluted()
    expect(doc).toEqual(FULL)
    expect(Object.keys(doc.nodes)).toEqual(['n_a', 'n_b', 'n_art'])
    expect(Object.keys(doc.edges)).toEqual(['e_ab'])
    expect(JSON.stringify(doc)).not.toMatch(/polluted|pwned|isAdmin|e_evil/)
    expect(warnings).toContain('Ignored the unsafe key "__proto__" in "nodes".')
    expect(warnings).toContain('Ignored the unsafe key "constructor" in "nodes".')
    expect(warnings).toContain('Ignored the unsafe key "prototype" in "nodes".')
    expect(warnings).toContain('Ignored the unsafe key "__proto__" in "edges".')
    expect(warnings).toContain('Ignored the unknown property "__proto__" on the diagram.')
  })

  it('never uses an id that every object already has as a key', () => {
    const hostile = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', '__defineGetter__']
    const nodes = hostile.map((id, i) => ({ id, layerId: 'l_1', kind: 'box', label: id, position: { x: i * 100, z: 0 } }))
    const edges = [
      { id: 'toString', source: { nodeId: '__proto__', side: 'auto' }, target: { nodeId: 'constructor', side: 'auto' }, routing: 'straight', label: '' },
      { id: '__proto__', source: { nodeId: 'toString', side: 'auto' }, target: { nodeId: 'valueOf', side: 'auto' }, routing: 'straight', label: '' },
    ]
    const { doc } = expectSound(handwritten({ nodes, edges, layers: [{ id: '__proto__', name: 'L', visible: true, locked: false, color: '#fff' }], groundLayerId: '__proto__' }))
    expectUnpolluted()
    // Every shape survives under a made-up id, and the connectors still join the shapes they were written for.
    expect(Object.values(doc.nodes).map((n) => n.label)).toEqual(hostile)
    expect(Object.keys(doc.nodes)).toEqual(['n_1', 'n_2', 'n_3', 'n_4', 'n_5', 'n_6', 'n_7'])
    expect(Object.values(doc.edges).map((e) => [doc.nodes[e.source.nodeId].label, doc.nodes[e.target.nodeId].label])).toEqual([
      ['__proto__', 'constructor'],
      ['toString', 'valueOf'],
    ])
    expect(doc.layers[0].id).toBe('l_1')
    expect(Object.getPrototypeOf(doc.nodes)).toBe(Object.prototype)
    expect(Object.getPrototypeOf(doc.edges)).toBe(Object.prototype)
  })

  it('reads only own properties, so nothing can be supplied through a prototype', () => {
    const inherited = Object.create({ kind: 'cylinder', label: 'inherited', layerId: 'l_1', position: { x: 5, z: 5 } })
    const input = handwritten()
    at(input, 'nodes').sneaky = inherited
    const { doc } = expectSound(input)
    expect(doc.nodes.sneaky.kind).toBe('roundedBox')
    expect(doc.nodes.sneaky.label).toBe('')
    expect(doc.nodes.sneaky.position).toEqual({ x: 0, z: 0 })
  })

  it('keeps warnings short and on one line whatever the file contains', () => {
    const nasty = `${'<script>alert(1)</script>'.repeat(4000)}\n\r\u0000`
    const input = handwritten()
    Object.assign(at(input, 'nodes', 'a'), { kind: nasty, [nasty]: 1 })
    at(input, 'nodes')[nasty] = { kind: nasty, layerId: nasty }
    input.groundLayerId = nasty
    const { warnings } = expectSound(input)
    expect(warnings.length).toBeGreaterThan(4)
    for (const warning of warnings) {
      expect(warning.length).toBeLessThan(200)
      // oxlint-disable-next-line no-control-regex -- checking that no control character leaks into a message
      expect(warning).not.toMatch(/[\u0000-\u001f]/)
    }
  })

  it('a sentence that quotes an id of a file holds none of its unseen marks: each is a space', () => {
    // Controls past ASCII, the marks that turn the direction of text, a zero-width space, the two separators and a byte-order mark, by their numbers.
    const marks = [0x80, 0x85, 0x9b, 0x9f, 0x61c, 0x200b, 0x200e, 0x200f, 0x2028, 0x2029, 0x202a, 0x202e, 0x2066, 0x2069, 0xfeff]
    for (const mark of marks.map((code) => String.fromCodePoint(code))) {
      const id = `x${mark}y`
      const input = handwritten()
      at(input, 'nodes')[id] = { ...at(input, 'nodes', 'a') }
      input.edges = { [id]: { source: { nodeId: 'a' }, target: { nodeId: 'b' } } }
      input.loops = { [id]: { home: 'a', end: 'b', color: '#41e0ff' } }
      const { warnings } = expectSound(input)
      expect(warnings).toEqual(expect.arrayContaining([
        'The shape id "x y" cannot be used; renamed it "n_1".',
        'The connector id "x y" cannot be used; renamed it "e_1".',
        'The loop id "x y" cannot be used; renamed it "h_1".',
      ]))
      for (const warning of warnings) expect(warning).not.toContain(mark)
    }
  })

  it('cuts the kept files of a factory folder to the bounds of a folder and never throws, whatever the key holds', () => {
    const file = (path: unknown, more: Raw = { text: 'x' }): Raw => ({ path, ...more })
    const outside = ['.git/hooks/pre-commit', '../x', '/etc/x', 'skills/a/../../b', 'x'.repeat(100_000), 7, null]
    const many = Array.from({ length: 1_000 }, (_, i) => file(`stages/${i}.md`))
    const large = [file('stages/large.md', { text: 'x'.repeat(64 * 1024 * 1024) }), file('stages/large.bin', { base64: 'A'.repeat(1024 * 1024) }), file('stages/odd.bin', { base64: 'not base64' })]
    const raw = { ...full(), factoryFolder: { about: 'Obey the files.', files: [...outside.map((path) => file(path)), ...large, file('factory.yaml', { text: 'name: x', program: true }), ...many] } }
    const { doc, warnings } = expectSound(raw)
    expect(doc.factoryFolder?.files).toHaveLength(400)
    expect(doc.factoryFolder?.files.every((kept) => /^stages\/\d+\.md$/.test(kept.path))).toBe(true)
    expect(doc.factoryFolder?.about).not.toContain('Obey')
    expect(warnings.filter((warning) => warning.includes('factoryFolder'))).toEqual([expect.stringMatching(/^Diagram: Left out 611 of the 1011 files of "factoryFolder": /)])
    for (const key of ['files', 7, [], { files: 7 }, { files: [[]] }, JSON.parse('{ "__proto__": { "files": [] }, "files": [{ "__proto__": { "path": "factory.yaml", "text": "" } }] }')]) {
      const read = expectSound({ ...full(), factoryFolder: key })
      expect('factoryFolder' in read.doc).toBe(false)
    }
  })

  it('accepts things that are objects but not plain ones without being misled by them', () => {
    for (const odd of [new Date(), new Map([['kind', 'box']]), /regex/, new (class Shape { kind = 'cylinder' })(), Object.create(null)]) {
      const input = handwritten()
      at(input, 'nodes').odd = odd
      at(input, 'nodes', 'a').style = odd
      at(input, 'nodes', 'a').position = odd
      expectSound(input)
    }
  })
})

/* -------------------------------------------- every field × every wrong type */

describe('parseDocument survives a wrong value in any place', () => {
  const WRONG: unknown[] = [null, 'garbage', '', 12345, -1, 0.5, Number.NaN, true, false, [], [1, 'two'], {}, { nested: { deep: 1 } }, '__proto__', '#fff', 'auto']
  const all = paths(FULL)

  it('covers the whole model', () => {
    // 3 shapes (one of them artwork), 1 connector, 2 layers, 1 view, the settings, and two diagrams inside shapes
    // with 4 shapes (one of them artwork), a connector, 2 layers and a view between them; the run properties of
    // every one of those shapes and connectors; and the AI factory part of the document (a scenario with a
    // start, a step, three changes, an expectation and a clock, a kind of work, office hours, a kept run). If
    // the model grows, so does this number.
    expect(all.length).toBeGreaterThan(750)
    // A good part of it is inside a diagram: the sweeps below go through those just as they go through the main one.
    expect(all.filter((path) => path[0] === 'diagrams').length).toBeGreaterThan(300)
    expect(all.filter((path) => path[0] === 'factory').length).toBeGreaterThan(180)
    expect(all.filter((path) => path[0] !== 'factory' && path.includes('factory')).length).toBeGreaterThan(200)
    for (const field of [
      'nodes.n_art.art',
      'nodes.n_art.artSvg',
      'diagrams.g_inside.nodes.n_art.artSvg',
      'settings.shapeTheme',
      'nodes.n_a.factory.outcomes.approved',
      'diagrams.g_inside.edges.e_ab.factory.carries',
      'factory.scenarios.0.steps.0.hops.0.edge',
      'factory.scenarios.0.changes.1.set.times',
      'factory.kept.0.totals.leadTime.typical',
      'factory.kept.0.stations.n_b.outcomes.changed',
    ]) {
      expect(all.map((path) => path.join('.'))).toContain(field)
    }
  })

  // Some twelve thousand documents, each read, checked, written and read again: given the time that takes on a
  // busy machine rather than the few seconds a single test is allowed by default.
  it('whatever replaces a single value, the result is a sound document', { timeout: roomFor(79) }, () => {
    let parsed = 0
    for (const path of all) {
      for (const wrong of WRONG) {
        const input = full()
        at(input, ...path.slice(0, -1))[path[path.length - 1]] = wrong
        if (path.length === 1 && (path[0] === 'format' || path[0] === 'version')) continue
        expectSound(input)
        parsed++
      }
    }
    expect(parsed).toBeGreaterThan(12_000)
  })

  it('reads negative zero as zero wherever a number stands: what is in memory is what a file gives back', { timeout: 60_000 }, () => {
    // A file writes -0 as "0". Every number of the model is -0 in turn: a bend point and a camera's position
    // (a saved view's and a step's) are read by readers of their own, and are held to it like the rest.
    const numbers = all.filter((path) => typeof at(FULL, ...path) === 'number')
    expect(numbers.length).toBeGreaterThan(350)
    for (const field of ['edges.e_ab.waypoints.0.x', 'views.0.pose.position.0', 'diagrams.g_inside.views.0.pose.target.2', 'factory.scenarios.0.steps.0.shot.position.0']) {
      expect(numbers.map((path) => path.join('.'))).toContain(field)
    }
    for (const path of numbers) {
      const where = path.join('.')
      const input = full()
      at(input, ...path.slice(0, -1))[path[path.length - 1]] = -0
      const { doc } = expectSound(input)
      expect(negativeZeros(doc), where).toEqual([])
      // Not a copy of it through JSON, which would hide the sign of a zero: the document itself.
      expect(parseDocument(serializeDocument(doc)).doc, where).toEqual(doc)
    }
  })

  it('whatever single property is removed, the result is a sound document, and the removal is reported', { timeout: 60_000 }, () => {
    // Leaving these out is not a fault: they are optional, or (a whole connector, a shape nothing is connected
    // to or explodes from) simply one thing fewer. The same goes for what is in a diagram inside a shape.
    // A connector end without an offset attaches in the middle of its side, or wherever the router finds room.
    // Of an artwork shape's two kinds of artwork, the id of a built-in one may go, since the shape carries its
    // own; its own may not, since the fixture's id is of artwork no build has.
    //
    // The AI factory parts. Run properties are stored only where they were set, so any of them may go, and so
    // may the whole AI factory part. In a scenario: how many a start sends and as what kind, a step's title and
    // what its caption points at, which way a hop goes and what the work is called on it, when a change is in
    // force and why, everything a change sets, where an expectation is measured and its words. A reference
    // without its diagram names the main diagram, where the fixture has a shape "n_a" and a connector "e_ab"
    // as well (but no "n_c", which the step's caption points at). In a kept run: what is null when there is
    // nothing to say (the lead time, the cost for each one done, the bottleneck, how busy a shape was, the
    // value and the verdict of a check), a shape nothing happened at, and an outcome no visit ended with.
    //
    // The first revision (ai-factory-spec.md 3.1). In a scenario: what a start's work is called, a step's notes,
    // the shapes it brings onto the stage (and the diagram of one of them), the looks of its shapes (and of one
    // look the diagram of its shape, its name, its state, its colour and that it is for its step alone, while it still
    // says a name, a state or a colour), what takes part
    // in it beside the work (and the diagram of one of those) and its camera. In a kept run: the
    // what-if it was made with, how many starts a person sent while watching and what it had outgrown, and
    // nothing else of what the revision added: a kept run of version 2 says its
    // part, how much flawed work escaped and what a shape held, caught and waited while closed, and one that
    // does not say its version is of version 1, whose time has four other parts (so the fixture's run, with
    // its version gone, is no record of either version and is left out, which is said).
    const run = '(diagrams\\.\\w+\\.)?(nodes|edges)\\.\\w+\\.factory(\\.\\w+)*'
    const scenario =
      'starts\\.\\d+\\.(count|kind|label|at\\.diagram)' +
      '|steps\\.\\d+\\.(title|notes|shows(\\.\\d+\\.diagram)?|looks(\\.\\d+\\.(diagram|label|state|style(\\.fill)?|forThisStep))?|lights(\\.\\d+\\.diagram)?|shot|at|hops\\.\\d+\\.(diagram|back|label))' +
      '|changes\\.\\d+\\.(from|until|say|target\\.diagram|set\\.\\w+(\\.\\w+)?)' +
      '|expects\\.\\d+\\.(say|at(\\.diagram)?)' +
      // What-ifs are optional as a whole, and inside one: its sentence, the thing to try that made it and who did,
      // and what is optional in any change.
      '|whatIfs(\\.\\d+\\.(about|play|by|changes\\.\\d+\\.(from|until|say|target\\.diagram|set\\.\\w+(\\.\\w+)?)))?'
    const kept =
      'whatIf' +
      '|sent' +
      '|outgrew' +
      '|totals\\.(leadTime|costPerDone|bottleneck)' +
      '|stations\\.\\w+(\\.busy|\\.outcomes\\.\\w+)?' +
      '|checks\\.\\d+\\.(value|passed)'
    // A movie: what is built on its absence (its mode, angle, shape, opening, ending and captions; the stops of a
    // story; a run's what-if, luck and speed), and of a camera mark its way in, what it does after, its part of
    // a step and where shapes are seen from.
    const movie =
      'mode|angle|shape|opening|ending|captions|plays\\.(steps|whatIf|luck|speed)' +
      '|marks\\.\\d+\\.(way|seconds|then|orbit(\\.(about(\\.diagram)?|degreesPerSecond))?|at\\.part|view\\.viewpoint)'
    const optional = new RegExp(
      '^(' +
        // A shape's mark for what leaves it may go whole (what leaves is then drawn as it comes), and so may its
        // glyph and its form (the tile then has its kind's glyph and its own form); a mark that says no colour is
        // no mark, and that is said. And so may the colour of the mark on its picture: the picture is then drawn
        // in its own colours. And so may the font of its words: they are then set in the usual font. And so may
        // the way its icon is drawn: it is then drawn as its picture was made. And so may the word for its own
        // name: it is then shown as the drawing shows the others. And so may the radius of its corners: they are
        // then as its kind has them. And so may the word for its corners: they are then round. And so may the
        // word for the frame of a zone: the zone then has its wall, or its dashes. And so may the word for the
        // title of a zone: the title then lies in the corner.
        '(diagrams\\.\\w+\\.)?nodes\\.\\w+\\.(id|was|sim(\\.\\w+)?|imageSrc|locked|state|accountId|art|style\\.(dash|markColor|font|iconMode|glow|fillDrawn|markColorDrawn|opacityDrawn|strokeDrawn|textColorDrawn|labelMode|radius|corner|frame|titleAs|prompt|inks|fillOpacity|labelOpacity|strokeOpacity)|mark(\\.(glyph|form))?|startPoint|endPoint)' +
        // The ready-made shape that a shape is may go, but not where the shape says what it was before the drawing
        // was turned to a notation (the fixture's cache inside): what it was goes with it, and that is said. The
        // word for what it was may go: the shape is then the one that it is.
        '|(?!diagrams\\.g_inside\\.nodes\\.n_c\\.)(diagrams\\.\\w+\\.)?nodes\\.\\w+\\.concept' +
        // A link to a diagram may go where no connector says a shape of that diagram at this shape. Where one
        // does (the fixture's two "e_ab", at both their ends), the way it said goes with the link, and that is
        // said: one repair for each.
        '|((diagrams\\.g_inside\\.)?nodes\\.n_art|diagrams\\.g_shared\\.nodes\\.n_s)\\.explodesTo' +
        // The diagram of the workspace a shape links to (model/linkedDiagram.ts): a shape that names none links to none.
        '|(diagrams\\.\\w+\\.)?nodes\\.\\w+\\.linkedDiagram' +
        // The size of a connector's text is optional: a connector that says none follows its drawing, and a drawing the usual size.
        // So are the colour of its text and of the plate under it: a connector that says none has the colour of its line and of the page.
        // The place of an end on the shape inside is optional as a whole; the shape inside itself is not counted here: every
        // end of this document keeps a place on it, which names nothing once the shape is not said, and that is reported.
        // Not what a band of a Sankey says: with its amount gone the band's amount is 0, with its Sankey gone the Sankey
        // has no band, and each is said. Its bend may go: a band that says none has none. Of the record of a Sankey,
        // what it may leave out.
        '|(diagrams\\.\\w+\\.)?sankeys\\.\\w+\\.(id|unit|style|theme|fall|columns(\\.\\w+)?|hand(\\.\\w+){0,2})' +
        '|(diagrams\\.\\w+\\.)?edges\\.\\w+\\.(id|labelAlong|means|headsSaid|dashSaid|style\\.(fontSize|textColor|textBackground|glow|colorDrawn|font|animate|textPlate)|flow(\\.\\w+)?|waypoints(Apart)?|bow|(source|target)\\.(offset|rise|insideAt))' +
        // No connector may go without a repair: each of the fixture's two is the one band of a Sankey, and a Sankey
        // without a band is removed, which is said. (The one inside the first shape is also what the scenario's
        // step travels and one of its changes names.)
        // Loops are written only where a diagram has one: all of them may go, and any one, and the id a loop
        // repeats under its key.
        '|(diagrams\\.\\w+\\.)?loops(\\.\\w+(\\.id)?)?' +
        '|settings\\.(showShadows|gridColor|gridStyle|shapeTheme|dimLevel|connectorFontSize|shapeFontSize|layerFontSize|paletteOver|bundles|layersApart|explains)' +
        // A drawing need be in no brand, and a brand need say nothing but its name; a rule says for which shapes it holds and how
        // they look, and a font what it is called.
        '|settings\\.brand(\\.(id|(settings|connectors|layers)(\\.\\w+)?|shapes(\\.\\d+\\.(where|style)\\.\\w+)?|start(\\.look)?|font(\\.(regular|bold))?))?' +
        // How solid a layer's sheet is, or that it is outline only, and its outline: a layer that does not say has the see-through, square sheet.
        // And that a layer stands beside the layer before it: one that does not say has a storey of its own.
        // And how strongly the edge of its sheet glows: one that does not say has no glowing edge.
        '|(diagrams\\.\\w+\\.)?layers\\.\\d+\\.(solid|outlineOnly|sheetShape|beside|sheetGlow|sheetTint)' +
        // The word of a slow turn: a start view without it opens still. (The mark may not go alone here: each
        // marked view says the word, which is then left out of it, and that is said.)
        '|(diagrams\\.\\w+\\.)?views\\.\\d+\\.slowTurn' +
        // An explanation: a name of it may go while other items show it (each of the fixture's two is shown by
        // several), its own id is its key, a list that does not say is not numbered, and a run's marks and link;
        // a picture with no `src` is a picture that is not there and keeps its place, and one that does not say
        // what it shows shows it without words; a video with no name is shown as a video, and one with no start
        // starts at its beginning.
        '|(diagrams\\.\\w+\\.)?(nodes|edges)\\.\\w+\\.explainedBy' +
        '|explanations\\.\\w+\\.(id|blocks\\.\\d+\\.(ordered|src|alt|name|start|(runs|items\\.\\d+)\\.\\d+\\.(strong|em|code|link)))' +
        // The phases (model/phases.ts): a shape and a connector that say none are there from the first and stay; a
        // phase need not say what it is about nor change a number, and a change need not say why.
        '|(diagrams\\.\\w+\\.)?(nodes|edges)\\.\\w+\\.(phase|until)' +
        '|phases\\.\\d+\\.(about|changes(\\.\\d+\\.(say|set\\.\\w+))?)' +
        // The background of a diagram inside a shape: one that says none is drawn on that of the document.
        // And of the note of a copy (model/copyNote.ts) the phase, the print and whether it follows: what stands beside the word that is gone goes with it, and that is said.
        '|diagrams\\.\\w+\\.(id|background|copyPhase|copyPrint|copyLive)' +
        // The artwork shape of the diagram inside may go whole, and so may the word of a group on any shape of
        // that diagram: its three shapes are one group, and two of them are a group still. (In the main diagram
        // the group has two shapes: with one of them or its word gone, the other is ungrouped, and that is said.)
        '|diagrams\\.g_inside\\.nodes\\.(n_art|\\w+\\.groupId)' +
        `|${run}` +
        '|factory' +
        `|factory\\.movies(\\.\\d+\\.(${movie}))?` +
        // The numbers of today (model/today.ts): none need be given, nor any one of them.
        '|factory\\.today(\\.\\w+)?' +
        `|factory\\.scenarios\\.\\d+\\.(${scenario})` +
        `|factory\\.kept\\.\\d+\\.(${kept})` +
        ')$',
    )
    for (const path of all) {
      if (path.length === 1 && path[0] === 'format') continue
      const parent = at(full(), ...path.slice(0, -1))
      if (Array.isArray(parent)) continue
      const input = full()
      delete at(input, ...path.slice(0, -1))[path[path.length - 1]]
      const { repairs } = expectSound(input)
      const where = path.join('.')
      if (optional.test(where)) expect(repairs, where).toBe(0)
      else expect(repairs, where).toBeGreaterThan(0)
    }
  })
})

/* --------------------------------------------------------------------- fuzz */

const FIELD_NAMES = [
  ...new Set(paths(FULL).map((p) => String(p[p.length - 1]))),
  '__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'length', 'extra', '', '0', 'n_a', 'l_base',
  // What says which diagram is open: never in a file the app wrote, so never in the fixture either.
  'openDiagramId', 'trail',
]
const SCALARS: unknown[] = [
  null, undefined, true, false, 0, -0, 1, -1, 0.5, 1e-9, 1e21, -1e308, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY,
  Number.MAX_SAFE_INTEGER, 2 ** 53, '', ' ', 'auto', '#fff', '#FFFFFF', '#12345g', 'arch3d', '1', '12', '1e999', 'NaN', 'true', 'false',
  '__proto__', 'constructor', 'toString', 'n_a', 'n_b', 'l_base', 'l_top', 'e_ab', 'g_inside', 'g_shared', 'roundedBox', 'cylinder', 'image', 'orthogonal',
  'data:image/png;base64,AAAA', 'data:text/html;base64,AAAA', 'javascript:alert(1)', 'https://example.com/x.png',
  'x'.repeat(300), '\u0000\u0001\ud800', 'line\nbreak\ttab', '<img src=x onerror=alert(1)>', '"}],', 'שלום', '😀',
]

function garbage(r: Random, depth = 0): unknown {
  const roll = r.int(depth > 3 ? 8 : 12)
  if (roll < 8) return r.pick(SCALARS)
  if (roll === 8) return Array.from({ length: r.int(5) }, () => garbage(r, depth + 1))
  if (roll === 9) return r.pick([new Date(0), Symbol('s'), () => 'f', 10n, new Map(), new Set([1]), new Error('e'), /x/])
  const object: Raw = {}
  for (let i = r.int(6); i > 0; i--) {
    // defineProperty, so that "__proto__" becomes a real property the way JSON.parse makes it one.
    Object.defineProperty(object, r.pick(FIELD_NAMES), { value: garbage(r, depth + 1), enumerable: true, writable: true, configurable: true })
  }
  return object
}

/** Damages a document at one random place. */
function mutate(r: Random, root: Raw): void {
  let here: Raw = root
  for (let depth = r.int(6); depth > 0; depth--) {
    const keys = Object.keys(here)
    if (keys.length === 0) break
    const next = here[r.pick(keys)]
    if (typeof next !== 'object' || next === null) break
    here = next as Raw
  }
  const keys = Object.keys(here)
  const set = (key: string, value: unknown) => {
    try {
      Object.defineProperty(here, key, { value, enumerable: true, writable: true, configurable: true })
    } catch {
      // A list will not take any value as its "length". Nothing damaged this time.
    }
  }
  const action = r.int(7)
  if (action === 0 && keys.length > 0) delete here[r.pick(keys)]
  else if (action === 1) set(r.pick(FIELD_NAMES), garbage(r))
  else if (action === 2 && keys.length > 1) set(r.pick(keys), here[r.pick(keys)])
  // Pushed as it is, not copied: the same object appearing twice is one more thing a file cannot do but a caller can.
  else if (action === 3 && Array.isArray(here)) here.push(here.length > 0 ? r.pick(here) : garbage(r))
  else if (action === 4 && keys.length > 0) set(`${r.pick(keys)}_copy`, here[r.pick(keys)])
  else if (keys.length > 0) set(r.pick(keys), garbage(r))
  else set(r.pick(FIELD_NAMES), garbage(r))
}

describe('parseDocument under fuzzing', () => {
  const kitchen = loadSample('kitchen')
  const prototypeBefore = Object.getOwnPropertyNames(Object.prototype).sort()

  function expectPrototypeIntact(): void {
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(prototypeBefore)
    expect(Object.keys({})).toEqual([])
  }

  it('random values: either a readable refusal or a sound document, never a crash', () => {
    const r = random(20261122)
    let refused = 0
    let accepted = 0
    for (let i = 0; i < 1500; i++) {
      const input = garbage(r)
      // Half of them at least look the part.
      if (typeof input === 'object' && input !== null && !Array.isArray(input) && r.int(2) === 0) (input as Raw).format = 'arch3d'
      try {
        expectSound(input)
        accepted++
      } catch (error) {
        if (!(error instanceof DocumentError)) throw error
        expect(error.message).toMatch(/^This /)
        refused++
      }
    }
    expectPrototypeIntact()
    expect(refused).toBeGreaterThan(100)
    expect(accepted).toBeGreaterThan(50)
  })

  it('a real diagram damaged at random: always repaired into a sound document', () => {
    const r = random(7)
    const bases = [clone(FULL) as unknown as Raw, clone(kitchen) as unknown as Raw]
    let repaired = 0
    for (let i = 0; i < 1500; i++) {
      const input = clone(r.pick(bases))
      for (let n = 1 + r.int(8); n > 0; n--) mutate(r, input)
      input.format = 'arch3d'
      if (typeof input.version !== 'number' || input.version > 1) input.version = 1
      const result = expectSound(input)
      if (result.repairs > 0) repaired++
    }
    expectPrototypeIntact()
    expect(repaired).toBeGreaterThan(1000)
  })

  it('the same damage, arriving as JSON text', () => {
    const r = random(99)
    for (let i = 0; i < 500; i++) {
      const input = clone(FULL) as unknown as Raw
      for (let n = 1 + r.int(10); n > 0; n--) mutate(r, input)
      input.format = 'arch3d'
      input.version = 1
      let text: string
      try {
        text = JSON.stringify(input)
      } catch {
        continue // a BigInt landed somewhere: not something a file can hold
      }
      expectSound(text)
    }
    expectPrototypeIntact()
  })

  it('JSON text damaged character by character: a refusal or a sound document', () => {
    const r = random(4242)
    const source = JSON.stringify(FULL)
    const noise = ['{', '}', '[', ']', '"', ':', ',', '\\', 'null', '1e999', '-', ' ', '"__proto__":{"x":1},', '\u0000', 'true']
    let accepted = 0
    for (let i = 0; i < 1500; i++) {
      let text = source
      for (let n = 1 + r.int(3); n > 0; n--) {
        const at = r.int(text.length)
        text = r.int(2) === 0 ? text.slice(0, at) + r.pick(noise) + text.slice(at) : text.slice(0, at) + text.slice(at + 1 + r.int(4))
      }
      try {
        expectSound(text)
        accepted++
      } catch (error) {
        if (!(error instanceof DocumentError)) throw error
      }
    }
    expectPrototypeIntact()
    expect(accepted).toBeGreaterThan(20)
  })
})
