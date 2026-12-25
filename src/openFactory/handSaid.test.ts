import { describe, expect, it } from 'vitest'
import type { HandNotWritten, HandRefused } from './folderByHand'
import { BY_HAND, handFilesLines, handNotWrittenSaid, handRefusedAnswer, handRefusedLines, handRefusedSaid } from './handSaid'
import { KEPT_FOLDER, nameSaid } from './words'

/**
 * The sentences of a factory that was drawn by hand: one for each kind of thing that stands in the way and for
 * each kind of thing that is said and not written, each on one line, the name of a shape and of a fact said as
 * every name of a stranger is, and the room of each counted.
 */

const COMMAND = 'superglass'
const said = (one: HandRefused): string => handRefusedSaid(one, COMMAND)

/** A text made of marks by their numbers: nothing hidden stands in this file. */
const marks = (...points: number[]): string => String.fromCodePoint(...points)

/** Every kind of refusal with one thing of it, in the order in which the maker keeps them, and its sentence. */
const REFUSED: Array<[one: HandRefused, sentence: string]> = [
  [{ why: 'holdsNoFactory' }, 'This drawing holds no factory folder. Draw one with: superglass new --from-open-factory <folder>'],
  [{ why: 'tooManyShapes', shapes: 2500 }, '2,500 shapes of the pack are more than the 400 files of a factory folder. Delete some.'],
  [{ why: 'noCard' }, 'The drawing has no Factory configuration shape. Add one: its name names the factory.'],
  [{ why: 'secondCard', shape: 'Night-bakery' }, 'Night-bakery: a second Factory configuration. A factory has one: delete this shape.'],
  [{ why: 'noForeman' }, 'The drawing has no Foreman shape. Add one: a factory has one foreman.'],
  [{ why: 'secondForeman', shape: 'Shift-lead' }, 'Shift-lead: a second foreman. A factory has one: change this shape to a Factory worker.'],
  [{ why: 'workerSaysForeman', shape: 'Mixer', fact: 'workerRole' }, 'Mixer: a worker whose workerRole says foreman. Clear that fact, or make the shape a Foreman.'],
  [{ why: 'foremanSaysOther', shape: 'Head-baker', fact: 'workerRole' }, 'Head-baker: a foreman whose workerRole says another role. Clear that fact.'],
  [{ why: 'noModelNoHarness', shape: 'Bread-line' }, 'Bread-line: names no model and no harness for the workers. Give it one of the two.'],
  [{ why: 'modelAndHarness', shape: 'Mixer' }, 'Mixer: names a model and a harness. A file takes one of the two: clear the other.'],
  [{ why: 'harnessInPart', shape: 'Bread-line', fact: 'workerDefaults.harness.type' }, 'Bread-line: its harness lacks workerDefaults.harness.type. Add that fact, or name a model alone.'],
  [{ why: 'otherVersion', shape: 'Bread-line', fact: 'schemaVersion' }, 'Bread-line: schemaVersion is not 0.1, the one version that is written. Clear that fact.'],
  [{ why: 'runnerLinesMany', shape: 'Glaze-hand' }, 'Glaze-hand: more than one line to a runner. A shape runs on one runner: keep one line.'],
  [{ why: 'notWholeNumber', shape: 'Kiln-box', fact: 'vcpus' }, 'Kiln-box: vcpus is no whole number from 1 up, of nine digits at most. Type one, such as 4.'],
  [{ why: 'notTrueOrFalse', shape: 'Kiln-box', fact: 'computerUse' }, 'Kiln-box: computerUse says neither true nor false. Type one of the two words.'],
  [{ why: 'linuxNoImage', shape: 'Kiln-box' }, 'Kiln-box: a runner of Linux with no dockerImage. Give it that fact, or say another os.'],
  [{ why: 'factOfOtherSystem', shape: 'Kiln-box', fact: 'mac.version' }, 'Kiln-box: mac.version does not go with the os of this runner. Clear that fact, or change os.'],
  [{ why: 'signatureNoScheme', shape: 'Order-bell' }, 'Order-bell: authMode says signature, and no signatureScheme says which. Add that fact.'],
  [{ why: 'schemeNoSignature', shape: 'Order-bell' }, 'Order-bell: a signatureScheme goes with the authMode signature alone. Clear it, or say signature.'],
  [{ why: 'skillNoDescription', shape: 'Wedging' }, 'Wedging: a skill with no description. Give it the fact description: when a worker uses it.'],
  [{ why: 'skillWorkersMany', shape: 'Wedging' }, 'Wedging: more than one line from a worker to this skill. Keep one, or none for all workers.'],
  [{ why: 'noStart' }, 'The drawing has stages and no Blueprint start. Add one, with a line to the first stage.'],
  [{ why: 'noEnd' }, 'The drawing has stages and no Blueprint end. Add one, with a line from the last stage.'],
  [{ why: 'secondStart', shape: 'Side-door' }, 'Side-door: a second Blueprint start. A workflow has one: delete this shape.'],
  [{ why: 'secondEnd', shape: 'Shelf' }, 'Shelf: a second Blueprint end. A workflow has one: delete this shape.'],
  [{ why: 'noStage', shape: 'Start' }, 'Start: a start, an end or a gate with no stage. Add a Blueprint stage, or delete this shape.'],
  [{ why: 'notNumberToOne', shape: 'Taster', fact: 'passingScore' }, 'Taster: passingScore is no number from 0 to 1. Type one in digits, such as 0.8.'],
  [{ why: 'notNumberToHundred', shape: 'Taster', fact: 'samplingRate' }, 'Taster: samplingRate is no number from 0 to 100. Type one in digits, such as 12.5.'],
  [{ why: 'factNotSaid', shape: 'Early-bell', fact: 'triggers' }, 'Early-bell: no triggers. Its file needs that fact: type it in the card of the shape.'],
  [{ why: 'triggersNotRead', shape: 'Early-bell', fact: 'triggers' }, 'Early-bell: triggers does not read. Type each as: github issue_labeled; schedule cron_fired (0 9 * * 1)'],
  [{ why: 'labelsNotRead', shape: 'Taster', fact: 'labels' }, 'Taster: labels does not read. Type two or more, each with a score from 0 to 1: pass 1; fail 0'],
  [{ why: 'labelsOneSide', shape: 'Taster' }, 'Taster: its labels all pass or all fail. One scores at passingScore or above, one below.'],
  [{ why: 'startsNothing', shape: 'Early-bell' }, 'Early-bell: no line says what this automation starts. Draw one to the start, a stage or a worker.'],
  [{ why: 'startsMany', shape: 'Early-bell' }, 'Early-bell: more than one line says what this automation starts. It starts one thing: keep one.'],
  [{ why: 'notWithStage', shape: 'Early-bell', fact: 'model' }, 'Early-bell: starts a stage, which takes no model beside it. Take that out, or start a worker.'],
  [{ why: 'judgesNothing', shape: 'Taster' }, 'Taster: nothing says what it judges. Draw a line to a worker or to a stage, or say scopeMode.'],
  [{ why: 'judgesMixed', shape: 'Taster' }, 'Taster: says in more than one way what it judges. Keep workers, or stages, or scopeMode alone.'],
  [{ why: 'judgesTwice', shape: 'Taster' }, 'Taster: two lines from this scorer to one shape. A shape is judged once: keep one line.'],
  [{ why: 'benchmarkLinesMany', shape: 'Bake-off' }, 'Bake-off: more than one line from this benchmark. It judges one worker or one stage: keep one.'],
  [{ why: 'notOfThePack', shape: 'Flour-store' }, 'Flour-store: not a shape of the pack Open Factory Spec. Take it out of the drawing.'],
  [{ why: 'diagramInside', shape: 'Packer' }, 'Packer: holds a diagram inside, which is not written yet. Take that diagram out.'],
  [{ why: 'nameEmpty', shape: '' }, '"": a name with no letter. Give the shape a name.'],
  [{ why: 'nameWithSlash', shape: 'Oven/hand' }, 'Oven/hand: a slash in its name, which names a folder. Give the shape a name without one.'],
  [{ why: 'nameNotDrawn', shape: 'Oven hand' }, '"Oven hand": a name that is too long or holds a mark that is not seen. Give it a plain name.'],
  [{ why: 'nameNotKept', shape: '..' }, '..: a name that no folder of a factory may have. Give the shape another name.'],
  [{ why: 'nameOnNoDisk', shape: 'Mixer', disk: 'twice' }, 'Mixer: its path stands twice. Give the shape another name.'],
  [{ why: 'nameOnNoDisk', shape: 'mixer', disk: 'oneOnADisk' }, 'mixer: one name with another shape on a disk that tells no capitals apart. Rename one.'],
  [{ why: 'nameOnNoDisk', shape: 'nul', disk: 'device' }, 'nul: a name that Windows keeps for a device. Give the shape another name.'],
  [{ why: 'nameOnNoDisk', shape: 'Packer.', disk: 'ending' }, 'Packer.: a name that ends with a dot or a blank. Give the shape another name.'],
  [{ why: 'nameOnNoDisk', shape: 'Oven?', disk: 'signs' }, '"Oven?": a sign that Windows takes in no name. Give the shape another name.'],
  [{ why: 'nameOnNoDisk', shape: 'Packer', disk: 'long' }, 'Packer: a name that is longer than the app writes. Give the shape another name.'],
  [{ why: 'stageNameWithSlash', shape: 'Proof/rest' }, 'Proof/rest: a slash in the name of a stage, which is a key of a file. Give it a name without one.'],
  [{ why: 'stageNameKept', shape: 'foreman' }, 'foreman: a word that the spec keeps for itself. Give the stage another name.'],
  [{ why: 'nameOfAnotherKind', shape: 'Yes' }, 'Yes: other tools misread this name. Begin it with a letter; use no word such as yes or null.'],
  [{ why: 'stageTwice', shape: 'Proofing' }, 'Proofing: two stages bear this name. A stage is found by its name: rename one.'],
  [{ why: 'stageNameNoKey', shape: 'Proof: long' }, '"Proof: long": a name that a file cannot bear as a key. Give the stage a plain name.'],
  [{ why: 'stageNoPrompt', shape: 'Proofing' }, 'Proofing: a stage with no prompt. Give it the fact prompt: what its worker does there.'],
  [{ why: 'startNoWayOn', shape: 'Start' }, 'Start: no line leads on from the start. Draw a line from it to the first stage.'],
  [{ why: 'stageNoWayOn', shape: 'Proofing' }, 'Proofing: no line leads on from this stage. Draw one to the next stage, or to the end.'],
  [{ why: 'startToEnd', shape: 'Start' }, 'Start: a line from the start to the end. A way on from the start leads to a stage.'],
  [{ why: 'wayOnNoWords', shape: 'Proofing' }, 'Proofing: several lines lead on, and one bears no words. Type on each when it is taken.'],
  [{ why: 'stageNoWorker', shape: 'Proofing' }, 'Proofing: no line says who does this stage. Draw one from it to the Foreman or to a worker.'],
  [{ why: 'stageWorkersMany', shape: 'Proofing' }, 'Proofing: more than one line to a worker. One worker does a stage: keep one line.'],
  [{ why: 'gateNoStage', shape: 'Tasting' }, 'Tasting: no line leads to this gate. Draw one from the stage that waits for it.'],
  [{ why: 'gateLinesMany', shape: 'Tasting' }, 'Tasting: more than one line leads to this gate. One stage waits at a gate: keep one line.'],
  [{ why: 'gateNoPrompt', shape: 'Tasting' }, 'Tasting: a gate with no prompt. Give it the fact prompt: what the person is asked.'],
  [{ why: 'gateNoOutputs', shape: 'Tasting' }, 'Tasting: a gate with no outputs. Give it the fact outputs: the answers a person may give.'],
  [{ why: 'gateTwice', shape: 'Tasting' }, 'Tasting: two gates of one stage bear this name. Rename one.'],
  [{ why: 'gateNameNoKey', shape: 'Taste: twice' }, '"Taste: twice": a name that a file cannot bear as a key. Give the gate a plain name.'],
  [{ why: 'tooManyLines', lines: 1601, most: 600 }, 'The workflow makes 1,601 lines: a folder is drawn again with 600 at most. Delete some.'],
  [{ why: 'valueNotDrawn', shape: 'Mixer', fact: 'model' }, 'Mixer: model is too long or holds a mark that is not seen. Type it again, plain.'],
  [{ why: 'whenNotDrawn', shape: 'Proofing' }, 'Proofing: the words on a line from it hold a mark that is not seen. Type them again, plain.'],
  [{ why: 'wordsNotPrinted', shape: 'Proofing', fact: 'prompt' }, 'Proofing: prompt cannot be written so that it reads back. Shorten it, or type it again, plain.'],
  [{ why: 'whenNotPrinted', shape: 'Proofing' }, 'Proofing: the words on a line from it cannot be written so that they read back. Shorten them.'],
  [{ why: 'looksSecret', shape: 'Mixer', looks: 'a private key' }, 'Mixer: its file would hold what looks like a private key. Take that value out of the shape.'],
  [{ why: 'tooLarge', shape: 'Mixer' }, 'Mixer: its file would be larger than a file of a factory folder may be. Shorten its facts.'],
  [{ why: 'workflowTooLarge', shape: 'Bread-line' }, 'Bread-line: its file holds the workflow and would be too large. Shorten prompts or words on lines.'],
  [{ why: 'folderTooLarge' }, 'The files would be larger together than a factory folder may be. Shorten facts.'],
  [{ why: 'unread', shape: 'Mixer', refused: { refused: 'noMapping', file: 'workers/Mixer/worker.md', line: 2 } }, 'Mixer: workers/Mixer/worker.md, line 2: this file holds a list or a single text, not keys with values (key: value). Nothing was read.'],
  [{ why: 'spec', shape: 'Bread-line', finding: { kind: 'otherValue', file: 'factory.yaml', line: 1, keys: ['schemaVersion'], written: '0.2', asked: ['0.1'] } }, 'Bread-line: factory.yaml, line 1: schemaVersion is "0.2"; version 0.1 asks for "0.1".'],
  [{ why: 'across', shape: 'Bread-line', finding: { kind: 'workerNotThere', file: 'factory.yaml', line: 4, name: 'Glazer' } }, 'Bread-line: factory.yaml, line 4: the worker "Glazer" is named here, and the folder has no worker of that name.'],
  [{ why: 'notReadBack', shape: 'Proofing' }, 'Proofing: its part of the workflow does not read back as it was drawn. Give it a plain name.'],
]

/** Every kind of thing that is said and not written, and its sentence. */
const NOT_WRITTEN: Array<[one: HandNotWritten, sentence: string]> = [
  [{ why: 'noPlace', shape: 'Mixer', fact: 'speed' }, 'Not written: speed of Mixer. A factory folder has no place for it: it stays in the drawing.'],
  [{ why: 'emptyValue', shape: 'Mixer', fact: 'model' }, 'Not written: model of Mixer. It says nothing: it stays in the drawing.'],
  [{ why: 'noField', states: 2, accountIds: 0 }, 'Not written: the state of 2 shapes. A factory folder has no place for them: they stay in the drawing.'],
  [{ why: 'lines', lines: 4 }, 'Not written: 4 lines between shapes. They say no part of a workflow: they stay in the drawing.'],
  [{ why: 'wordsToWorker', lines: 2 }, 'Not written: the words on 2 lines to a worker. Such a line says who does a stage, and no more.'],
  [{ why: 'wordsToPart', lines: 3 }, 'Not written: the words on 3 lines to a runner or to a skill. Such a line says which one, and no more.'],
  [{ why: 'wordsFromPart', lines: 2 }, 'Not written: the words on 2 lines to what is started or judged. Such a line says which, and no more.'],
  [{ why: 'endNames', shapes: 1 }, 'Not written: the name of 1 shape. A start and an end are read back as Start and End.'],
  [{ why: 'noRepository' }, 'Not written: a repository. The drawing names none: add yours in factory.yaml.'],
]

/** The kinds whose sentence is the one that the reader, its checks or the command say today: reused to the letter, whatever its length. */
const OF_TODAY = new Set<HandRefused['why']>(['holdsNoFactory', 'unread', 'spec', 'across'])

/** The letters of a sentence without the names of a stranger in it: the name of the shape and the name of the fact. */
const ownLetters = (one: HandRefused | HandNotWritten, sentence: string): number => sentence.length - ('shape' in one ? nameSaid(one.shape).length : 0) - ('fact' in one ? nameSaid(one.fact).length : 0)

describe('what stands in the way of a factory that was drawn by hand', () => {
  it.each(REFUSED)('says %o on one line, to the letter', (one, sentence) => {
    expect(said(one)).toBe(sentence)
    expect(sentence).not.toContain('\n')
  })

  it('has a sentence for each of the kinds that the maker keeps', () => {
    expect(new Set(REFUSED.map(([one]) => one.why)).size).toBe(77)
  })

  it('gives each new sentence 90 letters of its own at the most, and counts the ones of today', () => {
    const own = REFUSED.map(([one, sentence]) => [one.why, ownLetters(one, sentence)] as const)
    const fresh = own.filter(([why]) => !OF_TODAY.has(why)).map(([, letters]) => letters)
    expect(Math.max(...fresh)).toBe(89)
    expect(own.filter(([why]) => OF_TODAY.has(why))).toEqual([
      ['holdsNoFactory', 96],
      ['unread', 128],
      ['spec', 75],
      ['across', 101],
    ])
    // With one plain name of 60 letters a new sentence is 150 at the most: two lines of a terminal of 80 columns.
    const long = 'M'.repeat(60)
    expect(said({ why: 'tooLarge', shape: long })).toHaveLength(60 + 85)
    expect(NOT_WRITTEN.map(([one, sentence]) => ownLetters(one, sentence))).toEqual([81, 60, 101, 94, 94, 101, 100, 84, 77])
    expect(handNotWrittenSaid({ why: 'noField', states: 1000, accountIds: 1000 })).toHaveLength(140)
    expect(handNotWrittenSaid({ why: 'noPlace', shape: long, fact: 'f'.repeat(60) })).toHaveLength(201)
  })

  it('writes out each hidden mark of a name, and pins the longest line that sixty of them make', () => {
    // An escape of a terminal, a line break and a mark that turns the direction of a line.
    const hostile = `Mix${marks(0x1b)}[2J${marks(0x0a, 0x202e)}er`
    const sentence = said({ why: 'tooLarge', shape: hostile })
    expect(sentence).toBe('"Mix\\u001b[2J\\n\\u202eer": its file would be larger than a file of a factory folder may be. Shorten its facts.')
    for (const mark of [0x1b, 0x0a, 0x202e]) expect(sentence).not.toContain(marks(mark))
    expect(said({ why: 'tooLarge', shape: marks(0x202e).repeat(60) })).toHaveLength(447)
  })

  it('says the count of 25 things, a line for each of the twenty that are kept, and one line of five more', () => {
    const kept = Array.from({ length: 20 }, (_, nth): HandRefused => ({ why: 'notOfThePack', shape: `Shelf-${nth + 1}` }))
    const lines = handRefusedLines({ found: 25, kept }, COMMAND)
    expect(lines).toHaveLength(22)
    expect(lines[0]).toBe('Nothing is written: 25 things in the drawing stand in the way.')
    expect(lines[1]).toBe('  Shelf-1: not a shape of the pack Open Factory Spec. Take it out of the drawing.')
    expect(lines[21]).toBe('  and 5 more, 25 in all: these 20 are the ones that --json names too.')
    expect(handRefusedLines({ found: 1, kept: [{ why: 'noForeman' }] }, COMMAND)).toEqual(['Nothing is written: 1 thing in the drawing stands in the way.', '  The drawing has no Foreman shape. Add one: a factory has one foreman.'])
  })

  it('answers --json with the kind, the shape, the fact and the sentence of each thing, and nothing that a check found as it found it', () => {
    const kept = [REFUSED[6], REFUSED[74], REFUSED[79], REFUSED[4]].map(([one]) => one)
    expect(handRefusedAnswer({ found: 30, kept }, COMMAND)).toEqual({
      found: 30,
      things: [
        { kind: 'workerSaysForeman', shape: 'Mixer', fact: 'workerRole', sentence: REFUSED[6][1] },
        { kind: 'looksSecret', shape: 'Mixer', sentence: REFUSED[74][1] },
        { kind: 'spec', shape: 'Bread-line', sentence: REFUSED[79][1] },
        { kind: 'noForeman', sentence: REFUSED[4][1] },
      ],
    })
  })
})

describe('what a factory that was drawn by hand says and its files do not', () => {
  it.each(NOT_WRITTEN)('says %o on one line, to the letter', (one, sentence) => {
    expect(handNotWrittenSaid(one)).toBe(sentence)
    expect(sentence).not.toContain('\n')
  })

  it('says the name on the card, the files with their bytes and their paths, then each thing that is not written', () => {
    const files = [
      { path: 'factory.yaml', bytes: 120 },
      { path: 'workers/Head-baker/worker.md', bytes: 40 },
    ]
    expect(handFilesLines('Bread line', files, [{ why: 'lines', lines: 1 }, { why: 'noRepository' }])).toEqual([
      'The factory folder of "Bread line", made from the drawing: 2 files, 160 bytes.',
      'Files: factory.yaml, workers/Head-baker/worker.md.',
      'Not written: 1 line between shapes. It says no part of a workflow: it stays in the drawing.',
      'Not written: a repository. The drawing names none: add yours in factory.yaml.',
    ])
  })

  it('names the first eight paths and the first eight things that are not written, and counts the rest', () => {
    const files = Array.from({ length: 11 }, (_, nth) => ({ path: `workers/Hand-${nth + 1}/worker.md`, bytes: 8 }))
    const notWritten = Array.from({ length: 10 }, (_, nth): HandNotWritten => ({ why: 'emptyValue', shape: `Hand-${nth + 1}`, fact: 'model' }))
    const lines = handFilesLines('Bread line', files, notWritten)
    expect(lines).toHaveLength(11)
    expect(lines[1]).toBe(`Files: ${files.slice(0, 8).map((file) => file.path).join(', ')} and 3 more.`)
    expect(lines[10]).toBe('Not written: 2 more. --json lists each.')
  })

  it('ends a write that stopped on the way with what holds for a folder that had to be new or empty', () => {
    const stopped = { at: 'workers/Mixer/worker.md', changed: true as const, written: ['factory.yaml'], left: 3 }
    expect(KEPT_FOLDER.stopped('out/bakery', stopped, undefined, BY_HAND.afterStop)).toBe(
      'Stopped at workers/Mixer/worker.md: out/bakery changed while it was written. Written before it: factory.yaml. Not written: 3 files. Nothing is deleted: give a new folder, or empty this one yourself, and run the command again.',
    )
    expect(KEPT_FOLDER.stopped('out/bakery', stopped)).toMatch(/Run the same command again when nothing else is changing the folder\.$/)
  })
})
