import { describe, expect, it } from 'vitest'
import { movieOfStory } from '../factory/movie/auto'
import { toldStory } from '../factory/movie/testkit'
import { filmTimes } from '../factory/movie/times'
import { movieFacts } from '../factory/movie/words'
import { scenariosOf } from '../model/factory'
import type { ArchDocument, CameraPose, FactoryDoc } from '../model/types'
import { loadSample } from '../samples'
import { aiSoftwareFactory } from '../samples/softwareFactory'
import { Fields } from './fields'
import { marksOnGoneSteps, moviesOfGoneScenario, removeMovie, setMovie } from './movies'
import type { MovieDoor } from './movies'
import { applyOps } from './ops'

const STORY = 'A chat message becomes a release'

/** The door as the operations' file hands it, on a document of its own. */
function doorOn(doc: ArchDocument = aiSoftwareFactory()): MovieDoor {
  let made = 0
  return {
    doc,
    factory: () => doc.factory as FactoryDoc,
    fail: (message) => {
      throw new Error(message)
    },
    newId: () => `mv_${++made}`,
    scenario: (reference) => scenariosOf(doc).find((one) => one.id === reference || one.name === reference),
    // The operations' file hands its own reader of a camera and its own finder of a shape: stood in for here by their plainest forms.
    pose: (f, _field, key) => f.peek(key) as CameraPose | 'whole' | undefined,
    shape: (reference, field) => {
      const found = Object.values(doc.nodes).find((node) => node.id === reference || node.label === reference)
      if (!found) throw new Error(`"${field}" ${JSON.stringify(reference)} is no shape.`)
      return found.id
    },
  }
}

const set = (door: MovieDoor, op: Record<string, unknown>) => setMovie(new Fields(op, door.fail), door)
const remove = (door: MovieDoor, movie: string) => removeMovie(new Fields({ movie }, door.fail), door)
const launch = { movie: 'Launch film', story: STORY, make: 'auto' }

describe('the words of what a movie holds', () => {
  it('say the steps, the film’s length and the camera marks; of a run the camera marks alone', () => {
    expect(movieFacts(14, { steps: 16, seconds: 83.68 })).toBe('16 steps, about 1 min 24 s, 14 camera marks')
    expect(movieFacts(1, { steps: 1, seconds: 120 })).toBe('1 step, about 2 min, 1 camera mark')
    expect(movieFacts(2)).toBe('2 camera marks')
  })
})

describe('setMovie', () => {
  it('makes the movie of a story in one operation, as the one press makes it, and says its steps, its length and its camera marks', () => {
    const door = doorOn()
    const told = toldStory(door.doc, STORY)
    const pressed = movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })
    const done = set(door, launch)
    expect(door.doc.factory?.movies).toEqual([pressed])
    const facts = movieFacts(pressed.marks.length, { steps: told.scenario.steps.length, seconds: filmTimes(told.beats, pressed, told.title).seconds })
    expect(done).toEqual({ id: 'mv_1', say: `Made the movie "Launch film": ${facts}.` })
    expect(done.say).toMatch(/^Made the movie "Launch film": \d+ steps, about 1 min \d+ s, \d+ camera marks\.$/)
  })

  it('makes a movie that is there anew: the same id and name, the camera marks of the one press again', () => {
    const door = doorOn()
    set(door, launch)
    set(door, { movie: 'Launch film', opening: 0 })
    const again = set(door, { ...launch, story: 'A routine files its own task' })
    expect(again.id).toBe('mv_1')
    expect(again.say).toMatch(/^Made the movie "Launch film" anew: .* camera marks\. The 14 camera marks it had were replaced\. Its opening is now 6 s \(it was 0 s\): a movie that is made anew is timed anew with its camera marks\.$/)
    expect(door.doc.factory?.movies).toHaveLength(1)
    expect(door.doc.factory?.movies?.[0].opening).toBe(6)
  })

  it('makes a movie of a run: the whole in a slow orbit, and the answer names its stops, its length and its camera marks', () => {
    const door = doorOn()
    const done = set(door, { movie: 'A day', run: STORY, make: 'auto', mode: '2d' })
    expect(done.say).toBe('Made the movie "A day": 16 steps, about 1 min 24 s, 2 camera marks.')
    expect(door.doc.factory?.movies?.[0]).toMatchObject({ plays: { run: toldStory(door.doc, STORY).scenario.id }, mode: '2d' })
  })

  it('renames a movie and sets its opening, ending, shape and captions; no scenario differs after it', () => {
    const door = doorOn()
    set(door, launch)
    const scenarios = JSON.stringify(door.doc.factory?.scenarios)
    const long = set(door, { movie: 'launch FILM', opening: 0, ending: 0, shape: '9:16', captions: false, name: 'Teaser' })
    expect(long.say).toMatch(/^Changed the movie "Teaser" \(it was called "Launch film"\): \d+ steps, about 1 min \d+ s, \d+ camera marks\.$/)
    expect(door.doc.factory?.movies?.[0]).toMatchObject({ id: 'mv_1', name: 'Teaser', opening: 0, ending: 0, shape: '9:16', captions: false })
    set(door, { movie: 'mv_1', captions: true })
    expect(door.doc.factory?.movies?.[0]).not.toHaveProperty('captions')
    expect(JSON.stringify(door.doc.factory?.scenarios)).toBe(scenarios)
  })

  it.each([
    ['a movie that is not there', { movie: 'Lunch film', opening: 2 }, /^"movie" "Lunch film" is not the name or the id of a movie of this document\. Did you mean "Launch film"\? Movies: "Launch film" \(mv_1\)\. To make one: /],
    ['a story and a run together', { movie: 'Launch film', story: STORY, run: STORY, make: 'auto' }, /^give "story" or "run", not both/],
    ['a story with no word on how it is made', { movie: 'Second', story: STORY }, /^"make": "auto" goes with what the movie plays/],
    ['a story that is not there', { movie: 'Second', story: 'A chat mesage becomes a release', make: 'auto' }, /^"story" "A chat mesage becomes a release" is not the id or the name of a scenario of this document\. Did you mean "A chat message becomes a release"\?/],
    ['nothing to change', { movie: 'Launch film' }, /^nothing to change: /],
    ['an opening past the most', { movie: 'Launch film', opening: 31 }, /"opening"/],
    ['a field it does not take', { movie: 'Launch film', keyframe: { at: 'start', view: 'whole' } }, /^unknown field "keyframe"/],
    ['a camera mark on a step that is not there', { movie: 'Launch film', addMark: { at: { step: 99 }, view: 'step' } }, /^"addMark.at.step" 99 is not a step of the story "A chat message becomes a release": it has \d+ steps, numbered from 1\.$/],
    ['a camera mark with no view', { movie: 'Launch film', addMark: { at: 'start' } }, /^"addMark.view" is required: /],
    ['a frame of a shape that is not there', { movie: 'Launch film', addMark: { at: 'end', view: { frame: ['Nobody'] } } }, /^"addMark.view.frame\[0\]" "Nobody" is no shape\.$/],
    ['a saved view that is not there', { movie: 'Launch film', addMark: { at: 'end', view: { saved: 'Nowhere' } } }, /^"addMark.view.saved" "Nowhere" is not the name or the id of a saved view of this diagram\./],
    ['a camera mark that is not there', { movie: 'Launch film', setMark: { mark: 99, then: 'orbit' } }, /^"setMark.mark" 99 is not a camera mark of the movie Launch film: it has \d+, numbered from 1 in the film’s order|^"setMark.mark" 99 is not a camera mark/],
    ['two changes of camera marks at once', { movie: 'Launch film', addMark: { at: 'start', view: 'whole' }, removeMarks: [1] }, /^send one of "addMark", "setMark" and "removeMarks" in an operation\.$/],
  ])('refuses %s in one sentence that names what was sent, and writes nothing', (_what, op, sentence) => {
    const door = doorOn()
    set(door, launch)
    const before = JSON.stringify(door.doc)
    expect(() => set(door, op)).toThrow(sentence)
    expect(JSON.stringify(door.doc)).toBe(before)
  })
})

describe('removeMovie', () => {
  it('takes the movie away, and a document with no movie left says nothing of movies', () => {
    const door = doorOn()
    set(door, launch)
    set(door, { ...launch, movie: 'Second' })
    expect(remove(door, 'Second')).toEqual({ id: 'mv_2', say: 'Removed the movie "Second".' })
    expect(door.doc.factory?.movies?.map((movie) => movie.name)).toEqual(['Launch film'])
    remove(door, 'mv_1')
    expect(door.doc.factory).not.toHaveProperty('movies')
    expect(() => remove(door, 'Launch film')).toThrow(/^"movie" "Launch film" is not the name or the id of a movie of this document\. The document has no movie\./)
  })
})

describe('the camera marks of a movie, by an operation', () => {
  const POSE: CameraPose = { position: [300, 400, 500], target: [100, 0, 50], projection: 'perspective', zoom: 1 }

  function made() {
    const door = doorOn()
    set(door, launch)
    const told = toldStory(door.doc, STORY)
    return { door, told, movie: () => door.doc.factory?.movies?.[0], coding: Object.values(door.doc.nodes).find((node) => node.label === 'Coding agent')?.id as string }
  }

  it('adds one that frames shapes said by their names, from a viewpoint, turning: at its step, in the place of the mark that was there', () => {
    const { door, told, movie, coding } = made()
    const fourth = told.scenario.steps[3].id
    const done = set(door, { movie: 'Launch film', addMark: { at: { step: 4 }, view: { frame: ['Coding agent'], viewpoint: 'iso' }, then: 'orbit', orbit: { about: 'Coding agent', degreesPerSecond: -10 } } })
    const added = movie()?.marks.find((mark) => mark.id === 'mark-15')
    expect(added).toEqual({ id: 'mark-15', at: { step: fourth }, view: { frame: [coding], viewpoint: 'iso' }, then: 'orbit', orbit: { about: { node: coding }, degreesPerSecond: -10 } })
    const place = (movie()?.marks.findIndex((mark) => mark.id === 'mark-15') ?? -1) + 1
    expect(done.say).toMatch(new RegExp(`^Added camera mark ${place} \\(mark-15\\) to the movie "Launch film": \\d+ steps, about 1 min \\d+ s, 14 camera marks\\. It took the place of camera mark mark-5, which was at the same moment of the film\\.$`))
    expect(JSON.stringify(door.doc.factory?.scenarios)).toBe(JSON.stringify(aiSoftwareFactory().factory?.scenarios))
  })

  it('adds one by a camera, by a saved view kept as the camera it is now, at a second of the film and at its end, by a cut', () => {
    const { door, movie } = made()
    set(door, { movie: 'Launch film', addMark: { at: { time: 3 }, view: POSE, seconds: 2 } })
    const saved = door.doc.views[0]
    set(door, { movie: 'Launch film', addMark: { at: 'end', view: { saved: saved.name }, way: 'cut' } })
    expect(movie()?.marks.find((mark) => mark.id === 'mark-15')).toEqual({ id: 'mark-15', at: { time: 3 }, view: POSE, seconds: 2 })
    expect(movie()?.marks[movie()?.marks.length as number - 1]).toEqual({ id: 'mark-16', at: 'end', view: saved.pose, way: 'cut' })
    expect(movie()?.marks.map((mark) => mark.id).slice(0, 2)).toEqual(['mark-1', 'mark-15'])
  })

  it('changes one, named by its number in the film’s order or its id: what the operation does not say stays', () => {
    const { door, told, movie } = made()
    const done = set(door, { movie: 'Launch film', setMark: { mark: 1, then: 'stand', view: POSE } })
    expect(movie()?.marks[0]).toEqual({ id: 'mark-1', at: 'start', view: POSE })
    expect(done.say).toMatch(/^Changed camera mark 1 \(mark-1\) of the movie "Launch film": /)
    set(door, { movie: 'Launch film', setMark: { mark: 'mark-3', at: { step: told.scenario.steps[0].id, part: 0.5 }, way: 'cut' } })
    expect(movie()?.marks.find((mark) => mark.id === 'mark-3')).toEqual({ id: 'mark-3', at: { step: told.scenario.steps[0].id, part: 0.5 }, view: 'step', way: 'cut' })
    set(door, { movie: 'Launch film', setMark: { mark: 'mark-3', way: 'glide' } })
    expect(movie()?.marks.find((mark) => mark.id === 'mark-3')).not.toHaveProperty('way')
  })

  it.each([
    ['"step" at the start, where no step is', { addMark: { at: 'start', view: 'step' } }, '"addMark.view" "step" is the view of a step, and "addMark.at" "start" is no step: say the moment by { "step": <a step\'s number or id> }, or the view by "whole", a camera, shapes or a saved view.'],
    ['"step" on a camera mark moved to the end', { setMark: { mark: 3, at: 'end' } }, '"setMark.view" "step" is the view of a step, and "setMark.at" "end" is no step: say the moment by { "step": <a step\'s number or id> }, or the view by "whole", a camera, shapes or a saved view.'],
    ['a second past the film’s end', { addMark: { at: { time: 5000 }, view: 'whole' } }, /^"addMark\.at\.time" 5000 is past the film's end: the film is 8\d(\.\d)? s long\. Say a second from 0 to 8\d(\.\d)?, or "end"\.$/],
    ['a word that is no view: all five forms are named', { addMark: { at: 'start', view: 'everything' } }, '"addMark.view" must be "whole", "step", a camera { "position", "target" }, { "frame": [<shapes>], "viewpoint" } or { "saved": <a saved view> }, not "everything".'],
    ['an object that is no view', { addMark: { at: 'start', view: { zoom: 2 } } }, '"addMark.view" must be "whole", "step", a camera { "position", "target" }, { "frame": [<shapes>], "viewpoint" } or { "saved": <a saved view> }, not an object.'],
  ])('refuses a camera mark that would not be played, in one sentence, and writes nothing: %s', (_what, asked, sentence) => {
    const { door, movie } = made()
    const before = JSON.stringify(movie())
    expect(() => set(door, { movie: 'Launch film', ...asked })).toThrow(sentence)
    expect(JSON.stringify(movie())).toBe(before)
  })

  it('removes them, by number or id, and says how many', () => {
    const { door, movie } = made()
    const done = set(door, { movie: 'Launch film', removeMarks: [2, 'mark-14'] })
    expect(movie()?.marks.map((mark) => mark.id)).not.toContain('mark-14')
    expect(movie()?.marks).toHaveLength(12)
    expect(done.say).toMatch(/^Removed 2 camera marks of the movie "Launch film": \d+ steps, about 1 min \d+ s, 12 camera marks\.$/)
  })
})

describe('the view of a camera mark, through the operations themselves', () => {
  const POSE: CameraPose = { position: [600, 500, 700], target: [300, 0, 60], projection: 'perspective', zoom: 1 }
  const marked = (view: unknown) =>
    applyOps(aiSoftwareFactory(), [
      { op: 'saveView', name: 'Close on CI', position: POSE.position, target: POSE.target },
      { op: 'setMovie', ...launch },
      { op: 'setMovie', movie: 'Launch film', addMark: { at: { step: 4 }, view } },
    ])
  const views = (view: unknown) => marked(view).doc.factory?.movies?.[0].marks.map((mark) => mark.view)

  it('takes a camera said by its position and its target: the pose a step\'s shot is', () => {
    expect(views({ position: POSE.position, target: POSE.target })).toContainEqual(POSE)
  })

  it('takes a saved view by its name, kept as its pose', () => {
    expect(views({ saved: 'Close on CI' })).toContainEqual(POSE)
  })

  it('refuses a camera whose target is its position in the sentence of a step\'s shot, which names the field that was sent', () => {
    expect(() => marked({ position: [1, 2, 3], target: [1, 2, 3] })).toThrow('"addMark.view" must be "whole" or a camera: { "position": [x, y, z], "target": [x, y, z] } (two different points; y is up)')
  })
})

describe('a camera mark laid at a moment that has one, through the operations themselves', () => {
  const view = { position: [600, 500, 700], target: [300, 0, 60] }
  const film = (...asked: Record<string, unknown>[]) => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', ...launch }, ...asked.map((one) => ({ op: 'setMovie', movie: 'Launch film', ...one }))])
  const marksOf = (done: ReturnType<typeof film>) => done.doc.factory?.movies?.[0].marks ?? []
  const said = (done: ReturnType<typeof film>) => done.results[done.results.length - 1].say
  const TOOK = 'It took the place of camera mark mark-5, which was at the same moment of the film.'

  it('takes the place of the step’s own camera mark, as "setMark" on that mark does, and the answer says so', () => {
    const added = film({ addMark: { at: { step: 4 }, view } })
    const set = film({ setMark: { mark: 5, view } })
    expect(marksOf(added).map((mark) => ({ ...mark, id: '' }))).toEqual(marksOf(set).map((mark) => ({ ...mark, id: '' })))
    expect(said(added)).toMatch(/^Added camera mark 5 \(mark-15\) to the movie "Launch film": .*, 14 camera marks\. /)
    // The camera said here is far from the step before: the answer goes on with the pace of the way in to it.
    expect(said(added)).toContain(` ${TOOK} The way in to camera mark 5 (mark-15) is too fast to follow: `)
  })

  it('cuts only where "way": "cut" was sent: a cut takes the place too, and keeps its word', () => {
    expect(marksOf(film({ addMark: { at: { step: 4 }, view } }))[4]).not.toHaveProperty('way')
    const cut = film({ addMark: { at: { step: 4 }, view, way: 'cut' } })
    expect(marksOf(cut)).toHaveLength(14)
    expect(marksOf(cut)[4]).toMatchObject({ id: 'mark-15', way: 'cut' })
  })

  it('is one camera mark more where "part" says another moment of the step, and the answer ends with the movie’s facts', () => {
    const beside = film({ addMark: { at: { step: 4, part: 0.5 }, view } })
    expect(marksOf(beside)).toHaveLength(15)
    expect(said(beside)).toMatch(/^Added camera mark 6 \(mark-15\) to the movie "Launch film": .*, 15 camera marks\.$/)
  })

  it('holds for a camera mark that "setMark" moves to a moment that has one, and for the film’s end', () => {
    const moved = film({ addMark: { at: { step: 4, part: 0.5 }, view } }, { setMark: { mark: 6, at: { step: 4 } } })
    expect(marksOf(moved).map((mark) => mark.id)).not.toContain('mark-5')
    expect(said(moved)).toMatch(/^Changed camera mark 5 \(mark-15\) of the movie "Launch film": .*, 14 camera marks\. It took the place of camera mark mark-5, /)
    const last = film({ addMark: { at: 'end', view } })
    expect(marksOf(last)).toHaveLength(14)
    expect(marksOf(last)[13]).toMatchObject({ id: 'mark-15', at: 'end' })
  })
})

describe('a camera that cannot be read, through the operations themselves', () => {
  const refused = (view: unknown) => () => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', ...launch }, { op: 'setMovie', movie: 'Launch film', addMark: { at: { step: 4 }, view } }])

  it('refuses a position of two numbers as that, the field named by its path', () => {
    expect(refused({ position: [1, 2], target: [300, 0, 60] })).toThrow('"addMark.view.position" must be [x, y, z] (three numbers; y is up): the list has 2 entries; three are needed.')
    expect(refused({ position: [1, 'far', 3], target: [300, 0, 60] })).toThrow('"addMark.view.position" must be [x, y, z] (three numbers; y is up), each from -10000000 to 10000000: one of them is "far".')
    expect(refused({ position: 'near', target: [300, 0, 60] })).toThrow('"addMark.view.position" must be [x, y, z] (three numbers; y is up), not "near".')
  })

  it('refuses a camera with no target in a sentence that names every form a view takes, a saved view among them', () => {
    expect(refused({ position: [1, 2, 3] })).toThrow('"addMark.view" is a camera with no "target": a view must be "whole", "step", a camera { "position", "target" }, { "frame": [<shapes>], "viewpoint" } or { "saved": <a saved view> }.')
    expect(refused({ target: [1, 2, 3] })).toThrow('"addMark.view" is a camera with no "position": a view must be ')
  })
})

describe('what is said when a scenario went', () => {
  it('names each movie that played it, as a story or as a run, and says nothing where none did', () => {
    const door = doorOn()
    set(door, launch)
    set(door, { movie: 'Run film', run: STORY, make: 'auto' })
    const story = toldStory(door.doc, STORY).scenario.id
    expect(moviesOfGoneScenario(door.doc, story)).toBe('The movie "Launch film" played this scenario: it is kept and is not played. The movie "Run film" played this scenario: it is kept and is not played.')
    expect(moviesOfGoneScenario(door.doc, 'another scenario')).toBe('')
  })
})

describe('what is said when a step went', () => {
  it('names each movie of the story that has camera marks on steps that are gone, and says nothing where none has', () => {
    const door = doorOn()
    set(door, launch)
    const story = toldStory(door.doc, STORY).scenario.id
    expect(marksOnGoneSteps(door.doc, story)).toBe('')
    const steps = door.doc.factory?.scenarios.find((one) => one.id === story)?.steps ?? []
    steps.splice(0, 1)
    expect(marksOnGoneSteps(door.doc, story)).toBe('The movie "Launch film" has 1 camera mark on a step that is gone: it is not played.')
    steps.splice(0, steps.length - 1)
    expect(marksOnGoneSteps(door.doc, story)).toMatch(/^The movie "Launch film" has \d+ camera marks on steps that are gone: they are not played\.$/)
    expect(marksOnGoneSteps(door.doc, 'another story')).toBe('')
  })
})

describe('what is too fast, said by the operation that made it', () => {
  const film = (doc: ArchDocument, ...asked: Record<string, unknown>[]) => applyOps(doc, asked.map((one) => ({ op: 'setMovie', ...one })))
  const saidBy = (done: ReturnType<typeof film>) => done.results.map((result) => result.say ?? '')
  const HURRIED = { movie: 'Launch film', addMark: { at: { step: 6, part: 0.5 }, view: { frame: ['Coding agent'], viewpoint: 'top' }, seconds: 0.2 } }

  it('names a way in that the operation made too fast for the eye, with what the eye meets, how long would do and the cures; the one press of the chat’s story has none', () => {
    const [made, added] = saidBy(film(aiSoftwareFactory(), launch, HURRIED))
    expect(made).not.toContain('too fast')
    expect(added).toMatch(/^Added camera mark (\d+) \(mark-15\) to the movie "Launch film": .*, 15 camera marks\. .*The way in to camera mark \1 \(mark-15\) is too fast to follow: in its 0\.2 s the (picture moves \d+ % of its width a second \(the eye follows 33 %\)|camera turns \d+ degrees a second \(the eye follows 30\)); \d+(\.\d)? s would do\. /)
    expect(added).toMatch(/ To cure one: give it time .* or say that a jump is meant \("way": "cut"\)\.$/)
  })

  it('names the camera mark that follows at once as the cure of the way before it, which it hurries: no length of that way’s own is said to do', () => {
    const [, added] = saidBy(film(aiSoftwareFactory(), launch, HURRIED))
    expect(added).toMatch(/The way in to camera mark 7 \(mark-7\) is too fast to follow: in its 4 s [^;]*; camera mark 8 follows at once and hurries it: give that one time first\. The way in to camera mark 8 \(mark-15\) /)
  })

  it('says it once: an operation after it that leaves the path as it is says nothing of the pace, and a cut cures it', () => {
    const [, , renamed, cut] = saidBy(film(aiSoftwareFactory(), launch, HURRIED, { movie: 'Launch film', name: 'Teaser' }, { movie: 'Teaser', setMark: { mark: 'mark-15', way: 'cut' } }))
    expect(renamed).toMatch(/^Changed the movie "Teaser" \(it was called "Launch film"\): [^.]*\.$/)
    expect(cut).not.toContain('mark-15) is too fast')
  })

  it('says nothing of the pace of the one press on the reference drawing: the app makes no film it then calls too fast', () => {
    const platform = loadSample('agent-platform-2027')
    if (!platform) throw new Error('The example "Agent platform 2027" is gone.')
    const [made] = saidBy(film(platform, { movie: 'Tour', story: 'The platform, part by part', make: 'auto' }))
    expect(made).toMatch(/^Made the movie "Tour": [^.]*, 10 camera marks\.$/)
  })

  it('says nothing of the pace of a movie of a run, whose path is not planned here', () => {
    const [made, added] = saidBy(film(aiSoftwareFactory(), { movie: 'Run film', run: STORY, make: 'auto' }, { movie: 'Run film', addMark: { at: { time: 1 }, view: { frame: ['Coding agent'] }, seconds: 0.2 } }))
    expect(`${made} ${added}`).not.toContain('too fast')
  })
})
