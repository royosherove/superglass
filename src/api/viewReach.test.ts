import { describe, expect, it } from 'vitest'
import { factoryDoc } from '../factory/engine/testkit'
import { lineWithReviewer } from '../factory/engine/testcases'
import type { ArchDocument } from '../model/types'
import { describeView, MAX_CAMERA_FLIGHTS, MAX_ORBIT_STEPS, TOO_MANY_CAMERA_FLIGHTS, PAN_WAYS, DID, didSomething, droppedSaid, HAND_SAID, HAND_WAIT_MS, HELD_PRESENTING, personNowSees, HELD_FOR_TALK_SAID, readViewState, refusedBecause, REPORT_WAIT_MS, resolveUiActions, SETTLE_MS, toldBack, UI_ACTION_TYPES, UiActionError, ZOOM_PERCENT } from './view'

/**
 * The fields an agent zooms, steps sideways, goes to a layer and hides a layer with (of the actions `view` and
 * `focusLayers`, which were there), as the server reads them; and what a page says of its camera, its window,
 * the layers set aside and the person's hand, in words.
 */

/** "A line with a reviewer" (the engine's fixture), with a second layer above its own. One document for every case: its ids are made anew each time it is built. */
const DOC: ArchDocument = (() => {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  doc.layers = [doc.layers[0], { ...doc.layers[0], id: 'l_people', name: 'People and surfaces' }]
  return doc
})()
const reference = (): ArchDocument => DOC

const resolved = (action: unknown): unknown => resolveUiActions(reference(), [action])[0]

function refused(action: unknown): string {
  try {
    resolveUiActions(reference(), [action])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

describe('view: zoom, a step sideways, a layer as an area, the zoom kept', () => {
  it('takes one step in or out, or a percent within what the status bar can show', () => {
    expect(resolved({ type: 'view', zoom: 'in' })).toEqual({ type: 'view', zoom: 'in' })
    expect(resolved({ type: 'view', zoom: 'out' })).toEqual({ type: 'view', zoom: 'out' })
    expect(resolved({ type: 'view', zoom: 100 })).toEqual({ type: 'view', zoom: 100 })
    expect(resolved({ type: 'view', zoom: ZOOM_PERCENT.least })).toEqual({ type: 'view', zoom: 5 })
    expect(resolved({ type: 'view', zoom: ZOOM_PERCENT.most })).toEqual({ type: 'view', zoom: 800 })
  })

  it('refuses a zoom out of range, or in other words, with the range', () => {
    for (const zoom of [9000, 4, 0, -100, 'closer', '100', null]) {
      expect(refused({ type: 'view', zoom }), String(zoom)).toMatch(/"zoom" must be "in" or "out" \(one step, as the person's key\) or a percent from 5 to 800 \(what the status bar shows\), not /)
    }
  })

  it('takes one of the four ways for a step sideways, and names them when it is another', () => {
    expect(resolved({ type: 'view', pan: 'left' })).toEqual({ type: 'view', pan: 'left' })
    expect(refused({ type: 'view', pan: 'north' })).toMatch(/"pan" .* must be one of "left", "right", "up", "down", not "north"/)
  })

  it('takes one of the four ways for a step round, and names them when it is another', () => {
    expect(resolved({ type: 'view', orbit: 'left' })).toEqual({ type: 'view', orbit: 'left' })
    expect(refused({ type: 'view', orbit: 'north' })).toContain('"orbit" (one step round the 3D view, as the person\'s key) must be one of "left", "right", "up", "down", not "north".')
    for (const orbit of [15, true, null, ['left']]) expect(refused({ type: 'view', orbit }), String(orbit)).toMatch(/"orbit" .* must be one of/)
  })

  it('takes perspective or orthographic for the projection, and names the two when it is another', () => {
    expect(resolved({ type: 'view', projection: 'orthographic' })).toEqual({ type: 'view', projection: 'orthographic' })
    expect(resolved({ type: 'view', mode: '3d', projection: 'perspective' })).toEqual({ type: 'view', mode: '3d', projection: 'perspective' })
    expect(refused({ type: 'view', projection: 'flat' })).toContain('"projection" must be "perspective" or "orthographic" (the 3D view without perspective), not "flat".')
  })

  it('says a step round or a projection that is none back cut, on one line', () => {
    const sent = `${'a'.repeat(500)}${String.fromCodePoint(10)}left${String.fromCodePoint(0x202e)}`
    for (const word of ['orbit', 'projection']) {
      const said = refused({ type: 'view', [word]: sent })
      expect(said, word).not.toMatch(/[\n\u202e]/)
      expect(said.length, word).toBeLessThan(400)
    }
  })

  it('takes four steps round in one request and refuses the fifth with the way to a far turn, before any is sent on', () => {
    const steps = (count: number): unknown[] => Array.from({ length: count }, (_, at) => ({ type: 'view', orbit: PAN_WAYS[at % PAN_WAYS.length] }))
    expect(MAX_ORBIT_STEPS).toBe(4)
    expect(resolveUiActions(reference(), steps(MAX_ORBIT_STEPS))).toHaveLength(MAX_ORBIT_STEPS)
    // Other actions between the steps do not count, and a step with more in its action counts once.
    expect(resolveUiActions(reference(), [{ type: 'view', zoom: 'in' }, ...steps(3), { type: 'view', pan: 'left' }, { type: 'view', mode: '3d', orbit: 'up', projection: 'orthographic' }])).toHaveLength(6)
    const fifth = 'actions[4] (view): "orbit" is one step round, and one request holds 4 of them at the most: for a far turn send a viewpoint ("preset": "iso", "top", "front" or "side") or a saved view ("saved").'
    expect(() => resolveUiActions(reference(), steps(5))).toThrow(new UiActionError(4, fifth))
    expect(() => resolveUiActions(reference(), steps(50))).toThrow(new UiActionError(4, fifth))
    expect(() => resolveUiActions(reference(), [{ type: 'view', pan: 'left' }, ...steps(5)])).toThrow(/^actions\[5\] \(view\): "orbit" is one step round/)
  })

  it('takes four flights of the camera in one request, a pose and a saved view counted together, and refuses the fifth before any is sent on', () => {
    const pose = { position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }
    const doc: ArchDocument = { ...reference(), views: [{ id: 'v_1', name: 'Overview', pose: { position: [0, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }] }
    const flights = (count: number): unknown[] => Array.from({ length: count }, (_, at) => (at % 2 === 0 ? { type: 'view', pose } : { type: 'view', saved: 'v_1' }))
    expect(MAX_CAMERA_FLIGHTS).toBe(4)
    expect(resolveUiActions(doc, flights(MAX_CAMERA_FLIGHTS))).toHaveLength(MAX_CAMERA_FLIGHTS)
    // Other actions between the flights do not count.
    expect(resolveUiActions(doc, [{ type: 'view', zoom: 'in' }, ...flights(4), { type: 'view', pan: 'left' }])).toHaveLength(6)
    expect(() => resolveUiActions(doc, flights(5))).toThrow(new UiActionError(4, `actions[4] (view): ${TOO_MANY_CAMERA_FLIGHTS}`))
    expect(TOO_MANY_CAMERA_FLIGHTS).toBe('One request flies the camera to 4 places at the most, a "pose" and a "saved" view counted together, so nothing was changed. Send the others in a next request, after this one is answered.')
  })

  it('names a field that an action does not take as every text that was sent: cut, on one line, in letters alone', () => {
    const marks = [0x202e, 0x9b, 0x0a, 0x200b].map((code) => String.fromCodePoint(code))
    for (const type of ['view', 'select', 'toast']) {
      const said = refused({ type, [`tilt${marks.join('')}`]: 1 })
      expect(said, type).toContain('unknown field "tilt\\u202e')
      for (const mark of marks) expect(said, type).not.toContain(mark)
      expect(refused({ type, ['x'.repeat(100_000)]: 1 }).length, type).toBeLessThan(600)
    }
    expect(refused({ type: 'view', tilt: 3 })).toContain('unknown field "tilt". Fields here: "mode", ')
  })

  it('refuses a step round or a projection with the flat view, and beside a saved view', () => {
    expect(refused({ type: 'view', mode: '2d', orbit: 'left' })).toContain('"orbit" is of the 3D view: send "mode": "3d" with it, not "2d".')
    expect(refused({ type: 'view', mode: '2d', projection: 'orthographic' })).toContain('"projection" is of the 3D view: send "mode": "3d" with it, not "2d".')
    const doc: ArchDocument = { ...reference(), views: [{ id: 'v_1', name: 'Overview', pose: { position: [0, 10, 10], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }] }
    for (const more of [{ orbit: 'left' }, { projection: 'orthographic' }]) {
      expect(() => resolveUiActions(doc, [{ type: 'view', saved: 'Overview', ...more }])).toThrow(/"saved" goes to a saved view as it was saved/)
    }
  })

  it('takes layers by name or by id, as ids, alone or with shapes to frame', () => {
    const [layer] = reference().layers
    expect(resolved({ type: 'view', layers: [layer.name] })).toEqual({ type: 'view', layers: [layer.id] })
    expect(resolved({ type: 'view', layers: [layer.id, 'people and SURFACES'] })).toEqual({ type: 'view', layers: [layer.id, 'l_people'] })
    expect(resolved({ type: 'view', fit: ['reviewer'], layers: ['l_people'] })).toEqual({ type: 'view', fit: ['reviewer'], layers: ['l_people'] })
  })

  it('refuses a layer that is not there with the layers that are, an empty list, and layers beside "all" or "selection"', () => {
    expect(refused({ type: 'view', layers: ['Nowhere'] })).toMatch(/"layers": "Nowhere" is not the id or the name of a layer in the diagram\. Layers there, top first: "People and surfaces" \(l_people\)/)
    expect(refused({ type: 'view', layers: [] })).toMatch(/"layers" is empty/)
    expect(refused({ type: 'view', layers: ['l_people'], fit: 'all' })).toMatch(/not with "fit": "all"/)
  })

  it('keeps the zoom for shapes or layers that are named, and for nothing else', () => {
    expect(resolved({ type: 'view', fit: ['reviewer'], keepZoom: true })).toEqual({ type: 'view', fit: ['reviewer'], keepZoom: true })
    expect(resolved({ type: 'view', layers: ['l_people'], keepZoom: true })).toEqual({ type: 'view', layers: ['l_people'], keepZoom: true })
    expect(resolved({ type: 'view', fit: ['reviewer'], keepZoom: false })).toEqual({ type: 'view', fit: ['reviewer'] })
    expect(refused({ type: 'view', fit: 'all', keepZoom: true })).toMatch(/"keepZoom" needs what to bring into the window/)
    expect(refused({ type: 'view', fit: ['reviewer'], keepZoom: true, zoom: 100 })).toMatch(/either "keepZoom" .* or "zoom", not both/)
    expect(refused({ type: 'view', fit: ['reviewer'], keepZoom: 'yes' })).toMatch(/"keepZoom" must be true/)
  })

  it('names every field in its refusal of an unknown one, and of an action with none', () => {
    expect(refused({ type: 'view', tilt: 3 })).toContain('unknown field "tilt". Fields here: "mode", "preset", "fit", "layers", "keepZoom", "saved", "pose", "zoom", "pan", "orbit", "projection", "phase", "theme", "waits", "spotlight", "moving", "evenPresenting".')
    expect(refused({ type: 'view' })).toContain('give at least one of "mode", "preset", "fit", "layers", "saved", "pose", "zoom", "pan", "orbit", "projection" and "phase".')
  })
})

describe('focusLayers: a layer set aside with nothing saved', () => {
  it('takes "hide" alone, and then says nothing of the focus', () => {
    expect(resolved({ type: 'focusLayers', hide: ['People and surfaces'] })).toEqual({ type: 'focusLayers', hide: ['l_people'] })
    expect(resolved({ type: 'focusLayers', hide: [] })).toEqual({ type: 'focusLayers', hide: [] })
  })

  it('takes both, and with "layers" alone is the action it was', () => {
    const [layer] = reference().layers
    expect(resolved({ type: 'focusLayers', layers: [layer.id], hide: ['l_people'] })).toEqual({ type: 'focusLayers', layers: [layer.id], hide: ['l_people'] })
    expect(resolved({ type: 'focusLayers', layers: [] })).toEqual({ type: 'focusLayers', layers: [] })
    expect(refused({ type: 'focusLayers' })).toMatch(/"layers" must be a list of layer names or ids \(an empty list turns focus off\)/)
  })

  it('refuses a layer to hide that is not there, and names the three fields', () => {
    expect(refused({ type: 'focusLayers', hide: ['Nowhere'] })).toMatch(/"hide": "Nowhere" is not the id or the name of a layer/)
    expect(refused({ type: 'focusLayers', hide: 'People and surfaces' })).toMatch(/"hide" must be a list of layer names or ids \(an empty list ends the hiding\)/)
    expect(refused({ type: 'focusLayers', layers: [], dim: true })).toContain('Fields here: "layers", "hide", "show", "cut", "evenPresenting".')
  })

  it('takes "show" alone or beside "hide", by name or id, and then says nothing of the focus', () => {
    const [layer] = reference().layers
    expect(resolved({ type: 'focusLayers', show: ['people and surfaces', 'l_people'] })).toEqual({ type: 'focusLayers', show: ['l_people'] })
    expect(resolved({ type: 'focusLayers', hide: [layer.name], show: ['l_people'], evenPresenting: true })).toEqual({ type: 'focusLayers', hide: [layer.id], show: ['l_people'], evenPresenting: true })
    expect(resolved({ type: 'focusLayers', layers: [], show: ['l_people'] })).toEqual({ type: 'focusLayers', layers: [], show: ['l_people'] })
  })

  it('refuses a layer to show that is not there with the layers that are, and a "show" that is no list or too long a list', () => {
    expect(refused({ type: 'focusLayers', show: ['Nowhere'] })).toMatch(/"show": "Nowhere" is not the id or the name of a layer in the diagram\. Layers there, top first: "People and surfaces" \(l_people\)/)
    expect(refused({ type: 'focusLayers', show: 'People and surfaces' })).toMatch(/"show" must be a list of layer names or ids \(name the layers to bring back\), not "People and surfaces"/)
    expect(refused({ type: 'focusLayers', show: Array.from({ length: 5001 }, () => 'l_people') })).toMatch(/"show" must be a list of layer names or ids/)
  })

  it('refuses an empty "show" with what to send, and a layer that one action both hides and shows, by its name', () => {
    expect(refused({ type: 'focusLayers', show: [] })).toContain('"show" is empty: name the layers to bring back, or use { "type": "showAll" } to bring every layer back.')
    expect(refused({ type: 'focusLayers', hide: ['l_people'], show: ['People and surfaces'] })).toContain('"hide" and "show" both name the layer "People and surfaces": one action hides a layer or brings it back, not both.')
  })
})

describe('view: a saved view on the person’s screen', () => {
  const kept = (): ArchDocument => ({ ...reference(), views: [{ id: 'v1', name: 'Overview', pose: { position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 } }] })
  const say = (action: unknown): string => {
    try {
      resolveUiActions(kept(), [action])
    } catch (error) {
      return error instanceof UiActionError ? error.message : String(error)
    }
    return ''
  }

  it('is named by its name or its id and relayed by its id, alone or with a zoom', () => {
    expect(resolveUiActions(kept(), [{ type: 'view', saved: 'overview' }])).toEqual([{ type: 'view', saved: 'v1' }])
    expect(resolveUiActions(kept(), [{ type: 'view', saved: 'v1', zoom: 'in' }])).toEqual([{ type: 'view', saved: 'v1', zoom: 'in' }])
  })

  it('is refused with the saved views that are there, or that there is none, and with a framing of its own', () => {
    expect(say({ type: 'view', saved: 'Close-up' })).toContain('"saved": "Close-up" is not the name or the id of a saved view in the diagram. Saved views there: "Overview" (v1).')
    expect(refused({ type: 'view', saved: 'Overview' })).toContain('It has no saved views: the operation saveView makes one.')
    expect(say({ type: 'view', saved: 'Overview', fit: 'all' })).toContain('"saved" goes to a saved view as it was saved')
  })
})

describe('evenPresenting: an action that is obeyed although the person presents', () => {
  it('is taken on the actions that change the person’s view, and passed on only when true', () => {
    expect(resolved({ type: 'view', mode: '3d', evenPresenting: true })).toEqual({ type: 'view', mode: '3d', evenPresenting: true })
    expect(resolved({ type: 'view', mode: '3d', evenPresenting: false })).toEqual({ type: 'view', mode: '3d' })
    expect(resolved({ type: 'select', shapes: [], evenPresenting: true })).toEqual({ type: 'select', shapes: [], connectors: [], evenPresenting: true })
    expect(resolved({ type: 'focusLayers', layers: [], evenPresenting: true })).toEqual({ type: 'focusLayers', layers: [], evenPresenting: true })
  })

  it('is refused where it means nothing, as anything but true or false, and alone on a view', () => {
    expect(refused({ type: 'showAll', evenPresenting: true })).toMatch(/unknown field "evenPresenting"/)
    expect(refused({ type: 'toast', message: 'Hello', evenPresenting: true })).toMatch(/unknown field "evenPresenting"/)
    expect(refused({ type: 'view', mode: '3d', evenPresenting: 'yes' })).toMatch(/"evenPresenting" must be true \(do it although the person is presenting\) or false, not "yes"/)
    expect(refused({ type: 'view', evenPresenting: true })).toMatch(/give at least one of/)
  })

  it('a list held back whole is said by its one sentence; one held back in part says which', () => {
    expect(HELD_PRESENTING).toBe('held back: The person is presenting: their view was left alone. Use show_scenario to drive the talk.')
    expect(droppedSaid({ did: [HELD_PRESENTING, HELD_PRESENTING] })).toBe(HELD_FOR_TALK_SAID)
    expect(droppedSaid({ did: ['done', HELD_PRESENTING] })).toBeNull()
    expect(toldBack({ did: ['done', HELD_PRESENTING] })).toBe(`What became of it: done; ${HELD_PRESENTING}`)
  })

  it('a word did something where it begins with done or with waited then done, whatever follows it; every other word did nothing', () => {
    for (const word of [DID.done, DID.waited, `${DID.done}; left out: "Archive" has no shapes`, `${DID.waited} (waited behind an earlier request)`]) expect(didSomething(word), word).toBe(true)
    for (const word of [DID.nothing, refusedBecause('No presentation runs on this tab.'), `${DID.busy}. Try again.`, HELD_PRESENTING, 'dropped: that diagram cannot be shown here', '']) expect(didSomething(word), word).toBe(false)
  })
})

describe('the surface is the one that was', () => {
  it('has fifteen action types, and the server’s wait is the sum of the page’s two and a margin', () => {
    expect(UI_ACTION_TYPES).toEqual(['select', 'showOnly', 'showAll', 'focusLayers', 'raiseLayer', 'view', 'openDiagram', 'closeDiagram', 'openDrawing', 'open', 'toast', 'factory', 'playback', 'breakpoint', 'flow', 'record'])
    expect(REPORT_WAIT_MS).toBe(HAND_WAIT_MS + SETTLE_MS + 700)
  })
})

describe('what a page says of its camera, its window, the layers set aside and the hand', () => {
  const said = { viewMode: '3d', zoom: 85.4, viewpoint: 'iso', camera: { position: [400, 300, 900], target: [400, -240, 0], projection: 'perspective', zoom: 1 }, hiddenHere: ['l_people'], inWindow: { shapes: 2, of: 4, ids: ['reviewer', 'agent'] }, hand: 'typing', seen: true }

  it('is read field by field, and anything that is not as expected is left out', () => {
    const view = readViewState(said)
    expect(view).toMatchObject({ zoom: 85, viewpoint: 'iso', camera: said.camera, hiddenHere: ['l_people'], inWindow: said.inWindow, hand: 'typing', seen: true })
    const odd = readViewState({ zoom: 'near', viewpoint: 'below', camera: { position: [1, 2], target: [0, 0, 0], zoom: 1 }, hiddenHere: 'l1', inWindow: { shapes: 2 }, hand: 'waving', seen: 'yes' })
    for (const field of ['zoom', 'viewpoint', 'camera', 'hiddenHere', 'inWindow', 'hand', 'seen']) expect(odd, field).not.toHaveProperty(field)
  })

  it('a report of a page of a build before these reads, and is said, as it was', () => {
    const older = readViewState({ viewMode: '2d' })
    for (const field of ['zoom', 'viewpoint', 'camera', 'hiddenHere', 'inWindow', 'hand', 'seen']) expect(older, field).not.toHaveProperty(field)
    expect(describeView(older, reference())).not.toMatch(/Zoom|In the window|Hidden here|The person is|does not have the keyboard/)
  })

  it('is said in lines a model reads, with names beside the ids', () => {
    const text = describeView(readViewState(said), reference())
    expect(text).toContain('Zoom 85 %, from iso.')
    expect(text).toMatch(/In the window: 2 of 4 shapes: reviewer "[^"]+", agent "[^"]+"\./)
    expect(text).toContain('Hidden here, not saved: "People and surfaces" (l_people). { "type": "showAll" } brings them back.')
    expect(text).toContain('The person is typing: a view command waits for their hand.')
  })

  it('says who turned a view that is at none of the four viewpoints: an agent where the page says so, else the person by hand', () => {
    const page = { viewMode: '3d', zoom: 40, viewpoint: 'free', seen: true }
    expect(personNowSees(readViewState({ ...page, turnedBy: 'agent' }))).toContain('the 3D view, turned by an agent, at 40 %')
    expect(personNowSees(readViewState(page))).toContain('the 3D view, turned by hand, at 40 %')
    expect(describeView(readViewState({ ...page, turnedBy: 'agent' }), reference())).toContain('Zoom 40 %, turned by an agent.')
    expect(describeView(readViewState(page), reference())).toContain('Zoom 40 %, turned by hand.')
    // Any other word of a page, and the word beside one of the four viewpoints, is not passed on.
    expect(readViewState({ ...page, turnedBy: 'the person' }).turnedBy).toBeUndefined()
    expect(readViewState({ ...page, viewpoint: 'iso', turnedBy: 'agent' }).turnedBy).toBeUndefined()
  })

  it('says nothing of a free hand, and of a page without the keyboard only what is known of it', () => {
    const text = describeView(readViewState({ ...said, hand: 'free', seen: false, hiddenHere: [] }), reference())
    expect(text).not.toMatch(/The person is|Hidden here/)
    expect(text).toContain('This page does not have the keyboard: the person may be at another window.')
    expect(text).not.toMatch(/behind another window|Nobody is looking/)
    expect(HAND_SAID).toEqual(['free', 'dragging', 'typing', 'turning the view', 'in a dialog', 'playing a recording', 'saving a recording'])
  })

  it('says of a take that holds the stage that a recording plays or is saved, never that the person drags', () => {
    const lines = (['playing a recording', 'saving a recording', 'dragging'] as const).map((hand) => describeView(readViewState({ ...said, hand }), reference()).split('\n').find((line) => line.includes('a view command waits')))
    expect(lines).toEqual([
      'A recording plays on the stage: a view command waits until it ends, and the record command "stop" ends it.',
      'A recording on the stage is being saved as a film: a view command waits until it ends, and the record command "stop" ends it.',
      'The person is dragging: a view command waits for their hand.',
    ])
  })

  it('is the one sentence a view command ends with, by every door', () => {
    expect(personNowSees(readViewState(said), reference())).toBe('The person now sees: the 3D view, from iso, at 85 %, 2 of 4 shapes in the window. Hidden here, not saved: "People and surfaces".')
    expect(personNowSees(readViewState({ viewMode: '2d', zoom: 100, inWindow: { shapes: 1, of: 1 } }))).toBe('The person now sees: the 2D view (flat, from above), at 100 %, 1 of 1 shape in the window.')
    expect(personNowSees(readViewState({ viewMode: '3d', zoom: 40, viewpoint: 'free', seen: false }))).toBe('The person now sees: the 3D view, turned by hand, at 40 %. That page does not have the keyboard: the person may be at another window.')
    expect(personNowSees(readViewState({ viewMode: '3d' }))).toBe('The person now sees: the 3D view.')
  })
})

describe('what a list of view actions is refused for, each in its own sentence', () => {
  it('an action that is no object', () => {
    expect(refused('select')).toBe('actions[0]: an action is an object like { "type": "select", "shapes": ["n1"] }, not "select".')
    expect(refused(null)).toBe('actions[0]: an action is an object like { "type": "select", "shapes": ["n1"] }, not null.')
    expect(refused(7)).toBe('actions[0]: an action is an object like { "type": "select", "shapes": ["n1"] }, not 7.')
  })

  it('select: "connectors" that is no list of texts', () => {
    expect(refused({ type: 'select', connectors: 'c1' })).toBe('actions[0] (select): "connectors" must be a list of connector ids, not "c1".')
    expect(refused({ type: 'select', connectors: [7] })).toBe('actions[0] (select): "connectors" must be a list of connector ids, not a list.')
  })

  it('select: a connector that the diagram on the stage does not hold', () => {
    expect(refused({ type: 'select', connectors: ['nope'] })).toBe('actions[0] (select): "connectors": "nope" is not the id of a connector in the diagram.')
    expect(refused({ type: 'select', connectors: ['constructor'] })).toBe('actions[0] (select): "connectors": "constructor" is not the id of a connector in the diagram.')
  })

  it('view: a "preset" that is none of the four', () => {
    expect(refused({ type: 'view', preset: 'bottom' })).toBe('actions[0] (view): "preset" must be "iso", "top", "front" or "side", not "bottom".')
    expect(refused({ type: 'view', preset: null })).toBe('actions[0] (view): "preset" must be "iso", "top", "front" or "side", not null.')
  })

  it('view: a "fit" that is neither of the two words nor a list with a shape in it', () => {
    expect(refused({ type: 'view', fit: 'everything' })).toBe('actions[0] (view): "fit" must be "all", "selection" or a list of shapes to frame, not "everything".')
    expect(refused({ type: 'view', fit: [] })).toBe('actions[0] (view): "fit" must be "all", "selection" or a list of shapes to frame, not a list.')
  })

  it('openDiagram: a "shape" that is no text, or an empty one', () => {
    expect(refused({ type: 'openDiagram' })).toBe('actions[0] (openDiagram): "shape" must be the id or the label of a shape that has a sub-diagram, not nothing.')
    expect(refused({ type: 'openDiagram', shape: 7 })).toBe('actions[0] (openDiagram): "shape" must be the id or the label of a shape that has a sub-diagram, not 7.')
    expect(refused({ type: 'openDiagram', shape: '  ' })).toBe('actions[0] (openDiagram): "shape" must be the id or the label of a shape that has a sub-diagram, not "  ".')
  })

  it('factory: a "scenario" that is no text, or an empty one', () => {
    expect(refused({ type: 'factory', scenario: 7 })).toBe('actions[0] (factory): "scenario" must be the id or the name of a scenario, not 7.')
    expect(refused({ type: 'factory', scenario: '' })).toBe('actions[0] (factory): "scenario" must be the id or the name of a scenario, not "".')
  })

  it('toast: a "tone" that is none of the three', () => {
    expect(refused({ type: 'toast', message: 'Saved', tone: 'warning' })).toBe('actions[0] (toast): "tone" must be "info", "success" or "error", not "warning".')
    expect(refused({ type: 'toast', message: 'Saved', tone: null })).toBe('actions[0] (toast): "tone" must be "info", "success" or "error", not null.')
  })
})
