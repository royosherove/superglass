import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode, DEFAULT_SETTINGS } from '../model/defaults'
import { edgeTextColors, NO_TEXT_PLATE } from '../model/colors'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { at, expectSound, full, FULL } from './testing/documents'

/** `parseDocument` on single values: numbers, flags, choices, colours, text and pictures. */

describe('parseDocument coerces and clamps values', () => {
  /** Parses the complete fixture with one value replaced and returns what became of it, plus the warnings. */
  function withValue(path: (string | number)[], value: unknown) {
    const input = full()
    const key = path[path.length - 1]
    at(input, ...path.slice(0, -1))[key] = value
    const result = expectSound(input)
    return { value: at(result.doc, ...path.slice(0, -1))[key], warnings: result.warnings }
  }

  const clamps: Array<[path: (string | number)[], value: unknown, expected: unknown, warning: string]> = [
    [['nodes', 'n_a', 'style', 'opacity'], 5, 1, 'Shape "n_a": "style.opacity" was 5, limited to 1.'],
    [['nodes', 'n_a', 'style', 'opacity'], -0.5, 0, 'Shape "n_a": "style.opacity" was -0.5, raised to 0.'],
    [['nodes', 'n_a', 'size', 'width'], 0, 1, 'Shape "n_a": "size.width" was 0, raised to 1.'],
    [['nodes', 'n_a', 'size', 'depth'], -40, 1, 'Shape "n_a": "size.depth" was -40, raised to 1.'],
    [['nodes', 'n_a', 'size', 'height'], -1, 0, 'Shape "n_a": "size.height" was -1, raised to 0.'],
    [['nodes', 'n_a', 'size', 'width'], 1e12, 100_000, 'Shape "n_a": "size.width" was 1000000000000, limited to 100000.'],
    [['nodes', 'n_a', 'position', 'x'], -1e300, -1_000_000, 'Shape "n_a": "position.x" was -1e+300, raised to -1000000.'],
    [['nodes', 'n_a', 'style', 'fontSize'], 0, 1, 'Shape "n_a": "style.fontSize" was 0, raised to 1.'],
    [['nodes', 'n_a', 'style', 'strokeWidth'], -2, 0, 'Shape "n_a": "style.strokeWidth" was -2, raised to 0.'],
    [['nodes', 'n_a', 'sim', 'rate'], -3, 0, 'Shape "n_a": "sim.rate" was -3, raised to 0.'],
    [['nodes', 'n_a', 'sim', 'delay'], -0.1, 0, 'Shape "n_a": "sim.delay" was -0.1, raised to 0.'],
    [['edges', 'e_ab', 'style', 'opacity'], 1.01, 1, 'Connector "e_ab": "style.opacity" was 1.01, limited to 1.'],
    [['edges', 'e_ab', 'style', 'width'], 0, 0.1, 'Connector "e_ab": "style.width" was 0, raised to 0.1.'],
    [['edges', 'e_ab', 'flow', 'speed'], 0, 1, 'Connector "e_ab": "flow.speed" was 0, raised to 1.'],
    [['edges', 'e_ab', 'flow', 'weight'], -1, 0, 'Connector "e_ab": "flow.weight" was -1, raised to 0.'],
    [['settings', 'layerSpacing'], 5000, 2000, 'Settings: "layerSpacing" was 5000, limited to 2000.'],
    [['settings', 'layerSpacing'], -1, 0, 'Settings: "layerSpacing" was -1, raised to 0.'],
    [['settings', 'gridSize'], 0, 1, 'Settings: "gridSize" was 0, raised to 1.'],
    [['settings', 'gridSize'], 1000, 200, 'Settings: "gridSize" was 1000, limited to 200.'],
    [['settings', 'sim', 'speed'], 0, 0.01, 'Settings: "sim.speed" was 0, raised to 0.01.'],
    [['settings', 'sim', 'maxPackets'], 1e9, 100_000, 'Settings: "sim.maxPackets" was 1000000000, limited to 100000.'],
    [['views', 0, 'pose', 'zoom'], 0, 0.0001, 'Saved view "v_1": "pose.zoom" was 0, raised to 0.0001.'],
  ]
  it.each(clamps)('clamps %j = %j to %j', (path, value, expected, warning) => {
    const result = withValue(path, value)
    expect(result.value).toBe(expected)
    expect(result.warnings).toEqual([warning])
  })

  it('accepts numbers and flags written as text, and says so', () => {
    expect(withValue(['nodes', 'n_a', 'lift'], '30')).toEqual({
      value: 30,
      warnings: ['Shape "n_a": "lift" was the text "30", read as a number.'],
    })
    expect(withValue(['nodes', 'n_a', 'locked'], 'false')).toEqual({
      value: false,
      warnings: ['Shape "n_a": "locked" was "false", read as false.'],
    })
    expect(withValue(['layers', 0, 'visible'], 0)).toEqual({
      value: false,
      warnings: ['Layer "l_base": "visible" was 0, read as false.'],
    })
    expect(withValue(['nodes', 'n_a', 'label'], 404)).toEqual({
      value: '404',
      warnings: ['Shape "n_a": "label" was 404, read as text.'],
    })
  })

  it('replaces numbers that are not numbers with the default', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 'wide', '', true, [], {}]) {
      const result = withValue(['nodes', 'n_a', 'size', 'width'], value)
      expect(result.value).toBe(220)
      expect(result.warnings).toHaveLength(1)
      expect(result.warnings[0]).toMatch(/^Shape "n_a": "size\.width" was .+, not a (usable )?number; used 220\.$/)
    }
    // JSON has no way to write Infinity, but it does parse 1e999 as one.
    const { doc } = parseDocument(JSON.stringify(FULL).replace('"lift":12', '"lift":1e999'))
    expect(doc.nodes.n_a.lift).toBe(0)
  })

  it('replaces an unknown shape kind with a rounded box', () => {
    // Even on a shape made from a concept that has a kind of its own: unknown means "draw the plain thing".
    expect(withValue(['nodes', 'n_b', 'kind'], 'blob')).toEqual({
      value: 'roundedBox',
      warnings: ['Shape "n_b": "kind" was "blob", which is not allowed; used "roundedBox".'],
    })
    for (const kind of ['constructor', 'toString', '__proto__', 'Box', 'ROUNDEDBOX', 7, ['box'], { kind: 'box' }]) {
      expect(withValue(['nodes', 'n_a', 'kind'], kind).value).toBe('roundedBox')
    }
  })

  it('takes the kind from the concept when the shape names none', () => {
    const input = full()
    delete at(input, 'nodes', 'n_b').kind
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_b.kind).toBe('cylinder')
    expect(warnings).toEqual(['Shape "n_b": filled in the missing "kind".'])
  })

  it('replaces unknown choices with the default', () => {
    expect(withValue(['edges', 'e_ab', 'routing'], 'zigzag').value).toBe('orthogonal')
    expect(withValue(['edges', 'e_ab', 'style', 'dash'], 'wavy').value).toBe('solid')
    expect(withValue(['edges', 'e_ab', 'style', 'arrowEnd'], 'diamond').value).toBe('arrow')
    expect(withValue(['edges', 'e_ab', 'source', 'side'], 'left').value).toBe('auto')
    expect(withValue(['settings', 'labelMode'], '3d').value).toBe('flat')
    expect(withValue(['views', 0, 'pose', 'projection'], 'fisheye').value).toBe('perspective')
    // In a partial, an unusable value is simply left out, which means "the default".
    expect(withValue(['nodes', 'n_a', 'sim', 'role'], 'boss')).toEqual({
      value: undefined,
      warnings: ['Shape "n_a": "sim.role" was "boss", which is not allowed; ignored.'],
    })
    expect(withValue(['edges', 'e_ab', 'flow', 'enabled'], 'maybe').value).toBeUndefined()
  })

  it('replaces invalid colours, allowing "auto" only where the model does', () => {
    // The shape's own default: n_b was made from the "database" concept.
    const fill = createNode({ layerId: 'l_top', kind: 'text', concept: 'database' }).style.fill
    expect(fill).toBe('#3d6dff')
    const bad = ['red', '#12345', '#gggggg', 'rgb(1,2,3)', '#11223344', 7, ['#fff']]
    for (const value of bad) {
      expect(withValue(['nodes', 'n_b', 'style', 'fill'], value).value).toBe(fill)
      expect(withValue(['settings', 'background'], value).value).toBe(DEFAULT_SETTINGS.background)
      expect(withValue(['layers', 1, 'color'], value).value).toBe(createLayer('x', 1).color)
      expect(withValue(['edges', 'e_ab', 'style', 'color'], value).value).toBe('auto')
      expect(withValue(['edges', 'e_ab', 'flow', 'color'], value).value).toBeUndefined()
    }
    // Not "auto": these are plain colours.
    expect(withValue(['nodes', 'n_b', 'style', 'fill'], 'auto')).toEqual({
      value: fill,
      warnings: ['Shape "n_b": "style.fill" was "auto", not a colour like "#3d6dff"; used "#3d6dff".'],
    })
    expect(withValue(['settings', 'background'], 'auto').value).toBe(DEFAULT_SETTINGS.background)
    expect(withValue(['layers', 0, 'color'], 'auto').value).toBe(createLayer('x', 0).color)
    // "auto" is a value of its own here.
    for (const path of [
      ['nodes', 'n_a', 'style', 'stroke'],
      ['nodes', 'n_a', 'style', 'textColor'],
      ['edges', 'e_ab', 'style', 'color'],
      ['edges', 'e_ab', 'flow', 'color'],
    ]) {
      expect(withValue(path, 'auto')).toEqual({ value: 'auto', warnings: [] })
    }
  })

  it('keeps valid colours exactly as written, trimming only stray spaces', () => {
    expect(withValue(['nodes', 'n_a', 'style', 'fill'], '#AbC')).toEqual({ value: '#AbC', warnings: [] })
    expect(withValue(['nodes', 'n_a', 'style', 'fill'], ' #aabbcc ')).toEqual({
      value: '#aabbcc',
      warnings: ['Shape "n_a": "style.fill" had spaces around it, which were removed.'],
    })
  })

  it('drops a concept it does not know', () => {
    expect(withValue(['nodes', 'n_a', 'concept'], 'blockchain')).toEqual({
      value: undefined,
      warnings: ['Shape "n_a": "concept" was "blockchain", which is not a known concept; ignored.'],
    })
  })
})

/* --------------------------------------------- where a connector end attaches */

describe('parseDocument reads where along its side a connector end attaches (offset)', () => {
  /** The complete fixture with one end of its connector replaced; what became of that end, and the warnings. */
  function withEnd(end: unknown, key: 'source' | 'target' = 'source') {
    const input = full()
    at(input, 'edges', 'e_ab')[key] = end
    const result = expectSound(input)
    return { end: result.doc.edges.e_ab?.[key], warnings: result.warnings }
  }

  it('keeps an offset on each of the four compass sides, the middle and both ends included', () => {
    for (const side of ['n', 'e', 's', 'w']) {
      for (const offset of [-1, -0.25, 0, 0.5, 1]) {
        expect(withEnd({ nodeId: 'n_a', side, offset })).toEqual({ end: { nodeId: 'n_a', side, offset }, warnings: [] })
      }
    }
  })

  it('keeps zero as zero: it pins the end to the middle, which a missing offset does not', () => {
    const { end } = withEnd({ nodeId: 'n_a', side: 'n', offset: 0 })
    expect(end).toHaveProperty('offset', 0)
    expect(withEnd({ nodeId: 'n_a', side: 'n' }).end).not.toHaveProperty('offset')
    // Negative zero is written as "0": it is read as zero, so memory and file agree.
    expect(Object.is(withEnd({ nodeId: 'n_a', side: 'n', offset: -0 }).end?.offset, 0)).toBe(true)
  })

  it('drops an offset from a side that has no places along it, and says which end', () => {
    for (const side of ['auto', 'up', 'down']) {
      expect(withEnd({ nodeId: 'n_a', side, offset: 0.5 })).toEqual({
        end: { nodeId: 'n_a', side },
        warnings: [`Connector "e_ab": "source.offset" only applies to the sides n, s, e and w, not to "${side}"; ignored.`],
      })
    }
    expect(withEnd({ nodeId: 'n_b', side: 'up', offset: 0 }, 'target').warnings).toEqual([
      'Connector "e_ab": "target.offset" only applies to the sides n, s, e and w, not to "up"; ignored.',
    ])
  })

  it('drops the offset with a side it cannot use, since the end then attaches automatically', () => {
    expect(withEnd({ nodeId: 'n_a', side: 'left', offset: 0.5 })).toEqual({
      end: { nodeId: 'n_a', side: 'auto' },
      warnings: [
        'Connector "e_ab": "source.side" was "left", which is not allowed; used "auto".',
        'Connector "e_ab": "source.offset" only applies to the sides n, s, e and w, not to "auto"; ignored.',
      ],
    })
  })

  const clamped: Array<[offset: unknown, expected: number, note: string]> = [
    [1.5, 1, 'was 1.5, limited to 1'],
    [-7, -1, 'was -7, raised to -1'],
    [1e300, 1, 'was 1e+300, limited to 1'],
    ['0.25', 0.25, 'was the text "0.25", read as a number'],
    ['-3', -1, 'was the text "-3", raised to -1'],
  ]
  it.each(clamped)('holds an offset of %j to -1 … 1: %j', (offset, expected, note) => {
    expect(withEnd({ nodeId: 'n_a', side: 'e', offset })).toEqual({
      end: { nodeId: 'n_a', side: 'e', offset: expected },
      warnings: [`Connector "e_ab": "source.offset" ${note}.`],
    })
  })

  const unusable: Array<[offset: unknown, note: string]> = [
    ['middle', 'was "middle", not a usable number'],
    ['', 'was "", not a number'],
    [Number.NaN, 'was NaN, not a usable number'],
    [Number.POSITIVE_INFINITY, 'was Infinity, not a usable number'],
    [true, 'was true, not a number'],
    [[0.5], 'was a list, not a number'],
    [{ along: 0.5 }, 'was an object, not a number'],
  ]
  it.each(unusable)('ignores an offset of %j and leaves the end on its side', (offset, note) => {
    expect(withEnd({ nodeId: 'n_a', side: 's', offset })).toEqual({
      end: { nodeId: 'n_a', side: 's' },
      warnings: [`Connector "e_ab": "source.offset" ${note}; ignored.`],
    })
  })

  it('reads a missing or null offset as none, without a word', () => {
    expect(withEnd({ nodeId: 'n_a', side: 'w', offset: null })).toEqual({ end: { nodeId: 'n_a', side: 'w' }, warnings: [] })
    expect(withEnd({ nodeId: 'n_a', side: 'w' })).toEqual({ end: { nodeId: 'n_a', side: 'w' }, warnings: [] })
  })

  it('gives an end written as a bare shape id no offset', () => {
    const { end, warnings } = withEnd('n_a')
    expect(end).toEqual({ nodeId: 'n_a', side: 'auto' })
    expect(warnings).toEqual(['Connector "e_ab": "source" was only a shape id; read as { "nodeId", "side": "auto" }.'])
  })

  it('reads nothing but nodeId, side and offset from an end', () => {
    const { end, warnings } = withEnd({ nodeId: 'n_a', side: 'n', offset: 0.5, anchor: { x: 1 }, __proto__: { offset: 9 } })
    expect(end).toEqual({ nodeId: 'n_a', side: 'n', offset: 0.5 })
    expect(warnings).toEqual(['Ignored the unknown property "anchor" on an end of a connector.'])
  })

  it('takes no offset through a prototype', () => {
    const inherited = Object.assign(Object.create({ offset: 0.75 }), { nodeId: 'n_a', side: 'n' })
    expect(withEnd(inherited).end).toEqual({ nodeId: 'n_a', side: 'n' })
  })

  it('writes the offset after the side, on the line of its end, and reads it back unchanged', () => {
    const doc = createDocument('Ends')
    const layerId = doc.layers[0].id
    const a = createNode({ id: 'n_a', layerId, x: 0, z: 0 })
    const b = createNode({ id: 'n_b', layerId, x: 400, z: 0 })
    doc.nodes = { n_a: a, n_b: b }
    // Set in an order of its own: the file has one.
    const edge = createEdge({ id: 'e_1', source: 'n_a', target: 'n_b', sourceSide: 'e', sourceOffset: -0.5, targetSide: 'up', targetOffset: 0.9 })
    edge.source = { offset: -0.5, side: 'e', nodeId: 'n_a' }
    doc.edges = { e_1: edge }

    const text = serializeDocument(doc)
    expect(text).toContain('"source": { "nodeId": "n_a", "side": "e", "offset": -0.5 },')
    // The model never gives a side between layers an offset (`createEdge` drops it), so none is written.
    expect(text).toContain('"target": { "nodeId": "n_b", "side": "up" },')
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(back.doc.edges.e_1.source).toEqual({ nodeId: 'n_a', side: 'e', offset: -0.5 })
    expect(serializeDocument(back.doc)).toBe(text)
  })

  it('reads back whatever the store makes of an end, for every side and any offset', () => {
    useDoc.getState().setDocument(parseDocument(full()).doc)
    const sides = ['auto', 'n', 'e', 's', 'w', 'up', 'down'] as const
    for (const side of sides) {
      for (const offset of [undefined, -5, -1, -0.3, 0, 0.3, 1, 5, Number.NaN]) {
        useDoc.getState().updateEdge('e_ab', { source: { side, offset }, target: { side, offset } })
        const { doc } = useDoc.getState()
        const back = parseDocument(serializeDocument(doc))
        expect(back.warnings, `${side} ${offset}`).toEqual([])
        expect(back.doc.edges.e_ab.source).toEqual(doc.edges.e_ab.source)
        expect(back.doc.edges.e_ab.target).toEqual(doc.edges.e_ab.target)
      }
    }
  })
})

describe('parseDocument cleans up text', () => {
  it('removes control characters from labels but keeps line breaks and tabs', () => {
    const input = full()
    at(input, 'nodes', 'n_a').label = 'one\r\ntwo\rthree\u0000\u0007\u001b[31m\tfour\u007f\uffff'
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_a.label).toBe('one\ntwo\nthree[31m\tfour')
    expect(warnings).toEqual(['Shape "n_a": "label" contained control characters, which were removed.'])
  })

  it('keeps names on one line and never empty', () => {
    const input = full()
    input.name = 'Pay\nments\t2'
    at(input, 'layers', 0).name = '   '
    at(input, 'views', 0).name = ''
    const { doc, warnings } = expectSound(input)
    expect(doc.name).toBe('Pay ments 2')
    expect(doc.layers[0].name).toBe('Layer 1')
    expect(doc.views[0].name).toBe('View 1')
    expect(warnings).toEqual([
      'Diagram: "name" contained control characters, which were removed.',
      'Layer "l_base": "name" was empty; used "Layer 1".',
      'Saved view "v_1": "name" was empty; used "View 1".',
    ])
  })

  it('shortens absurdly long text without splitting a character', () => {
    const input = full()
    at(input, 'nodes', 'n_a').label = 'x'.repeat(LIMITS.label - 1) + '😀 and more'
    input.name = 'n'.repeat(5000)
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_a.label).toBe('x'.repeat(LIMITS.label - 1))
    expect(doc.name).toHaveLength(LIMITS.name)
    expect(warnings).toEqual([
      'Diagram: "name" was too long, shortened to 200 characters.',
      'Shape "n_a": "label" was too long, shortened to 10,000 characters.',
    ])
  })

  it('keeps ordinary text of every script untouched', () => {
    const label = 'שירות תשלומים · 支付服务 · “quotes” <b>&amp;</b> \\ / 😀\n\tsecond line'
    const input = full()
    at(input, 'nodes', 'n_a').label = label
    const { doc, warnings } = expectSound(input)
    expect(warnings).toEqual([])
    expect(doc.nodes.n_a.label).toBe(label)
  })
})

describe('parseDocument only lets embedded pictures through', () => {
  function image(src: unknown) {
    const input = full()
    at(input, 'nodes', 'n_a').imageSrc = src
    const result = expectSound(input)
    return { src: result.doc.nodes.n_a.imageSrc, warnings: result.warnings }
  }

  it.each([
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
    'data:image/webp;base64,UklGRg==',
    'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    'data:image/svg+xml;base64,PHN2Zy8+',
    'data:image/svg+xml;charset=utf-8;base64,PHN2Zy8+',
    'DATA:IMAGE/PNG;BASE64,iVBORw0KGgo=',
  ])('keeps %s', (src) => {
    expect(image(src)).toEqual({ src, warnings: [] })
  })

  it.each([
    ['a remote picture', 'https://example.com/logo.png'],
    ['a protocol-relative URL', '//example.com/logo.png'],
    ['a script URL', 'javascript:alert(1)'],
    ['a local file', 'file:///etc/passwd'],
    ['a blob URL', 'blob:https://example.com/3f1c'],
    ['a page pretending to be a picture', 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='],
    ['a data URL that is not base64', 'data:image/svg+xml,<svg onload="alert(1)"/>'],
    ['a data URL with utf8 text', 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['a payload that breaks out of an attribute', 'data:image/png;base64,AAAA" onerror="alert(1)'],
    ['a payload with markup after it', 'data:image/png;base64,AAAA<script>alert(1)</script>'],
    ['a payload with a line break', 'data:image/png;base64,AAAA\nBBBB'],
    ['an empty payload', 'data:image/png;base64,'],
    ['a header with no payload separator', 'data:image/png;base64'],
    ['no type at all', 'data:;base64,AAAA'],
    ['leading whitespace', ' data:image/png;base64,AAAA'],
    ['a number', 12345],
    ['an object', { src: 'data:image/png;base64,AAAA' }],
    ['an empty string', ''],
  ])('drops %s', (_what, src) => {
    expect(image(src)).toEqual({
      src: undefined,
      warnings: ['Shape "n_a": "imageSrc" was not an embedded picture (a base64 "data:image/…" URL); ignored.'],
    })
  })

  it('checks a large picture quickly', () => {
    const big = `data:image/png;base64,${'A'.repeat(8_000_000)}`
    const started = performance.now()
    expect(image(big).src).toBe(big)
    expect(image(`${big}"`).src).toBeUndefined()
    // By the clock: the letters are read by a pattern inside the engine of the language, where a test cannot count.
    // Generous: the point is that it is nowhere near quadratic, on any machine.
    expect(performance.now() - started).toBeLessThan(5000)
  })
})

describe('parseDocument reads the colour of the text of a connector and of the plate under it', () => {
  const FIELDS = ['textColor', 'textBackground'] as const
  /** The complete fixture read with these two values on its first connector; undefined takes the property away. */
  function read(textColor: unknown, textBackground: unknown) {
    const input = full()
    const style = at(input, 'edges', 'e_ab', 'style')
    for (const [key, value] of [['textColor', textColor], ['textBackground', textBackground]] as const) {
      if (value === undefined) delete style[key]
      else style[key] = value
    }
    const { doc, warnings } = expectSound(input)
    return { doc, warnings, style: doc.edges.e_ab.style }
  }

  it('keeps both as they are written, writes them after the size of the text, and the file read again gives the same file', () => {
    const { doc, warnings, style } = read('#AbC', '#102030')
    expect([style.textColor, style.textBackground, warnings]).toEqual(['#AbC', '#102030', []])
    const file = serializeDocument(doc)
    expect(file).toMatch(/"fontSize":\s*18,\s*"textColor":\s*"#AbC",\s*"textBackground":\s*"#102030",\s*"glow":\s*0\.7,\s*"colorDrawn"/)
    expect(serializeDocument(expectSound(JSON.parse(file)).doc)).toBe(file)
  })

  it('takes the spaces around a colour off and says so', () => {
    const { style, warnings } = read(' #e5383b ', undefined)
    expect(style.textColor).toBe('#e5383b')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('"style.textColor" had spaces around it, which were removed.')
  })

  it('a connector that says neither has neither property, in memory and in the file, and its file read again gives the same file', () => {
    const { doc, style, warnings } = read(undefined, undefined)
    expect(FIELDS.filter((key) => key in style)).toEqual([])
    expect(warnings).toEqual([])
    const file = serializeDocument(doc)
    expect(FIELDS.filter((key) => key in at(JSON.parse(file), 'edges', 'e_ab', 'style'))).toEqual([])
    expect(serializeDocument(expectSound(JSON.parse(file)).doc)).toBe(file)
  })

  /** A colour, then a line break, markup, a mark that turns the line and a mark of no width. */
  const HOSTILE = String.fromCodePoint(0x23, 0x66, 0x66, 0x66, 0x0a, 0x3c, 0x62, 0x3e, 0x202e, 0x200b)
  /** The value is left out of this one of the two and said in one short note without its marks; the connector reads as one that says neither. */
  function leftOutAndSaid(key: (typeof FIELDS)[number], value: unknown): void {
    const neither = read(undefined, undefined).style
    const { style, warnings } = key === 'textColor' ? read(value, undefined) : read(undefined, value)
    expect(style).toEqual(neither)
    expect(FIELDS.filter((field) => field in style)).toEqual([])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain(`"style.${key}"`)
    expect(warnings[0]).toMatch(/ignored\.$/)
    expect(warnings[0].length).toBeLessThan(200)
    expect(/[\n\u202e\u200b]/.test(warnings[0])).toBe(false)
  }

  it.each([
    ['a colour by its name', 'red'],
    ['the word auto', 'auto'],
    ['a number', 7],
    ['a colour of five digits', '#12345'],
    ['a list', ['#ffffff']],
    ['a text of 300 letters', 'a'.repeat(300)],
    ['a text with a line break, markup and marks that are not seen', HOSTILE],
  ])('%s is left out of each of the two and said, short and without its marks, and the connector reads as one that says neither', (_, value) => {
    for (const key of FIELDS) leftOutAndSaid(key, value)
  })

  it('the word none is left out of the colour of the text and said: the text takes a colour alone', () => {
    leftOutAndSaid('textColor', NO_TEXT_PLATE)
    leftOutAndSaid('textColor', 'none')
  })

  it('the word none where the colour of the plate stands, as an earlier form wrote it, is read as the word for no plate with no note, and is written under the property of that word alone', () => {
    const { doc, warnings, style } = read('#AbC', 'none')
    expect([style.textColor, style.textBackground, style.textPlate, warnings]).toEqual(['#AbC', undefined, NO_TEXT_PLATE, []])
    const file = serializeDocument(doc)
    expect(file).toMatch(/"fontSize":\s*18,\s*"textColor":\s*"#AbC",\s*"glow":\s*0\.7,\s*"colorDrawn"/)
    expect(at(JSON.parse(file), 'edges', 'e_ab', 'style')).toMatchObject({ textPlate: 'none' })
    expect(serializeDocument(expectSound(JSON.parse(file)).doc)).toBe(file)
  })

  it.each([
    ['the word with a capital', 'None'],
    ['the word in capitals', 'NONE'],
    ['the word after a blank', ' none'],
    ['the word before a blank', 'none '],
    ['the word between blanks', ' none '],
    ['the word before a line break', 'none' + String.fromCodePoint(0x0a)],
    ['the word after a mark of no width', String.fromCodePoint(0x200b) + 'none'],
    ['the word twice', 'nonenone'],
    ['the word in a list', ['none']],
    ['an object that names the word', { none: true }],
    ['the word no', 'no'],
    ['the word transparent', 'transparent'],
    ['nothing written between the quotes', ''],
    ['false', false],
  ])('%s where the colour of the plate stands is no colour and not the word of the earlier form: it is left out and said, short and without its marks', (_, value) => {
    leftOutAndSaid('textBackground', value)
  })

  it('a file of today reads and is written to the same bytes: the complete fixture says a colour for the plate and keeps it', () => {
    const file = serializeDocument(expectSound(full()).doc)
    expect(at(JSON.parse(file), 'edges', 'e_ab', 'style').textBackground).toBe('#3a2a08')
    expect(serializeDocument(expectSound(JSON.parse(file)).doc)).toBe(file)
  })
})

describe('parseDocument reads the word that says whether a plate is drawn under the text of a connector', () => {
  /** The styles of the three connectors of a made-up file: two of the drawing and one of a diagram inside a shape. */
  function three(input: ReturnType<typeof full>) {
    const second = structuredClone(at(input, 'edges', 'e_ab'))
    at(input, 'edges').e_second = Object.assign(second, { id: 'e_second' })
    const inner = Object.values(at(input, 'diagrams')).flatMap((diagram) => Object.values(at(diagram, 'edges')))
    expect(inner).toHaveLength(1)
    return [at(input, 'edges', 'e_ab', 'style'), at(second, 'style'), at(inner[0], 'style')]
  }
  /** The file read with this written on each of its three connectors; `undefined` takes a property away. */
  function read(written: Record<string, unknown>) {
    const input = full()
    for (const style of three(input)) {
      for (const [key, value] of Object.entries(written)) {
        if (value === undefined) delete style[key]
        else style[key] = value
      }
    }
    const parsed = expectSound(input)
    const inner = Object.values(parsed.doc.diagrams ?? {}).flatMap((diagram) => Object.values(diagram.edges))
    const connectors = [parsed.doc.edges.e_ab, parsed.doc.edges.e_second, ...inner]
    const file = serializeDocument(parsed.doc)
    return { ...parsed, connectors, styles: connectors.map((edge) => edge.style), file, noPlate: connectors.map((edge) => edgeTextColors(edge, '#ffffff').noPlate ?? false) }
  }
  const count = (text: string, part: RegExp): number => text.match(part)?.length ?? 0
  const WORD = /"textPlate":\s*"none"/g
  const EARLIER = /"textBackground":\s*"none"/g
  const YES = [true, true, true]
  const NO = [false, false, false]

  it('the word none opens with no note and no repair, no plate is answered, and the file saved and read again is the same file', () => {
    const { warnings, repairs, styles, noPlate, file } = read({ textPlate: 'none', textBackground: undefined })
    expect([warnings, repairs, noPlate]).toEqual([[], 0, YES])
    expect(styles.map((style) => [style.textPlate, 'textBackground' in style])).toEqual([['none', false], ['none', false], ['none', false]])
    expect(count(file, WORD)).toBe(3)
    const again = expectSound(JSON.parse(file))
    expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, file])
  })

  it('a file of the earlier form opens with no note and no repair, answers no plate, and is saved with the word three times and the earlier form never', () => {
    const { warnings, repairs, noPlate, file } = read({ textPlate: undefined, textBackground: 'none' })
    expect([warnings, repairs, noPlate]).toEqual([[], 0, YES])
    expect([count(file, WORD), count(file, EARLIER)]).toEqual([3, 0])
    const again = expectSound(JSON.parse(file))
    expect([again.warnings, again.repairs, serializeDocument(again.doc)]).toEqual([[], 0, file])
  })

  it('the word is written last in the style, after the word for a moving line', () => {
    expect(read({ textPlate: 'none' }).file).toMatch(/"animate":\s*"march",\s*"textPlate":\s*"none"\s*\}/)
  })

  it('the word beside a colour of the plate keeps both through a save, and no plate is answered', () => {
    const { warnings, repairs, styles, noPlate, file } = read({ textPlate: 'none', textBackground: '#224466' })
    expect([warnings, repairs, noPlate]).toEqual([[], 0, YES])
    expect(styles.map((style) => [style.textBackground, style.textPlate])).toEqual(Array(3).fill(['#224466', 'none']))
    expect(expectSound(JSON.parse(file)).doc.edges.e_ab.style).toMatchObject({ textBackground: '#224466', textPlate: 'none' })
  })

  it('where both forms stand, the word of its own property holds', () => {
    const { warnings, styles, noPlate } = read({ textPlate: 'drawn', textBackground: 'none' })
    expect([warnings, noPlate]).toEqual([[], NO])
    expect(styles.map((style) => [style.textPlate, 'textBackground' in style])).toEqual(Array(3).fill(['drawn', false]))
  })

  it.each(['drawn', 'None', 'NONE', 'soft-2', 'a'.repeat(40)])('the short plain word %s is kept as written with no note, answers a plate and is written again', (word) => {
    const { warnings, repairs, styles, noPlate, file } = read({ textPlate: word, textBackground: undefined })
    expect([warnings, repairs, noPlate]).toEqual([[], 0, NO])
    expect(styles.map((style) => style.textPlate)).toEqual([word, word, word])
    expect(at(JSON.parse(file), 'edges', 'e_ab', 'style').textPlate).toBe(word)
  })

  /** The word, then a mark of no width and a mark that turns the line. */
  const HIDDEN = 'none' + String.fromCodePoint(0x200b, 0x202e)
  it.each([
    ['a blank before the word', ' none'],
    ['a blank after the word', 'none '],
    ['a number', 7],
    ['true', true],
    ['false', false],
    ['a list', ['none']],
    ['an object', { none: true }],
    ['a word of 41 letters', 'a'.repeat(41)],
    ['nothing between the quotes', ''],
    ['the word with marks that are not seen', HIDDEN],
  ])('%s is left out with one note for each connector, under 200 letters, that names the word none and holds no hidden mark', (_, value) => {
    const { warnings, repairs, styles, noPlate } = read({ textPlate: value, textBackground: undefined })
    expect([warnings.length, repairs, noPlate]).toEqual([3, 3, NO])
    expect(styles.filter((style) => 'textPlate' in style)).toEqual([])
    for (const warning of warnings) {
      expect(warning).toContain('"style.textPlate"')
      expect(warning).toMatch(/not a word for the plate under a text like "none"; ignored\.$/)
      expect(warning.length).toBeLessThan(200)
      expect(/[\u200b\u202e]/.test(warning)).toBe(false)
    }
  })

  it('a word that is left out beside the earlier form leaves the earlier form read: no plate, and one note for the word', () => {
    const { warnings, styles, noPlate } = read({ textPlate: 7, textBackground: 'none' })
    expect([warnings.length, noPlate]).toEqual([3, YES])
    expect(styles.map((style) => style.textPlate)).toEqual(['none', 'none', 'none'])
  })
})
