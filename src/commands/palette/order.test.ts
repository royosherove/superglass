import { afterEach, describe, expect, it } from 'vitest'
import { USE_CLASSIC, USE_CLASSIC_NAMES, USE_SIMPLE, USE_SIMPLE_NAMES } from '../../factory/words/shellSwitch'
import { NEXT_TITLE } from '../../runDebug/words'
import { useUI } from '../../store/uiStore'
import { RUN_AGAIN_TITLE } from '../../ui/factory/shellWords'
import { TAB_PACKS } from '../../ui/settings/words'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { oldTitlesOf } from '../oldTitles'
import { ALSO_SAID } from './alsoSaid'
import { aNameAfter, foundHow, inOrder, known, solidOnly, steppedAside, whatRowIs, withoutArticle, withoutQuestion } from './order'
import type { Known } from './order'
import { STEPS_ASIDE, THE_ROW_UNDER_IT } from './stepsAside'
import { listed } from './testkit'

/*
 * The rules of ./order.ts that know what a row is, each on made-up commands. The ids are the app's own where a
 * rule reads one (a concept's everyday words, a word of ./alsoSaid.ts, a pair of `STEPS_ASIDE`). What was typed
 * decides, a greyed row stays, and what belongs elsewhere comes last: ./model.test.ts and ../fuzzy.test.ts.
 * The same rules on the real registry: ./firstRows.test.ts.
 */

const run = () => {}
const off = () => false
const shape = (concept: string, title: string, more: Partial<CommandDef> = {}): CommandDef => ({ id: `insert.concept.${concept}`, title, group: 'Insert', run, ...more })
const command = (id: string, title: string, more: Partial<CommandDef> = {}): CommandDef => ({ id, title, group: 'View', run, ...more })

/** The ids the list gives for what was typed, best first. */
function found(defs: readonly CommandDef[], typed: string, usedLast: readonly string[] = []): string[] {
  return listed(splitDefs(defs), typed, usedLast).map((row) => row.command.id)
}

/** What each row of the list says beside its title of the word that found it, by id; a row that says nothing is left out. */
function alsoSaid(defs: readonly CommandDef[], typed: string): Record<string, string> {
  return Object.fromEntries(listed(splitDefs(defs), typed).flatMap((row) => (row.also ? [[row.command.id, row.also]] : [])))
}

const inBasic = () => useUI.setState({ appMode: 'basic' })

afterEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
})

describe('what a row is', () => {
  it('reads a service of AWS, a shape of the catalogue, one of Basic’s outlines or another command off the id', () => {
    expect(whatRowIs('insert.concept.aws-lambda')).toEqual({ kind: 'aws', concept: 'aws-lambda' })
    expect(whatRowIs('insert.concept.queue')).toEqual({ kind: 'catalogue', concept: 'queue' })
    // "AWS context" is a shape of the catalogue, though its id begins as a service's does.
    expect(whatRowIs('insert.concept.aws-context')).toEqual({ kind: 'catalogue', concept: 'aws-context' })
    expect(whatRowIs('insert.cylinder')).toEqual({ kind: 'outline', outline: 'cylinder' })
    expect(whatRowIs('insert.connector')).toEqual({ kind: 'command' })
    expect(whatRowIs('edit.undo')).toEqual({ kind: 'command' })
  })

  it('reads the command of an icon set off the id, and the step to the next set as no set', () => {
    expect(whatRowIs('theme.slate')).toEqual({ kind: 'command', iconSet: true })
    expect(whatRowIs('theme.next')).toEqual({ kind: 'command' })
  })
})

describe('a word that is the thing to the person typing', () => {
  const defs = [command('factory.present', 'Present'), shape('pull-request', 'Pull request')]

  it('typed whole finds its command as the title typed whole would, in AI factory', () => {
    expect(found(defs, 'pr')).toEqual(['insert.concept.pull-request', 'factory.present'])
    expect(found(defs, 'PR')[0]).toBe('insert.concept.pull-request')
  })

  it('still being typed finds what it found before', () => {
    expect(found(defs, 'p')[0]).toBe('factory.present')
  })

  it('counts for nothing in Basic', () => {
    inBasic()
    expect(found(defs, 'pr')).toEqual(['factory.present', 'insert.concept.pull-request'])
  })

  it('is one word each: a name of several words never counts', () => {
    expect(Object.values(ALSO_SAID).flat().filter((word) => /\s/.test(word))).toEqual([])
  })
})

describe('a word that is the whole name of a shape and of a command', () => {
  const defs = [shape('build', 'Build'), command('factory.view.build', 'Go to Build', { meta: { names: ['Build'] } })]

  it('gives the shape first in Build', () => {
    expect(found(defs, 'build')).toEqual(['insert.concept.build', 'factory.view.build'])
  })

  it('gives the command first in every other view', () => {
    useUI.setState({ factoryView: 'simulate' })
    expect(found(defs, 'build')).toEqual(['factory.view.build', 'insert.concept.build'])
  })

  it('is a tie-break and no more: while the word is being typed the score decides, in every view', () => {
    useUI.setState({ factoryView: 'simulate' })
    expect(found(defs, 'bui')).toEqual(['insert.concept.build', 'factory.view.build'])
  })

  it('leaves the two as the registry has them in Basic', () => {
    inBasic()
    useUI.setState({ factoryView: 'simulate' })
    expect(found(defs, 'build')).toEqual(['insert.concept.build', 'factory.view.build'])
  })
})

describe('a word that is also said, in a view that has a command of its own for it', () => {
  let luck = true
  const news = [
    command('file.new', 'New diagram', { group: 'File' }),
    shape('new-ticket', 'New ticket'),
    command('story.new', 'New story', { group: 'Factory' }),
    command('scenario.new', 'New scenario', { group: 'Factory' }),
  ]
  const runs = [
    command('run.toggle', 'Play or pause the scenario', { group: 'Factory' }),
    command('run.again', RUN_AGAIN_TITLE, { group: 'Factory', enabled: () => luck }),
    shape('manual-run', 'Manual run'),
  ]
  const jumps = [
    command('select.byName', 'Select a shape by its name…', { group: 'Select' }),
    command('story.end', 'Go to the last step', { group: 'Factory', keywords: 'final finish end jump' }),
  ]
  const inStory = () => useUI.setState({ factoryView: 'story' })

  afterEach(() => {
    luck = true
  })

  it('keeps the first row for the command of the open view, the word’s row right under it, and no other row moves', () => {
    inStory()
    expect(found(news, 'new')).toEqual(['story.new', 'file.new', 'insert.concept.new-ticket', 'scenario.new'])
    expect(found(runs, 'run')).toEqual(['run.again', 'run.toggle', 'insert.concept.manual-run'])
  })

  it('gives the word its row in Build, where a factory is built by the list', () => {
    expect(found(news, 'new')).toEqual(['file.new', 'story.new', 'insert.concept.new-ticket', 'scenario.new'])
    expect(found(runs, 'run')[0]).toBe('run.toggle')
  })

  it('gives the word its row where the list began with a row that is no command of the views: a shape', () => {
    inStory()
    expect(found(news.filter((def) => def.id !== 'story.new'), 'new')).toEqual(['file.new', 'insert.concept.new-ticket', 'scenario.new'])
  })

  it('gives the word its row while the view’s command cannot run: Enter on a greyed row does nothing', () => {
    inStory()
    luck = false
    expect(found(runs, 'run')).toEqual(['run.toggle', 'run.again', 'insert.concept.manual-run'])
  })

  it('counts a word the view’s command holds whole in its keywords, and no word that only begins one of its own', () => {
    inStory()
    expect(found(jumps, 'jump')).toEqual(['story.end', 'select.byName'])
    expect(found([command('factory.present', 'Present', { group: 'Factory' }), shape('pull-request', 'Pull request')], 'pr')).toEqual(['insert.concept.pull-request', 'factory.present'])
  })

  it('is asked after an article too: “a new” is the list of “new”', () => {
    inStory()
    expect(found(news, 'a new')).toEqual(found(news, 'new'))
  })
})

describe('a service of AWS typed by its own name', () => {
  const s3 = shape('aws-simple-storage-service', 'Amazon Simple Storage Service', { meta: { names: ['S3'] } })
  const savedView = command('view.saved.3', 'Go to saved view 3', { enabled: off })
  const inspector = shape('aws-inspector', 'Amazon Inspector', { meta: { names: ['Inspector'] } })
  const panel = (more: Partial<CommandDef> = {}) => command('view.panel.inspector', 'Show properties panel', { keywords: 'inspector design', ...more })

  it('leads, where the rows before it were found by initials or inside a word', () => {
    expect(found([savedView, s3], 's3')).toEqual(['insert.concept.aws-simple-storage-service', 'view.saved.3'])
  })

  it('gives way to every command that is none in Basic, as it always did', () => {
    inBasic()
    expect(found([savedView, s3], 's3')).toEqual(['view.saved.3', 'insert.concept.aws-simple-storage-service'])
  })

  it('gives way to a row that is named with the word: by another name, or by a whole word of its title', () => {
    const connect = shape('aws-connect', 'Amazon Connect', { meta: { names: ['Connect'] } })
    expect(found([connect, command('tool.connect', 'Connector tool', { meta: { names: ['Connect'] } })], 'connect')[0]).toBe('tool.connect')
    const batch = shape('aws-batch', 'AWS Batch', { meta: { names: ['Batch'] } })
    expect(found([batch, shape('batch', 'Batch job')], 'batch')[0]).toBe('insert.concept.batch')
  })

  it('gives way to a command of the app that can run and holds the word, so the list does not jump on the last letter', () => {
    expect(found([inspector, panel()], 'inspecto')[0]).toBe('view.panel.inspector')
    expect(found([inspector, panel()], 'inspector')[0]).toBe('view.panel.inspector')
  })

  it('leads over a command that holds the word and cannot run, and over a shape that only mentions it', () => {
    expect(found([inspector, panel({ enabled: off })], 'inspector')[0]).toBe('insert.concept.aws-inspector')
    const budgets = shape('aws-budgets', 'AWS Budgets', { meta: { names: ['Budgets'] } })
    expect(found([shape('factory-engineer', 'Factory engineer', { meta: { hint: 'Keeps the budgets' } }), budgets], 'budgets')[0]).toBe('insert.concept.aws-budgets')
  })

  it('leads though a shape of a family that stands behind is named with the word, and gives way to a shape named with it that does not stand behind', () => {
    const waf = shape('aws-waf', 'AWS WAF', { meta: { names: ['WAF'] } })
    const arriving = command('view.work.arriving', 'Work arriving for a day')
    // Cloudflare WAF is of a family that stands behind (./stepsAside.ts): it follows, as the command found by its letters does.
    expect(found([arriving, waf, shape('cloudflare-waf', 'Cloudflare WAF')], 'waf')[0]).toBe('insert.concept.aws-waf')
    expect(found([arriving, waf, shape('edge-waf', 'Edge WAF')], 'waf')[0]).toBe('insert.concept.edge-waf')
  })

  it('does not lead by a name of one letter', () => {
    const q = shape('aws-q', 'Amazon Q', { meta: { names: ['Q'] } })
    expect(found([q, shape('queue', 'Queue')], 'q')[0]).toBe('insert.concept.queue')
  })
})

describe('the everyday words of a shape', () => {
  it('find the shape where nothing was found, in AI factory alone', () => {
    const defs = [shape('work-queue', 'Work queue')]
    expect(found(defs, 'backlog')).toEqual(['insert.concept.work-queue'])
    expect(found(defs, 'back')).toEqual(['insert.concept.work-queue'])
    inBasic()
    expect(found(defs, 'backlog')).toEqual([])
  })

  it('put the shape first where only scattered letters were found, and those rows are dropped', () => {
    const scattered = command('x.recovery', 'Application recovery controller')
    expect(found([scattered], 'approver')).toEqual(['x.recovery'])
    expect(found([scattered, shape('reviewer', 'Reviewer')], 'approver')).toEqual(['insert.concept.reviewer'])
  })

  it('list the shape after every row that has the word itself, whatever the scores', () => {
    const save = command('file.save', 'Save diagram', { meta: { hint: 'Store the drawing' } })
    expect(found([shape('database', 'Database'), save], 'store')).toEqual(['file.save', 'insert.concept.database'])
  })

  it('stand among the services of AWS by their score: before one that mentions the word, after one named with it', () => {
    const s3 = shape('aws-simple-storage-service', 'Amazon Simple Storage Service', { keywords: 'objects kept in a bucket' })
    expect(found([s3, shape('storage', 'Storage')], 'bucket')).toEqual(['insert.concept.storage', 'insert.concept.aws-simple-storage-service'])
    const firehose = shape('aws-data-firehose', 'Amazon Data Firehose')
    expect(found([shape('event-stream', 'Event stream'), firehose], 'firehose')).toEqual(['insert.concept.aws-data-firehose', 'insert.concept.event-stream'])
  })
})

describe('a command that steps aside for another', () => {
  let canGoUp = true
  let startViewSet = false
  let selected = 0
  let connectorsSelected = 0
  const layers = [
    command('layer.addAbove', 'Add layer above'),
    command('layer.up', 'Go to the layer above', { enabled: () => canGoUp, keywords: 'active next upper' }),
    command('layer.sendUp', 'Move selection to the layer above'),
  ]
  const layerInHand = [command('layer.toggleVisible', 'Show layer'), command('layer.rename', 'Rename layer'), ...layers, command('layer.colour.next', 'Next layer colour')]
  const names = [
    command('layer.rename', 'Rename layer', { keywords: 'name title label' }),
    command('select.byName', 'Select a shape by its name…', { keywords: 'find search go to jump' }),
    command('edit.text', 'Edit text', { group: 'Edit', keywords: 'label rename type write caption name', enabled: () => selected === 1 }),
  ]
  const connectors = [
    command('tool.connect', 'Connector tool', { keywords: 'arrow line link edge connect draw', meta: { names: ['Connect', 'Connector'] } }),
    command('insert.connectTo', 'Connect this shape to…', { keywords: 'join link arrow line back loop return way back existing', enabled: () => selected === 1 }),
    command('insert.connector', 'Connect the selected shapes', { keywords: 'join link arrow line edge connector between chain two existing', enabled: () => selected > 1 }),
  ]
  const ofAConnector = [
    command('style.cycleArrows', 'Next arrowheads', { group: 'Style', keywords: 'arrow head tip end start both none double plain line cycle', enabled: () => connectorsSelected > 0 }),
    command('style.line.ink', 'Line colour: Ink', { group: 'Style', keywords: 'color connector stroke arrow edge paint ink', enabled: () => connectorsSelected > 0 }),
  ]
  const colours = [
    command('edit.mark', 'Mark what leaves this shape…', { group: 'Edit', enabled: () => selected > 0, meta: { names: ['colour'] } }),
    ...ofAConnector,
    command('layer.colour.next', 'Next layer colour'),
    command('view.background.custom', 'Choose a canvas colour…'),
  ]
  const startView = [
    command('view.startView.clear', 'Remove the start view', { enabled: () => startViewSet }),
    command('view.startView', 'Set this view as the start view', { keywords: 'home remember' }),
  ]
  const explanation = [
    command('explain.remove', 'Remove the explanation', { group: 'Edit', enabled: off }),
    command('explain.write', 'Add an explanation…', { group: 'Edit', keywords: 'edit change' }),
  ]
  const goTo = [
    command('factory.view.build', 'Go to Build'),
    command('factory.view.story', 'Go to Story'),
    command('select.byName', 'Select a shape by its name…', { keywords: 'find search go to jump' }),
  ]

  afterEach(() => {
    canGoUp = true
    startViewSet = false
    selected = 0
    connectorsSelected = 0
  })

  it('“layer above” goes to the layer above while there is one, and no other row moves', () => {
    expect(found(layers, 'layer above')).toEqual(['layer.up', 'layer.addAbove', 'layer.sendUp'])
  })

  it('“layer above” adds a layer where there is none above', () => {
    canGoUp = false
    expect(found(layers, 'layer above')).toEqual(['layer.addAbove', 'layer.up', 'layer.sendUp'])
  })

  it('“start view” sets one, with none set and with one: only “remove start view” takes it away', () => {
    expect(found(startView, 'start view')).toEqual(['view.startView', 'view.startView.clear'])
    startViewSet = true
    expect(found(startView, 'start view')).toEqual(['view.startView', 'view.startView.clear'])
    expect(found(startView, 'remove start view')).toEqual(['view.startView.clear'])
  })

  it('stays first where the command it names is not in the list', () => {
    expect(found(startView, 'remove start view')).toEqual(['view.startView.clear'])
  })

  it('stays first, greyed, where the other is found by letters still being typed: “rem” is on its way to “remove”', () => {
    expect(found(startView, 'rem')).toEqual(['view.startView.clear', 'view.startView'])
    expect(found(startView, 'the start vie')).toEqual(['view.startView.clear', 'view.startView'])
    expect(found(startView, 'the start view')).toEqual(['view.startView', 'view.startView.clear'])
  })

  it('gives its place, greyed, to the other for whole words, wherever the other holds them', () => {
    expect(found(explanation, 'edit the explanation')).toEqual(['explain.write', 'explain.remove'])
    expect(found(explanation, 'edit the ex')).toEqual(['explain.remove', 'explain.write'])
  })

  it('steps aside, while it can run itself, as soon as the other is listed: the list does not jump on the last letter', () => {
    expect(found(layers, 'layer abov')).toEqual(found(layers, 'layer above'))
  })

  it('steps aside up to the words its pair ends with, and on the way to them: “go to” gives the row that selects a shape by its name', () => {
    for (const typed of ['go', 'go t', 'go to']) expect(found(goTo, typed), typed).toEqual(['select.byName', 'factory.view.build', 'factory.view.story'])
  })

  it('steps aside no further: with a word typed after them, or one of them alone, the rows stand as their names put them', () => {
    expect(found(goTo, 'go to b')).toEqual(['factory.view.build', 'select.byName'])
    expect(found(goTo, 'to')).toEqual(['factory.view.build', 'factory.view.story', 'select.byName'])
  })

  it('“go” is the row that selects a shape by its name with or without a place to go back to: “Go back” stands right under it, greyed or not', () => {
    let visited = false
    const places = [command('visited.back', 'Go back', { enabled: () => visited }), command('visited.forward', 'Go forward', { enabled: () => visited }), ...goTo]
    const first = (typed: string) => listed(splitDefs(places), typed).slice(0, 2).map((row) => [row.command.id, row.enabled])
    expect(first('go')).toEqual([
      ['select.byName', true],
      ['visited.back', false],
    ])
    // No further than “go”: its own words find it first, greyed, and “go to” is what it was.
    for (const typed of ['go b', 'go back']) expect(found(places, typed)[0], typed).toBe('visited.back')
    for (const typed of ['go t', 'go to']) expect(found(places, typed).slice(0, 3), typed).toEqual(['select.byName', 'factory.view.build', 'factory.view.story'])
    // With a place to go back to it is the same row: Enter went back one place, where it always opened the dialog.
    visited = true
    expect(first('go')).toEqual([
      ['select.byName', true],
      ['visited.back', true],
    ])
    for (const typed of ['go b', 'go back']) expect(found(places, typed)[0], typed).toBe('visited.back')
  })

  it('“back” inside a diagram is the way out of it: “Back to the top” leads while it can run, and “Go back” stands right under it', () => {
    let inside = false
    let visited = false
    const ways = [
      command('visited.back', 'Go back', { group: 'Select', keywords: 'previous place visited where was I return last navigate history', enabled: () => visited, meta: { names: ['Back'] } }),
      command('diagram.close', 'Back to the diagram above', { enabled: () => inside }),
      command('diagram.root', 'Back to the top', { keywords: 'main diagram go close collapse all every root home leave exit out up', enabled: () => inside }),
    ]
    const first = (typed: string) => listed(splitDefs(ways), typed).slice(0, 2).map((row) => [row.command.id, row.enabled])
    // On the main diagram there is no way out to lead: “back” is Go back by its name, greyed or not.
    expect(first('back')).toEqual([
      ['visited.back', false],
      ['diagram.root', false],
    ])
    visited = true
    expect(first('back')).toEqual([
      ['visited.back', true],
      ['diagram.root', false],
    ])
    // Inside, with a place to go back to and with none: the way out, and no other row moves.
    inside = true
    expect(found(ways, 'back')).toEqual(['diagram.root', 'visited.back', 'diagram.close'])
    visited = false
    expect(first('back')).toEqual([
      ['diagram.root', true],
      ['visited.back', false],
    ])
    // No further than “back”: “go back” is Go back there too.
    expect(found(ways, 'go back')[0]).toBe('visited.back')
  })

  it('“forward” with a step to redo and no place to go forward to is Redo, in Basic too: the greyed “Go forward” stands right under it, and leads where it can run', () => {
    let canGoForward = false
    let canRedo = true
    const forwards = [
      command('visited.forward', 'Go forward', { group: 'Select', keywords: 'next place visited navigate history', enabled: () => canGoForward, meta: { names: ['Forward'] } }),
      command('edit.redo', 'Redo', { group: 'Edit', keywords: 'forward again history step', enabled: () => canRedo }),
    ]
    const first = (typed: string) => listed(splitDefs(forwards), typed).map((row) => [row.command.id, row.enabled])
    const redoLeads = [
      ['edit.redo', true],
      ['visited.forward', false],
    ]
    expect(first('forward')).toEqual(redoLeads)
    // On the way to the word the greyed row stays: it gives its place only for whole words.
    expect(found(forwards, 'forw')).toEqual(['visited.forward', 'edit.redo'])
    // With nothing to redo either, both stand greyed as their names put them.
    canRedo = false
    expect(first('forward')).toEqual([
      ['visited.forward', false],
      ['edit.redo', false],
    ])
    // Where “Go forward” can run it leads, with a step to redo and with none.
    canGoForward = true
    for (canRedo of [false, true]) expect(found(forwards, 'forward'), `a step to redo: ${canRedo}`).toEqual(['visited.forward', 'edit.redo'])
    // In Basic too: “Go forward” is new there, and Redo led.
    inBasic()
    canGoForward = false
    expect(first('forward')).toEqual(redoLeads)
  })

  it('“add a step” in Story is the next step, as the tab’s button says, while one can be added: the row whose title holds the typed words is second', () => {
    let canAdd = true
    // Made-up titles of the two rows' kind: the second holds “add a step” whole, the first does not.
    const steps = [
      command('story.addStep', 'Add the step that follows', { keywords: 'hop ways on append next', enabled: () => canAdd }),
      command('story.note', 'Add a step with a caption only', { keywords: 'say something here aside remark pause' }),
    ]
    for (const typed of ['add a s', 'add a st', 'add a step', 'Add a step']) expect(found(steps, typed), typed).toEqual(['story.addStep', 'story.note'])
    // Further words are the caption's own, and so are its title's last ones.
    for (const typed of ['add a step w', 'add a step with a caption', 'caption only']) expect(found(steps, typed)[0], typed).toBe('story.note')
    // With no next step to add the row stays where its title puts it.
    canAdd = false
    expect(found(steps, 'add a step')).toEqual(['story.note', 'story.addStep'])
  })

  it('“make a” in Basic is still the command that makes a diagram inside: the tutorial that is found by “make” stands right under it, and leads from “make a ta” on', () => {
    let oneSelected = false
    // Made-up titles of the two rows' kind: the tutorial's holds “a” whole and is found by “make”; the command's says “make” in its keywords.
    const makes = [
      command('help.tutorial.storyBuild', 'Tutorial “Build a tale”', { group: 'Help', keywords: 'make learn' }),
      command('diagram.create', 'Create a drawing within', { keywords: 'new empty add make give shape', enabled: () => oneSelected }),
    ]
    inBasic()
    for (oneSelected of [false, true]) expect(found(makes, 'make a'), `one shape selected: ${oneSelected}`).toEqual(['diagram.create', 'help.tutorial.storyBuild'])
    // No further than “make a”: the words go on to the tutorial's own.
    expect(found(makes, 'make a ta')[0]).toBe('help.tutorial.storyBuild')
  })

  it('“build a” is the tutorial that led for it before the new one came, in Basic too: the shorter title stands right under it, and leads one letter on', () => {
    // Made-up titles of the two rows' kind: both begin with the words, and the one registered last is the shorter.
    const tutorials = [command('help.tutorial.drawing', 'Tutorial “Build a picture”', { group: 'Help' }), command('help.tutorial.storyBuild', 'Tutorial “Build a tale”', { group: 'Help', keywords: 'make learn' })]
    for (const basic of [false, true]) {
      if (basic) inBasic()
      for (const typed of ['build a', 'build a ', 'Build a']) expect(found(tutorials, typed), `${typed}, in Basic: ${basic}`).toEqual(['help.tutorial.drawing', 'help.tutorial.storyBuild'])
      // No further than “build a”: the next letter says which.
      expect(found(tutorials, 'build a t')[0]).toBe('help.tutorial.storyBuild')
      expect(found(tutorials, 'build a p')[0]).toBe('help.tutorial.drawing')
      // On the way to the words too, where the shorter title would lead: the list does not turn on the “a”.
      expect(found(tutorials, 'build')).toEqual(['help.tutorial.drawing', 'help.tutorial.storyBuild'])
    }
  })

  it('steps aside under rows that wait where its pair says so: the command the pair names stands right above it and the greyed rows keep their places', () => {
    let canRun = false
    const defs = [
      command('view.waits', 'Asa', { enabled: () => canRun }),
      shape('azure-static-web-apps', 'Azure Static Web Apps'),
      shape('mdf-recording', 'MDF recording', { keywords: 'asam' }),
    ]
    const stepped = ['view.waits', 'insert.concept.mdf-recording', 'insert.concept.azure-static-web-apps']
    expect(found(defs, 'asa')).toEqual(stepped)
    inBasic()
    expect(found(defs, 'asa')).toEqual(stepped)
    // A first row that can run is no row that waits: the list is as the names put it.
    canRun = true
    expect(found(defs, 'asa')).toEqual(['view.waits', 'insert.concept.azure-static-web-apps', 'insert.concept.mdf-recording'])
    // Without the shape that stood under it, the row that stood there before that one came is under it, and takes the place.
    canRun = false
    expect(found([...defs.slice(0, 2), shape('aws-security-agent', 'AWS Security Agent')], 'asa')).toEqual(['view.waits', 'insert.concept.aws-security-agent', 'insert.concept.azure-static-web-apps'])
  })

  it('steps aside for nobody in Basic but in a pair that says so: a command that is new takes there no place main gave to another', () => {
    inBasic()
    expect(found(layers, 'layer above')[0]).toBe('layer.addAbove')
    expect(found(startView, 'start view')[0]).toBe('view.startView.clear')
    // “Go back” is new, and its title the shortest that begins with “go”: “Go to Build” leads there as it always did, with a place to go back to and with none.
    let visited = false
    let inside = false
    const places = [
      command('visited.back', 'Go back', { enabled: () => visited, meta: { names: ['Back'] } }),
      command('visited.forward', 'Go forward', { enabled: off }),
      command('factory.view.build', 'Go to Build'),
      command('factory.view.story', 'Go to Story'),
      command('diagram.root', 'Back to the top', { enabled: () => inside }),
    ]
    for (visited of [false, true]) expect(found(places, 'go').slice(0, 3), `go, a place: ${visited}`).toEqual(['factory.view.build', 'visited.back', 'factory.view.story'])
    // Inside a diagram “back” is the way out there too; on the main diagram it is Go back.
    expect(found(places, 'back').slice(0, 2)).toEqual(['visited.back', 'diagram.root'])
    inside = true
    expect(found(places, 'back').slice(0, 2)).toEqual(['diagram.root', 'visited.back'])
    // Those two, the pair of “forward” and the two of the tutorial “Build a story” (their own cases, above), and no sixth: every other pair is AI factory's alone.
    expect(STEPS_ASIDE.filter((pair) => pair.inBasicToo).map((pair) => `${pair.aside} for ${pair.for}`)).toEqual(['view.background.gradient for style.gradient', 'visited.back for factory.view.build', 'visited.back for diagram.root', 'visited.forward for edit.redo', 'help.tutorial.storyBuild for diagram.create', 'help.tutorial.storyBuild for help.tutorial.drawing', 'layer.letDown for layer.reorderDown', 'flags.next for the row under it', 'flags.clear for the row under it', 'startEnd.start for view.startView', 'startEnd.start for the row under it', 'startEnd.end for the row under it', 'shape.coloursAsDrawn for the row under it', 'shape.colours for the row under it', 'file.recent.all for the row under it', 'settings.zoneWalls for the row under it', 'insert.asPicture for explain.showPicture', 'insert.asPicture for explain.showPicture', 'insert.asPicture for the row under it', 'insert.myShapes for the row under it', 'insert.keepShape for the row under it', 'insert.unkeepShape for the row under it', 'diagram.keptLinked for the row under it', 'roadmap.show for the row under it', 'phase.takeBack for the row under it', 'file.patterns for the row under it', 'decisions.add for the row under it', 'decisions.open for the row under it', 'decisions.copy for the row under it', 'deliver.document.save for the row under it', 'deliver.document for the row under it', 'insert.file for the row under it', 'file.download for the row under it', 'file.download for the row under it', 'settings.cardStay for explain.write', 'settings.cardStay for the row under it', 'style.fontSmaller for settings.textSmaller', 'settings.textSize for style.fontLarger', 'settings.textSize for settings.textLarger', 'style.fontSmaller for settings.textSize', 'style.fontLarger for settings.textLarger', 'style.fontLarger for settings.textSize', 'settings.textSize for style.fontSmaller', 'settings.textSize for the row under it', 'settings.textUsual for the row under it', 'settings.textLarger for the row under it', 'settings.textSmaller for the row under it', 'edit.options for the row under it', 'edit.options for the row under it', 'edit.text for the row under it', 'settings.scrollZooms for the row under it', 'settings.scrollByDevice for the row under it', 'settings.scrollPans for the row under it', 'phase.start for factory.view.phases', 'phase.start for roadmap.show', 'voice.listen for the row under it', 'voice.listen for the row under it', 'diagram.goOutside for the row under it', 'diagram.goOutside for the row under it', 'agent.connect for diagram.goOutside', 'agent.chooseFolder for the row under it', 'agent.addFiles for the row under it', 'diagram.updateLinked for diagram.checkLinked', 'theme.next for style.cycleDash', 'theme.next for view.theme', ...['spec', 'merge', 'deploy', 'binding-change'].map((gate) => `insert.concept.abstract-gate-${gate} for the row under it`), 'insert.concept.agent-loop for insert.homeLoop', 'insert.concept.abstract-station-learn for the row under it', 'insert.concept.abstract-gate-binding-change for the row under it', ...['account', 'virtual-network', 'public-subnet'].map((zone) => `insert.concept.cloud-${zone} for the row under it`), 'insert.concept.aws-context for insert.concept.aws-account', 'insert.concept.net-switch for view.toggleMode', 'insert.concept.net-site for insert.concept.aws-site-to-site-vpn', 'insert.concept.net-load-balancer for insert.concept.gateway', 'insert.concept.net-load-balancer for insert.concept.azure-load-balancer', 'insert.concept.net-access-point for the row under it', ...['github-issues', 'claude-platform'].map((service) => `insert.concept.${service} for the row under it`), ...['aws-continuum-code-vulnerabilities', 'aws-security-agent', 'aws-continuum-software-supply-chain', 'aws-continuum-threats'].map((part) => `insert.concept.${part} for the row under it`), 'view.shell.full for the row under it', 'view.shell.lean for the row under it', 'insert.concept.table for insert.concept.task-item', 'insert.concept.metric for view.iso', 'insert.concept.counter for flow.counters', 'insert.concept.rate for the row under it', 'insert.concept.programs-script for agent.liveEvents', 'insert.concept.programs-process for flow.counters', 'insert.concept.programs-data-file for file.export.json', 'insert.concept.programs-log-file for insert.artwork', 'insert.concept.mcp-server for insert.concept.programs-cli-tool', 'insert.concept.data-parts-record for view.record', 'insert.concept.data-parts-key for help.singleKeys', 'insert.concept.data-parts-key for help.tutorial.factoryByKeys', 'insert.concept.data-parts-pointer for tool.select', 'insert.concept.data-parts-pointer for phase.start', 'insert.concept.data-parts-record for the row under it', 'insert.concept.data-parts-column for arrange.shapes.right', 'insert.concept.data-parts-column for insert.concept.aws-res-dynamodb-attribute', 'insert.concept.data-parts-schema for theme.schematic', 'insert.concept.data-parts-change-stream for view.shell.lean', 'insert.concept.identity-parts-token for insert.artwork', 'insert.concept.identity-parts-group for arrange.group', 'insert.concept.identity-parts-group for view.bundles', 'insert.concept.identity-parts-token for insert.concept.aws-res-identity-access-management-temporary-security-credential', 'insert.concept.text-blocks-title for layer.rename', 'insert.concept.text-blocks-terminal for agent.connect', 'insert.concept.text-blocks-code-block for insert.concept.text-blocks-title', 'insert.concept.text-blocks-terminal for insert.concept.text-blocks-title', 'insert.concept.azure-data-explorer for insert.concept.azure-sql-database', 'insert.concept.azure-expressroute for insert.concept.azure-data-explorer', 'insert.concept.ingestion-job for insert.concept.aws-res-redshift-streaming-ingestion', 'insert.concept.dataset for insert.concept.aws-res-file-cache-s3-linked-datasets', 'insert.concept.aws-datazone for insert.concept.data-catalog', 'insert.concept.aws-redshift for insert.concept.data-warehouse', 'insert.connected.north for insert.concept.threat-and', 'insert.roundedBox for insert.concept.threat-or', 'theme.hand-drawn for the row under it', 'view.bundles for insert.concept.net-switch', 'view.bundles for the row under it', 'view.wireframe for the row under it', 'insert.legend for insert.concept.threat-legend', 'insert.legend for the row under it', 'style.zoneDash for the row under it', 'style.zoneDash for phase.chipCorner', 'shape.setState for the row under it', 'insert.concept.azure-static-web-apps for the row under it', 'look.label.billboard for the row under it', 'look.label.flat for the row under it', 'look.label.drawing for the row under it', 'file.embed for the row under it', 'file.embed for deliver.document.save'])
  })

  it('holds after an article as without one: “a layer” goes to the layer above while there is one, and adds one where there is none', () => {
    // On the way to it too, with where it goes said after it, in capitals and with a slip.
    for (const typed of ['a layer', 'a la', 'a layer above', 'an above layer', 'A LAYER', 'a layr']) expect(found(layers, typed).slice(0, 2), typed).toEqual(['layer.up', 'layer.addAbove'])
    canGoUp = false
    for (const typed of ['a layer', 'a layer above']) expect(found(layers, typed)[0], typed).toBe('layer.addAbove')
  })

  it('has no end where its row changes the drawing: whatever lists both rows goes to the layer above while there is one', () => {
    const asTheAppHasThem = [
      command('layer.addAbove', 'Add layer above', { keywords: 'new create sheet storey floor level tier up' }),
      command('layer.up', 'Go to the layer above', { enabled: () => canGoUp, keywords: 'active next upper switch select storey' }),
    ]
    for (const typed of ['above layer', 'above', 'abo', 'above l', 'abo layer', 'up a layer', 'storey above', 'layer above layer', 'above above']) expect(found(asTheAppHasThem, typed), typed).toEqual(['layer.up', 'layer.addAbove'])
    canGoUp = false
    for (const typed of ['above layer', 'above', 'up a layer']) expect(found(asTheAppHasThem, typed)[0], typed).toBe('layer.addAbove')
    // What asks for a layer to be made finds no row that walks: the row's own words.
    canGoUp = true
    for (const typed of ['new layer above', 'add layer above']) expect(found(asTheAppHasThem, typed), typed).toEqual(['layer.addAbove'])
  })

  it('“layer” alone, and on the way to it, asks for a layer: the row that hides the one in hand is second', () => {
    for (const typed of ['lay', 'layer']) expect(found(layerInHand, typed).slice(0, 2), typed).toEqual(['layer.addAbove', 'layer.toggleVisible'])
    // One step and no second: the row put first does not step aside in its turn.
    expect(found(layerInHand, 'layer a')[0]).toBe('layer.up')
  })

  it('“next layer” names the walk and nothing else: it leads greyed where there is no layer above, and Enter does nothing', () => {
    expect(found(layerInHand, 'next layer').slice(0, 2)).toEqual(['layer.up', 'layer.colour.next'])
    canGoUp = false
    expect(listed(splitDefs(layerInHand), 'next layer').slice(0, 2).map((row) => [row.command.id, row.enabled])).toEqual([
      ['layer.up', false],
      ['layer.colour.next', true],
    ])
    expect(found(layerInHand, 'next layer colour')[0]).toBe('layer.colour.next')
  })

  it('walks for whatever lists both rows, a word cut short, the other order and a word said twice; “layer colour” finds no row that walks', () => {
    for (const typed of ['nex layer', 'layer next', 'layer nex', 'next next layer', 'layer next layer']) expect(found(layerInHand, typed)[0], typed).toBe('layer.up')
    expect(found(layerInHand, 'layer colour')[0]).toBe('layer.colour.next')
  })

  it('“rename” and “name” mean the one shape or connector that is selected, and the layer or the dialog with none', () => {
    expect([found(names, 'rename')[0], found(names, 'name')[0]]).toEqual(['layer.rename', 'select.byName'])
    selected = 1
    expect([found(names, 'ren')[0], found(names, 'rename')[0], found(names, 'name')[0]]).toEqual(['edit.text', 'edit.text', 'edit.text'])
    expect([found(names, 'rename layer')[0], found(names, 'by name')[0]]).toEqual(['layer.rename', 'select.byName'])
  })

  it('steps aside for the first of its pairs that holds: a connector by a name for one shape, between them for several', () => {
    expect(found(connectors, 'connect')[0]).toBe('tool.connect')
    selected = 1
    for (const typed of ['connect', 'link', 'arrow', 'line']) expect(found(connectors, typed).slice(0, 2), typed).toEqual(['insert.connectTo', 'tool.connect'])
    // “arrow to” goes on to the other shape's name: the dialog leads on the way there too, where the tool led from the “t” on.
    for (const typed of ['arrow t', 'arrow to', 'line to']) expect(found(connectors, typed).slice(0, 2), typed).toEqual(['insert.connectTo', 'tool.connect'])
    // The tool by its own name is the tool.
    expect(found(connectors, 'connector')[0]).toBe('tool.connect')
    selected = 2
    for (const typed of ['connect', 'link', 'arrow', 'line']) expect(found(connectors, typed).slice(0, 2), typed).toEqual(['insert.connector', 'tool.connect'])
  })

  it('“arrow” and “line” mean the connector that is selected: its arrowheads and its colours lead, also with shapes selected beside it', () => {
    const defs = [...connectors, ...ofAConnector]
    expect([found(defs, 'arrow')[0], found(defs, 'line')[0]]).toEqual(['tool.connect', 'tool.connect'])
    for (selected of [0, 1, 2]) {
      connectorsSelected = 1
      expect(found(defs, 'arrow').slice(0, 2), `arrow, ${selected} shapes`).toEqual(['style.cycleArrows', 'tool.connect'])
      expect(found(defs, 'line').slice(0, 2), `line, ${selected} shapes`).toEqual(['style.line.ink', 'tool.connect'])
    }
    // With shapes alone a connector is still drawn between them.
    connectorsSelected = 0
    expect(found(defs, 'arrow')[0]).toBe('insert.connector')
  })

  it('“colour” with nothing selected is the canvas’s; with a connector selected its own colours can run, and the list is what it was', () => {
    expect(found(colours, 'colour').slice(0, 2)).toEqual(['view.background.custom', 'edit.mark'])
    connectorsSelected = 1
    expect(found(colours, 'colour').slice(0, 2)).toEqual(['edit.mark', 'style.line.ink'])
    selected = 1
    expect(found(colours, 'colour')[0]).toBe('edit.mark')
  })

  it('“bot” is on its way to “bottom” where shapes can be aligned: the list does not jump to the shape on the “t” and back', () => {
    const defs = [shape('agent', 'AI agent'), command('arrange.alignBottom', 'Align bottom', { group: 'Arrange', enabled: () => selected > 1 })]
    expect(found(defs, 'bot')).toEqual(['insert.concept.agent', 'arrange.alignBottom'])
    selected = 2
    for (const typed of ['bo', 'bot', 'bott']) expect(found(defs, typed)[0], typed).toBe('arrange.alignBottom')
    expect(found(defs, 'bot')).toEqual(['arrange.alignBottom', 'insert.concept.agent'])
  })

  it('takes what follows “go to” for a name where no row is found that “go to” are the own words of: the row that asks for one leads', () => {
    const scattered = command('story.fold', 'Go on: remove this caption and tell it with the step before', { enabled: off })
    expect(found([...goTo, scattered], 'go to the reviewer')).toEqual(['select.byName', 'story.fold'])
    expect(found(goTo, 'go to the reviewer')).toEqual(['select.byName'])
    // A shape whose second line the letters of “go” merely begin is no “go to” command: it stands under the row.
    const watchdog = shape('watchdog', 'Watchdog', { meta: { hint: 'Goes off when a person is late' } })
    expect(found([...goTo, watchdog], 'go to person')).toEqual(['select.byName', 'insert.concept.watchdog'])
    expect(alsoSaid(goTo, 'go to the reviewer')).toEqual({ 'select.byName': 'go to' })
  })

  it('“where is” with no one shape selected is on its way to a name: the greyed “What is this shape?” steps aside for the row that goes to something on the drawing', () => {
    const where = [
      command('whatIs.open', 'What is this shape?', { keywords: 'explanation card about neighbours connected inputs outputs where does map', enabled: () => selected === 1 }),
      command('select.byName', 'Select a shape by its name…', { keywords: 'find search go to jump locate where', meta: { hint: 'Type a name: it is selected and shown' } }),
    ]
    expect(listed(splitDefs(where), 'where is').map((row) => [row.command.id, row.enabled])).toEqual([
      ['select.byName', true],
      ['whatIs.open', false],
    ])
    expect(alsoSaid(where, 'where is')).toEqual({ 'select.byName': 'where is' })
    // With one shape selected the card's row can run and leads, as it always did.
    selected = 1
    expect(found(where, 'where is')).toEqual(['whatIs.open', 'select.byName'])
  })

  it('takes what follows “arrow to” for a name too, while one shape is selected: the dialog that connects it by a name leads', () => {
    selected = 1
    for (const typed of ['arrow to the reviewer', 'line to triage', 'connect to a queue']) expect(found(connectors, typed)[0], typed).toBe('insert.connectTo')
    expect(alsoSaid(connectors, 'arrow to the reviewer')).toEqual({ 'insert.connectTo': 'arrow to' })
    // With no shape to connect the dialog cannot run: nothing is found, as before.
    selected = 0
    expect(found(connectors, 'arrow to the reviewer')).toEqual([])
  })

  it('keeps that row first from “arrow” to the last letter of the name: nothing but a name follows “arrow to”, and the list does not jump while it is typed', () => {
    selected = 1
    const whole = 'arrow to the reviewer'
    for (let length = 'arrow'.length; length <= whole.length; length++) expect(found(connectors, whole.slice(0, length))[0], whole.slice(0, length)).toBe('insert.connectTo')
  })

  it('carries the name on the row, as it was typed and with no article before it: the dialog its command opens begins with it', () => {
    selected = 1
    const nameOn = (defs: readonly CommandDef[], typed: string) => listed(splitDefs(defs), typed)[0].name
    expect(['arrow to the reviewer', 'line to Triage', 'connect to a work queue', 'link to reviewer'].map((typed) => nameOn(connectors, typed))).toEqual(['reviewer', 'Triage', 'work queue', 'reviewer'])
    // No name yet: the words alone, or an article and no more.
    expect(['arrow to', 'arrow to ', 'arrow to the'].map((typed) => nameOn(connectors, typed))).toEqual([undefined, undefined, undefined])
    // After “go to” too; a view named there is the view, and no name goes with it.
    expect(nameOn(goTo, 'go to the reviewer')).toBe('reviewer')
    expect(nameOn(goTo, 'go to story')).toBeUndefined()
  })

  it('leaves a wording after “go to” that finds a row by its words what it was: a view, and a greyed row where its name puts it', () => {
    expect(found(goTo, 'go to story')[0]).toBe('factory.view.story')
    const greyed = command('build.nextFix', 'Go to the next thing to fix', { enabled: off })
    expect(found([...goTo, greyed], 'go to the next thing')).toEqual(['build.nextFix'])
    inBasic()
    expect(found(goTo, 'go to the reviewer')).toEqual([])
  })

  it('searches once a key for a name after “go to”: the row that takes the name is one command’s, asked alone', () => {
    const all = splitDefs(goTo).map((command) => known(command))
    const searched: string[] = []
    const foundAs = (one: Known, typed: string) => {
      const how = foundHow(one, typed)
      return how ? [{ ...how, row: { command: one.command, enabled: true } }] : []
    }
    const search = (typed: string) => {
      searched.push(typed)
      return steppedAside(inOrder(solidOnly(all.flatMap((one) => foundAs(one, typed))), typed), typed, find)
    }
    const find = (id: string, typed: string) => all.filter((one) => one.command.id === id).flatMap((one) => foundAs(one, typed)).at(0)
    const typings = ['go to', 'go to b', 'go to the revie', 'go to the reviewer']
    const first = typings.map((typed) => aNameAfter(typed, search, find)[0].row.command.id)
    expect(first).toEqual(['select.byName', 'factory.view.build', 'select.byName', 'select.byName'])
    expect(searched).toEqual(typings)
  })

  it('asks alone a command that only its words whole find, on the way to them: “rob” is AI agent, as “robot” will be, and the theme is second', () => {
    const theme = command('theme.factory-floor', 'Shape theme: Factory floor', { meta: { hint: 'The concepts as equipment on a factory floor: robots, operators, machines and stations.' } })
    const robots = [theme, shape('agent', 'AI agent')]
    for (const typed of ['rob', 'robo', 'robot', 'robots']) expect(found(robots, typed), typed).toEqual(['insert.concept.agent', 'theme.factory-floor'])
    expect(alsoSaid(robots, 'rob')).toEqual({ 'insert.concept.agent': 'robot' })
    // A greyed shape takes no place, and Basic's list is what it was.
    expect(found([theme, shape('agent', 'AI agent', { enabled: off })], 'rob')).toEqual(['theme.factory-floor'])
    inBasic()
    expect(found(robots, 'rob')).toEqual(['theme.factory-floor'])
  })

  it('names another command, never itself, and has an end wherever a name follows its words or its command is asked alone', () => {
    expect(STEPS_ASIDE.filter((pair) => pair.for === pair.aside)).toEqual([])
    expect(STEPS_ASIDE.filter((pair) => pair.thenAName && !pair.upTo)).toEqual([])
    // The row that takes a name leads while it can run (`aNameAfter`): its pair says no other when.
    expect(STEPS_ASIDE.filter((pair) => pair.thenAName && pair.when !== 'while the other can run')).toEqual([])
    expect(STEPS_ASIDE.filter((pair) => pair.unless === pair.for)).toEqual([])
    // Held off by ITS OWN command, a pair says "it steps aside only while it cannot run, and leads once it can": only a pair for the row under it may.
    expect(STEPS_ASIDE.filter((pair) => pair.unless === pair.aside && pair.for !== THE_ROW_UNDER_IT)).toEqual([])
    // A command that is asked alone takes the place while it can run, on the way to its pair's words: no other when, and an end.
    expect(STEPS_ASIDE.filter((pair) => pair.askedAlone && (pair.when !== 'while the other can run' || !pair.upTo))).toEqual([])
  })
})

describe('a family that stands behind while it cannot run', () => {
  const defs = (selected: boolean): CommandDef[] => [
    command('diagram.moveInto', 'Move into the diagram inside…', { enabled: () => selected }),
    command('focus.layers', 'Move the keyboard into the Layers panel'),
  ]

  it('greyed, stands after what was found before it came; where nothing else is found it is the one row, greyed', () => {
    expect(found(defs(false), 'move into')).toEqual(['focus.layers', 'diagram.moveInto'])
    expect(found(defs(false), 'move into the diagram')).toEqual(['diagram.moveInto'])
  })

  it('stands where its name puts it once it can run', () => {
    expect(found(defs(true), 'move into')).toEqual(['diagram.moveInto', 'focus.layers'])
  })
})

describe('the two commands of the switch between the advanced UI and the simple one stand behind while they cannot run', () => {
  // “Advanced” is the name of the way back, “Classic” the name it had, and “Simple” the name of the way there: each word led with another row before the two came.
  const defs = (simpleInUse: boolean): CommandDef[] => [
    command('view.shell.lean', USE_SIMPLE, { enabled: () => !simpleInUse, meta: { names: USE_SIMPLE_NAMES } }),
    command('view.shell.full', USE_CLASSIC, { enabled: () => simpleInUse, meta: { names: USE_CLASSIC_NAMES } }),
    command('theme.classic', 'Shape theme: Classic shapes'),
    command('factory.interface.basic', 'Use the Basic interface', { keywords: 'simple classic' }),
  ]

  it('greyed, the way to the interface in use stands after what its word found before it came, and Enter never meets it first', () => {
    expect(found(defs(false), 'classic')).toEqual(['theme.classic', 'factory.interface.basic', 'view.shell.full'])
    expect(found(defs(true), 'simple')).toEqual(['factory.interface.basic', 'view.shell.lean'])
  })

  it('each leads for its word where it can run', () => {
    expect(found(defs(false), 'simple')[0]).toBe('view.shell.lean')
    for (const name of ['classic', 'advanced']) expect(found(defs(true), name)[0], name).toBe('view.shell.full')
  })
})

describe('a command that came later steps aside for the row under it', () => {
  // “Put in…” is the shortest title that begins with “pu” and with “put”.
  const defs = [command('shape.putIn', 'Put in…', { group: 'Insert' }), shape('pull-request', 'Pull request'), command('view.windowBack', 'Put the window back as it opens')]

  it('on the way to its title what led before it came leads, and it stands right under', () => {
    expect(found(defs, 'pu').slice(0, 2)).toEqual(['insert.concept.pull-request', 'shape.putIn'])
    expect(found(defs, 'put')).toEqual(['view.windowBack', 'shape.putIn'])
  })

  it('leads from the second word of its title on', () => {
    expect(found(defs, 'put i')[0]).toBe('shape.putIn')
    expect(found(defs, 'put in')[0]).toBe('shape.putIn')
  })

  it('leads where it is the one row found', () => {
    expect(found([defs[0]], 'put')).toEqual(['shape.putIn'])
  })
})

describe('a family that stands behind until its own word is typed', () => {
  // “Next tab” and “Go to tab 1” are the shorter titles: by their names alone they lead for “next” and for “go to”.
  const defs = [
    command('tabs.next', 'Next tab', { group: 'File' }),
    command('run.stepForward', 'Next step', { group: 'Factory' }),
    command('tabs.go.1', 'Go to tab 1', { group: 'File', enabled: off }),
    command('factory.view.observe', 'Go to Observe', { group: 'Factory' }),
  ]

  it('stands after everything else that was found while the word is not typed, whether or not it can run', () => {
    expect(found(defs, 'next')).toEqual(['run.stepForward', 'tabs.next'])
    expect(found(defs, 'go to')).toEqual(['factory.view.observe', 'tabs.go.1'])
  })

  it('stands where its name puts it once the word is typed whole, greyed too', () => {
    expect(found(defs, 'next tab')).toEqual(['tabs.next'])
    expect(found(defs, 'go to tab')).toEqual(['tabs.go.1'])
    expect(found(defs, 'tab')).toEqual(['tabs.next', 'tabs.go.1'])
  })

  it('is still the one row found while the word is being typed', () => {
    expect(found(defs, 'next ta')).toEqual(['tabs.next'])
  })

  it('holds in Basic too: the list there is what it was', () => {
    inBasic()
    expect(found(defs, 'next')).toEqual(['run.stepForward', 'tabs.next'])
  })
})

describe('the two commands of the flags on what others changed step aside for the row under them', () => {
  const words = 'flag flags changed changes'
  const defs = [
    command('flags.next', 'Go to the next flag', { group: 'Edit', keywords: words, enabled: off }),
    command('flags.clear', 'Clear flags', { group: 'Edit', keywords: words, enabled: off }),
    command('file.repairs', 'Download the list of what was repaired', { keywords: 'warnings fixed changed report problems opened file text', enabled: off }),
    command('file.recent.clear', 'Clear the list of what was opened lately', { enabled: off }),
    command('build.finding.next', 'Go to the next finding', { enabled: off }),
  ]

  it('“clear”, “next f” and “changed” keep the row that led before they came, in both interfaces; their own words lead with them', () => {
    for (const basic of [false, true]) {
      if (basic) inBasic()
      expect(found(defs, 'clear').slice(0, 2), `clear, Basic: ${basic}`).toEqual(['file.recent.clear', 'flags.clear'])
      expect(found(defs, 'next f').slice(0, 2), `next f, Basic: ${basic}`).toEqual(['build.finding.next', 'flags.next'])
      expect(found(defs, 'go to the next').slice(0, 2), `go to the next, Basic: ${basic}`).toEqual(['build.finding.next', 'flags.next'])
      // Two that came together and both stood above the row that led: they stand under it, in the table's order.
      expect(found(defs, 'changed'), `changed, Basic: ${basic}`).toEqual(['file.repairs', 'flags.next', 'flags.clear'])
      expect(found(defs, 'clear flags')[0]).toBe('flags.clear')
      expect(found(defs, 'next flag')[0]).toBe('flags.next')
      expect(found(defs, 'flags').slice(0, 2)).toEqual(['flags.clear', 'flags.next'])
    }
  })
})

describe('the two commands of a start point and an end point step aside on the way to their titles', () => {
  const defs = [
    command('startEnd.end', 'Set end point', { keywords: 'end point finish chequered checkered flag', enabled: off }),
    command('startEnd.start', 'Set start point', { keywords: 'start point flag go', enabled: off }),
    command('view.startView', 'Set this view as the start view'),
    command('arrange.dropToLayer', 'Set down on its layer', { enabled: off }),
    command('file.export.pptx', 'Export as PowerPoint'),
  ]

  it('“set” and “point” keep the row that led before the two came, and the two stand under it; “set start” is the start view; their own words lead with them', () => {
    for (const basic of [false, true]) {
      if (basic) inBasic()
      // Two that came together: both stand under the row that led, in the table's order.
      expect(found(defs, 'set').slice(0, 3), `set, Basic: ${basic}`).toEqual(['arrange.dropToLayer', 'startEnd.start', 'startEnd.end'])
      expect(found(defs, 'point'), `point, Basic: ${basic}`).toEqual(['file.export.pptx', 'startEnd.start', 'startEnd.end'])
      // A pair with a beginning: not at “set s”, from “set st” up to “set start”, and no further.
      expect(found(defs, 'set s')[0], `set s, Basic: ${basic}`).toBe('startEnd.start')
      expect(found(defs, 'set st').slice(0, 2), `set st, Basic: ${basic}`).toEqual(['view.startView', 'startEnd.start'])
      expect(found(defs, 'set start').slice(0, 2), `set start, Basic: ${basic}`).toEqual(['view.startView', 'startEnd.start'])
      expect(found(defs, 'set start p')[0]).toBe('startEnd.start')
      expect(found(defs, 'set e')[0]).toBe('startEnd.end')
      expect(found(defs, 'start point')[0]).toBe('startEnd.start')
      expect(found(defs, 'end point')[0]).toBe('startEnd.end')
    }
  })
})

describe('the commands of a shape’s two colours take no row that led before they came', () => {
  const defs = [
    command('shape.coloursAsDrawn', 'Colours as drawn', { group: 'Style', keywords: 'colors picture icon mark', enabled: off }),
    command('shape.colours', 'Background and text colours…', { group: 'Style', keywords: 'background text colour color fill', enabled: off }),
    command('style.line.ink', 'Line colour: Ink', { group: 'Style', keywords: 'line stroke', enabled: off }),
    command('help.tutorial.drawing', 'Learn: your first drawing', { keywords: 'tutorial lesson' }),
  ]

  it('“col” and “draw” keep the row that led, the command right under it; “colours as” and “drawn” are its own words, in both interfaces', () => {
    for (const basic of [false, true]) {
      if (basic) inBasic()
      expect(found(defs, 'col').slice(0, 2), `col, Basic: ${basic}`).toEqual(['style.line.ink', 'shape.coloursAsDrawn'])
      expect(found(defs, 'draw').slice(0, 2), `draw, Basic: ${basic}`).toEqual(['help.tutorial.drawing', 'shape.coloursAsDrawn'])
      expect(found(defs, 'colours as')[0], `colours as, Basic: ${basic}`).toBe('shape.coloursAsDrawn')
      expect(found(defs, 'drawn')[0], `drawn, Basic: ${basic}`).toBe('shape.coloursAsDrawn')
    }
  })
})

describe('the commands that colour a shape’s text stand behind until one of their own words is typed', () => {
  const defs = [
    command('style.text.ink', 'Text colour: Ink', { group: 'Style', keywords: 'text colour color ink letter name mark font ink' }),
    command('style.line.ink', 'Line colour: Ink', { group: 'Style', keywords: 'line stroke', enabled: off }),
  ]

  it('“colou” leads with the row that led before they came, greyed too, in both interfaces; a word of theirs typed whole and they stand where their names put them', () => {
    for (const basic of [false, true]) {
      if (basic) inBasic()
      expect(found(defs, 'colou'), `colou, Basic: ${basic}`).toEqual(['style.line.ink', 'style.text.ink'])
      expect(found(defs, 'text colou')[0], `text colou, Basic: ${basic}`).toBe('style.text.ink')
      expect(found(defs, 'colour'), `colour, Basic: ${basic}`).toEqual(['style.text.ink', 'style.line.ink'])
    }
  })
})

describe('the two commands of the live AWS take no row that led before they came', () => {
  const defs = [
    command('aws.standsFor', 'Say what this stands for', { group: 'Factory' }),
    command('aws.playRecorded', 'Play what was recorded', { group: 'Factory', keywords: 'live events' }),
    command('help.shortcuts', 'Keys', { keywords: 'bindings bind' }),
    shape('aws-context', 'AWS account', { keywords: 'aws' }),
    shape('dreaming', 'Dreaming', { keywords: 'replay' }),
    command('run.toggle', 'Play the work'),
  ]

  it('“bind”, “aws” and “replay” are the rows that led, the command right under each; the words of a title lead with it', () => {
    expect(found(defs, 'bind')).toEqual(['help.shortcuts', 'aws.standsFor'])
    expect(found(defs, 'aws').slice(0, 2)).toEqual(['insert.concept.aws-context', 'aws.standsFor'])
    expect(found(defs, 'replay')).toEqual(['insert.concept.dreaming', 'aws.playRecorded'])
    expect(found(defs, 'play the').slice(0, 2)).toEqual(['run.toggle', 'aws.playRecorded'])
    expect(found(defs, 'stands for')[0]).toBe('aws.standsFor')
    expect(found(defs, 'play what was rec')[0]).toBe('aws.playRecorded')
  })
})

describe('the command of the whole list of recent diagrams takes no row that led before it came', () => {
  const defs = [
    command('file.recent.all', 'All recent ones…', { group: 'File', keywords: 'diagrams every whole older', enabled: off }),
    command('file.recent.1', 'Reopen recent diagram 1', { group: 'File', keywords: 'restore open diagrams' }),
    command('select.all', 'Select all'),
  ]

  it('“recent diagrams” is the newest diagram and “all” the row that selects, the command right under each; “all recent” leads with it; in Basic too', () => {
    expect(found(defs, 'recent diagrams')).toEqual(['file.recent.1', 'file.recent.all'])
    expect(found(defs, 'all')).toEqual(['select.all', 'file.recent.all'])
    expect(found(defs, 'all recent')[0]).toBe('file.recent.all')
    inBasic()
    expect(found(defs, 'recent diagrams'), 'in Basic').toEqual(['file.recent.1', 'file.recent.all'])
  })
})

describe('the command of a zone’s walls takes no row that led before it came, and “wall” is its own', () => {
  const defs = [
    command('settings.zoneWalls', 'Walls of a zone…', { group: 'File', keywords: 'wall size thicker thinner' }),
    command('view.fitSelection', 'Zoom to selection', { keywords: 'frame focus' }),
    command('arrange.taller', 'Make taller', { keywords: 'thicker higher' }),
    command('shape.putIn', 'Put in…', { keywords: 'zone wall' }),
  ]

  it('“frame” and “thicker” are the rows that led, the command right under each; “wall” and “enclosure” lead with it', () => {
    expect(found(defs, 'frame')).toEqual(['view.fitSelection', 'settings.zoneWalls'])
    expect(found(defs, 'thicker')).toEqual(['arrange.taller', 'settings.zoneWalls'])
    expect(found(defs, 'wall')[0]).toBe('settings.zoneWalls')
    expect(found(defs, 'enclosure')).toEqual(['settings.zoneWalls'])
  })
})

describe('the commands of a person’s own shapes take no row that led before they came', () => {
  const defs = [
    command('insert.asPicture', 'Add flat', { group: 'Insert', keywords: 'picture image photo', enabled: off }),
    command('explain.showPicture', 'Show the picture of the explanation large', { keywords: 'image screenshot' }),
    command('insert.keepShape', 'Keep with mine', { group: 'Insert', keywords: 'save store reuse', enabled: off }),
    command('layer.focusToggle', 'Keep only this layer in view'),
  ]

  it('“picture” and “keep” are the rows that led, the new command right under each; a phrase of its own leads with it; in Basic too', () => {
    expect(found(defs, 'picture')).toEqual(['explain.showPicture', 'insert.asPicture'])
    expect(found(defs, 'keep')).toEqual(['layer.focusToggle', 'insert.keepShape'])
    expect(found(defs, 'add flat')[0]).toBe('insert.asPicture')
    expect(found(defs, 'keep with mine')[0]).toBe('insert.keepShape')
    inBasic()
    expect(found(defs, 'picture'), 'in Basic').toEqual(['explain.showPicture', 'insert.asPicture'])
  })

  it('“picture” with the chooser of a canvas picture in the list: the picture of an explanation leads while it can be shown large, the chooser while it cannot; in Basic too', () => {
    let inHand = true
    const withChooser = [
      command('insert.asPicture', 'Add as a picture instead', { group: 'Insert', keywords: 'flat image photo', enabled: off }),
      command('view.background.picture', 'Choose a canvas picture…', { keywords: 'background image wallpaper tile photo' }),
      command('explain.showPicture', 'Show the explanation’s picture large', { keywords: 'picture image screenshot photo large', enabled: () => inHand }),
    ]
    for (const typed of ['pictu', 'picture', 'a picture']) expect(found(withChooser, typed), typed).toEqual(['explain.showPicture', 'insert.asPicture', 'view.background.picture'])
    expect(found(withChooser, 'canvas picture')).toEqual(['view.background.picture'])
    inHand = false
    for (const typed of ['pictu', 'picture', 'a pictu', 'a picture']) expect(found(withChooser, typed), `${typed}, nothing in hand`).toEqual(['view.background.picture', 'insert.asPicture', 'explain.showPicture'])
    inBasic()
    expect(found(withChooser, 'picture'), 'in Basic, nothing in hand').toEqual(['view.background.picture', 'insert.asPicture', 'explain.showPicture'])
    inHand = true
    expect(found(withChooser, 'picture'), 'in Basic').toEqual(['explain.showPicture', 'insert.asPicture', 'view.background.picture'])
  })
})

describe('the commands of the phases stand behind until a word of theirs is typed, and “phase” alone is the shape', () => {
  const start = command('phase.start', 'Give this drawing its phases', { group: 'Factory', keywords: 'phase phases before after roadmap' })
  const remove = command('phase.remove', 'Remove this phase…', { group: 'Factory', keywords: 'phase phases before after roadmap', enabled: off })
  const clear = command('view.startView.clear', 'Remove the start view', { enabled: off })
  const stage = shape('factory-stage', 'Stage of a factory', { meta: { names: ['Phase'] } })

  it('“remove” is the row that led, the phases’ row after it; “phases” leads with the command that starts them; “phase” is the shape, that command right under it', () => {
    expect(found([remove, start, clear], 'remove')).toEqual(['view.startView.clear', 'phase.remove'])
    expect(found([remove, start, clear], 'phases')[0]).toBe('phase.start')
    expect(found([remove, start, stage], 'phase').slice(0, 2)).toEqual(['insert.concept.factory-stage', 'phase.start'])
    expect(found([remove, start, clear], 'remove this phase')[0]).toBe('phase.remove')
  })
})

describe('the command of the roadmap stands behind until “roadmap” is typed', () => {
  const roadmap = command('roadmap.show', 'Open the roadmap', { group: 'Factory', keywords: 'timeline plan cost' })
  const dock = command('factory.dock', 'Show or hide the timeline')

  it('“timeline” is the row that led, the roadmap’s row after it; “roadmap” leads with it', () => {
    expect(found([roadmap, dock], 'timeline')).toEqual(['factory.dock', 'roadmap.show'])
    expect(found([roadmap, dock], 'roadmap')[0]).toBe('roadmap.show')
  })
})

describe('the command of the gallery of patterns takes no row that led before it came', () => {
  const patterns = command('file.patterns', 'Start from a ready-made one…', { group: 'File', keywords: 'pattern questions reference factory' })
  const stream = command('factory.stream', 'Play it all from the start')
  const inbox = shape('inbox', 'Inbox', { keywords: 'questions' })

  it('“start from” and “questions” are the rows that led, the command right under each; “patterns” and “reference factory” lead with it; in Basic too', () => {
    expect(found([patterns, stream, inbox], 'start from')).toEqual(['factory.stream', 'file.patterns'])
    expect(found([patterns, stream, inbox], 'questions')).toEqual(['insert.concept.inbox', 'file.patterns'])
    expect(found([patterns, stream, inbox], 'patterns')[0]).toBe('file.patterns')
    expect(found([patterns, stream, inbox], 'reference factory')[0]).toBe('file.patterns')
    inBasic()
    expect(found([patterns, stream, inbox], 'start from'), 'in Basic').toEqual(['factory.stream', 'file.patterns'])
    expect(found([patterns, stream, inbox], 'patterns')[0], 'in Basic').toBe('file.patterns')
  })
})

describe('the commands of the decisions take no row that led before they came', () => {
  const defs = [
    command('decisions.add', 'Add a ruling…', { group: 'Edit', keywords: 'ADR why' }),
    command('decisions.open', 'Rulings…', { group: 'Edit', keywords: 'ADR why' }),
    shape('decision', 'Decision'),
    shape('decision-model', 'Decision model'),
    shape('product-person', 'Product person', { keywords: 'why' }),
  ]

  it('“decision” is the shape of that name, the two commands right under it and over the next shape; their own words lead with them', () => {
    expect(found(defs, 'decision')).toEqual(['insert.concept.decision', 'decisions.add', 'decisions.open', 'insert.concept.decision-model'])
    expect(found(defs, 'why').slice(0, 3)).toEqual(['insert.concept.product-person', 'decisions.add', 'decisions.open'])
    expect(found(defs, 'adr')[0]).toBe('decisions.add')
    expect(found(defs, 'rulings')[0]).toBe('decisions.open')
  })
})

describe('the commands of the design document stand behind until “document” is typed', () => {
  const save = command('deliver.document.save', 'Save the write-up of the design', { group: 'File', keywords: 'design document report' })
  const open = command('deliver.document', 'Write-up of the design…', { group: 'File', keywords: 'design document report' })
  const panel = command('factory.panel', 'Show or hide the Design panel')
  const pdf = command('file.export.pdf', 'Export as PDF', { keywords: 'document' })

  it('“design” is the row that led, the document’s rows after it; “design document” leads with the command that saves it; “document” alone is the export, the two under it', () => {
    expect(found([open, save, panel], 'design')).toEqual(['factory.panel', 'deliver.document', 'deliver.document.save'])
    expect(found([open, save, panel], 'design document').slice(0, 2)).toEqual(['deliver.document.save', 'deliver.document'])
    expect(found([open, save, pdf], 'document')[0]).toBe('file.export.pdf')
  })
})

describe('the command that gives shapes a team takes no row that led, and “team” is its own while it can run', () => {
  const lens = command('factory.lens.teams', 'Lens of who owns what', { group: 'Factory', keywords: 'teams' })
  const teams = shape('teams', 'Teams')
  const breakpoint = command('debug.breakpoint', 'Set a breakpoint', { enabled: off })
  const zone = command('insert.zone', 'Insert a zone', { keywords: 'swimlane' })
  const setTeam = (enabled: boolean) => command('teams.set', 'Set a team…', { group: 'Factory', keywords: 'team owner swimlane', ...(enabled ? {} : { enabled: off }) })

  it('“set” and “swimlane” are the rows that led, the command right under each, whether or not it can run', () => {
    for (const enabled of [true, false]) {
      expect(found([setTeam(enabled), breakpoint, zone], 'set'), `can run: ${enabled}`).toEqual(['debug.breakpoint', 'teams.set'])
      expect(found([setTeam(enabled), breakpoint, zone], 'swimlane'), `can run: ${enabled}`).toEqual(['insert.zone', 'teams.set'])
    }
  })

  it('“team” leads with the command while it can run, the shape of that name right under it; greyed, it stands under the shape', () => {
    expect(found([setTeam(true), teams, lens], 'team').slice(0, 2)).toEqual(['teams.set', 'insert.concept.teams'])
    expect(found([setTeam(false), teams, lens], 'team').slice(0, 2)).toEqual(['insert.concept.teams', 'teams.set'])
  })

  it('“teams” leads with the lens, the shape right under it, whether or not the command can run', () => {
    for (const enabled of [true, false]) expect(found([setTeam(enabled), teams, lens], 'teams').slice(0, 2), `can run: ${enabled}`).toEqual(['factory.lens.teams', 'insert.concept.teams'])
  })
})

describe('the lens of the teams has phrases of its own, and “who owns” is the command that gives shapes a team', () => {
  const lens = command('factory.lens.teams', 'Lens of who has what', { group: 'Factory' })
  const setTeam = command('teams.set', 'Set a team…', { group: 'Factory', keywords: 'owner', enabled: off })
  const teams = shape('teams', 'Teams')

  it('“by team”, “team lens” and “show teams” lead with the lens; “who owns” with the command, greyed or not', () => {
    for (const typed of ['by team', 'team lens', 'show teams']) expect(found([setTeam, teams, lens], typed)[0], typed).toBe('factory.lens.teams')
    expect(found([setTeam, teams, lens], 'who owns')[0]).toBe('teams.set')
  })
})

describe('the commands of the lanes stand behind until “lane”, “lanes” or “swimlanes” is typed', () => {
  const lanes = command('arrange.lanes.team', 'Arrange in rows of lanes', { group: 'Arrange', keywords: 'swimlane swimlanes my team' })
  const connect = command('agent.connect', 'Connect my agent')
  const reviewer = shape('reviewer-agent', 'Reviewer agent', { keywords: 'lane' })

  it('“my” is the row that led, the lanes’ row after it; “lanes” and “swimlanes” lead with it; “lane” alone is the shape, the command under it', () => {
    expect(found([lanes, connect], 'my')).toEqual(['agent.connect', 'arrange.lanes.team'])
    expect(found([lanes, connect], 'lanes')[0]).toBe('arrange.lanes.team')
    expect(found([lanes, connect], 'swimlanes')[0]).toBe('arrange.lanes.team')
    expect(found([lanes, reviewer], 'lane')).toEqual(['insert.concept.reviewer-agent', 'arrange.lanes.team'])
  })
})

describe('the command of the hand-offs between teams takes no row that led, and its questions lead with it', () => {
  const between = command('observe.look.between', 'Highlight where teams pass work on', { group: 'Factory', keywords: 'handoffs lens' })
  const role = command('build.role.next', 'Connector: next role', { keywords: 'handoffs', enabled: off })

  it('“handoffs” is the row that led, the command right under it; a question of its own leads with it', () => {
    expect(found([between, role], 'handoffs')).toEqual(['build.role.next', 'observe.look.between'])
    for (const typed of ['teams wait', 'who waits for whom', 'waits for another team']) expect(found([between, role], typed)[0], typed).toBe('observe.look.between')
  })
})

describe('the command that takes any file from a computer takes no row that led before it came', () => {
  const file = command('insert.file', 'Any file of yours…', { group: 'Insert', keywords: 'add attach upload pdf' })
  const artwork = command('insert.artwork', 'Add a drawing of your own…', { group: 'Insert', keywords: 'upload file svg' })
  const byName = command('select.byName', 'Go to anything…', { keywords: 'any find' })

  it('“any” and “upload a file” are the rows that led, the command right under each; “any file” and “attach a file” lead with it; in Basic too', () => {
    expect(found([file, artwork, byName], 'any').slice(0, 2)).toEqual(['select.byName', 'insert.file'])
    expect(found([file, artwork, byName], 'upload a file').slice(0, 2)).toEqual(['insert.artwork', 'insert.file'])
    expect(found([file, artwork, byName], 'any file')[0]).toBe('insert.file')
    expect(found([file, artwork, byName], 'attach a file')[0]).toBe('insert.file')
    inBasic()
    expect(found([file, artwork, byName], 'upload a file').slice(0, 2), 'in Basic').toEqual(['insert.artwork', 'insert.file'])
  })
})

describe('the command that adds files to a message takes no row that led before it came', () => {
  const addFiles = command('agent.addFiles', 'Add files to the message…', { group: 'Agent' })
  const artwork = command('insert.artwork', 'Add a drawing of your own…', { group: 'Insert', keywords: 'upload file svg' })

  it('“add file” and the way to it are the row that led, the command right under it; “add files” leads with it; in Basic too', () => {
    expect(found([addFiles, artwork], 'add f')).toEqual(['insert.artwork', 'agent.addFiles'])
    expect(found([addFiles, artwork], 'add file')).toEqual(['insert.artwork', 'agent.addFiles'])
    expect(found([addFiles, artwork], 'add files')[0]).toBe('agent.addFiles')
    inBasic()
    expect(found([addFiles, artwork], 'add file'), 'in Basic').toEqual(['insert.artwork', 'agent.addFiles'])
    expect(found([addFiles, artwork], 'add files')[0], 'in Basic').toBe('agent.addFiles')
  })
})

describe('the command that saves a held file takes no row that led before it came', () => {
  const download = command('file.download', 'Download it', { group: 'File', keywords: 'held stored', enabled: off })
  const repairs = command('file.repairs', 'Download the list of what was repaired', { group: 'File', enabled: off })
  const waits = command('factory.waits', 'Toggle the marks of work that waits', { keywords: 'held' })

  it('“download” and “held” are the rows that led, the command right under each; in Basic too', () => {
    expect(found([download, repairs, waits], 'download')).toEqual(['file.repairs', 'file.download'])
    expect(found([download, repairs, waits], 'held')).toEqual(['factory.waits', 'file.download'])
    inBasic()
    expect(found([download, repairs, waits], 'download'), 'in Basic').toEqual(['file.repairs', 'file.download'])
  })
})

describe('the command that saves a held file leads its own title while it can run and the row that led cannot', () => {
  const download = (enabled: boolean) => command('file.download', 'Download the held thing', { group: 'File', keywords: 'stored', ...(enabled ? {} : { enabled: off }) })
  const repairs = (enabled: boolean) => command('file.repairs', 'Download the list of what was repaired', { group: 'File', ...(enabled ? {} : { enabled: off }) })

  it('a file’s shape selected and no repaired list: the command leads, the greyed row under it; Enter saves the file', () => {
    for (const typed of ['download', 'download the held thing']) expect(found([download(true), repairs(false)], typed)[0], typed).toBe('file.download')
    expect(found([download(true), repairs(false)], 'download')).toEqual(['file.download', 'file.repairs'])
  })

  it('where the repaired list’s row can run it keeps its place, as it led; and where neither can run, too', () => {
    expect(found([download(true), repairs(true)], 'download')).toEqual(['file.repairs', 'file.download'])
    expect(found([download(false), repairs(true)], 'download')).toEqual(['file.repairs', 'file.download'])
    expect(found([download(false), repairs(false)], 'download')).toEqual(['file.repairs', 'file.download'])
  })
})

describe('the command of how long a shape’s card stays takes no row that led before it came', () => {
  const stay = command('settings.cardStay', 'How long a card stays…', { group: 'File', keywords: 'tooltip hover minimap' })
  const lift = command('arrange.liftUp', 'Lift up', { keywords: 'raise hover' })
  const explain = (enabled: boolean) => command('explain.write', 'Add an explanation…', { keywords: 'note comment caption tooltip', ...(enabled ? {} : { enabled: off }) })

  it('“hover” is the row that led, the command right under it; “minimap” leads with it; in Basic too', () => {
    expect(found([stay, lift, explain(false)], 'hover')).toEqual(['arrange.liftUp', 'settings.cardStay'])
    expect(found([stay, lift, explain(false)], 'minimap')).toEqual(['settings.cardStay'])
    inBasic()
    expect(found([stay, lift, explain(false)], 'hover'), 'in Basic').toEqual(['arrange.liftUp', 'settings.cardStay'])
  })

  it('“tooltip” leads with it while the row that adds an explanation cannot run, and with that row once it can', () => {
    expect(found([stay, lift, explain(false)], 'tooltip')).toEqual(['settings.cardStay', 'explain.write'])
    expect(found([stay, lift, explain(true)], 'tooltip')).toEqual(['explain.write', 'settings.cardStay'])
  })
})

describe('the commands of the interface’s text size lead for the words of their titles, and give way to a shape’s own rows only where those can run', () => {
  const size = command('settings.textSize', 'Size of the words of the interface…', { group: 'View', keywords: 'font accessibility text' })
  const larger = command('settings.textLarger', 'Larger words of the interface', { group: 'View', keywords: 'font accessibility text bigger' })
  const hide = command('view.ui', 'Hide or show the panels and bars', { keywords: 'interface' })
  const basic = command('factory.interface.basic', 'Use the plain interface')
  const zoomIn = command('view.zoomIn', 'Zoom in', { keywords: 'bigger', meta: { hint: 'The drawing. For the words of menus and panels: Larger words of the interface' } })
  const smaller = (enabled: boolean) => command('style.fontSmaller', 'Smaller text', { keywords: 'font size', ...(enabled ? {} : { enabled: off }) })

  it('“interface” is the rows that led, the text’s commands after them; in Basic too', () => {
    expect(found([size, hide, basic, smaller(false)], 'interface')).toEqual(['view.ui', 'factory.interface.basic', 'settings.textSize'])
    inBasic()
    expect(found([size, hide, basic, smaller(false)], 'interface'), 'in Basic').toEqual(['view.ui', 'factory.interface.basic', 'settings.textSize'])
  })

  it('“larger words” leads with its command though the zoom’s second line says the title too', () => {
    expect(found([zoomIn, larger, size], 'larger words')[0]).toBe('settings.textLarger')
    expect(found([zoomIn, larger, size], 'bigger')[0]).toBe('view.zoomIn')
  })

  it('“font size” and “text size” lead with the command while the shape’s row cannot run, and with the shape’s row once it can', () => {
    for (const typed of ['font size', 'text size']) {
      expect(found([size, smaller(false)], typed), typed).toEqual(['settings.textSize', 'style.fontSmaller'])
      expect(found([size, smaller(true)], typed), `${typed}, a shape selected`).toEqual(['style.fontSmaller', 'settings.textSize'])
    }
  })

  it('at a larger size “smaller text” leads with the command that makes the interface’s text smaller while the shape’s row cannot run', () => {
    const smallerText = command('settings.textSmaller', 'Smaller words of the interface', { group: 'View', keywords: 'font accessibility text' })
    expect(found([smaller(false), smallerText], 'smaller text')).toEqual(['settings.textSmaller', 'style.fontSmaller'])
    expect(found([smaller(true), smallerText], 'smaller text'), 'a shape selected').toEqual(['style.fontSmaller', 'settings.textSmaller'])
    expect(found([smaller(false), { ...smallerText, enabled: off }], 'smaller text'), 'at the usual size').toEqual(['style.fontSmaller', 'settings.textSmaller'])
  })

  it('at the largest size the words of making text larger lead with the command that opens the size: the first row that runs', () => {
    const largerText = (enabled: boolean) => command('settings.textLarger', 'Larger words of the interface', { group: 'View', keywords: 'font text bigger increase size', ...(enabled ? {} : { enabled: off }) })
    const shapes = (enabled: boolean) => command('style.fontLarger', 'Larger text', { keywords: 'font size bigger increase', ...(enabled ? {} : { enabled: off }) })
    for (const typed of ['larger text', 'increase font size']) {
      expect(found([shapes(false), largerText(false), size], typed)[0], `${typed}, at the largest size`).toBe('settings.textSize')
      expect(found([shapes(false), largerText(true), size], typed)[0], `${typed}, while the text can grow`).toBe('settings.textLarger')
      expect(found([shapes(true), largerText(true), size], typed)[0], `${typed}, a shape selected`).toBe('style.fontLarger')
    }
  })
})

describe('the command of a shape’s options leads “options” only while it can run', () => {
  const settings = command('file.settings', 'Choices of your own…', { group: 'File', keywords: 'preferences options' })
  const options = (enabled: boolean) => command('edit.options', 'Options…', { group: 'Edit', keywords: 'details fields', ...(enabled ? {} : { enabled: off }) })

  it('with nothing selected the row that led leads, the command right under it; with a shape selected the command leads; in Basic too', () => {
    for (const typed of ['options', 'option']) {
      expect(found([options(false), settings], typed), typed).toEqual(['file.settings', 'edit.options'])
      expect(found([options(true), settings], typed), `${typed}, a shape selected`).toEqual(['edit.options', 'file.settings'])
    }
    inBasic()
    expect(found([options(false), settings], 'options'), 'in Basic').toEqual(['file.settings', 'edit.options'])
  })
})

describe('the three commands of what scrolling does lead their own word and take no row that led before they came', () => {
  const FOUND_BY = 'scroll scrolling wheel magic smooth two fingers'
  const zooms = command('settings.scrollZooms', 'Scrolling zooms the page', { keywords: FOUND_BY, checked: () => true })
  const byDevice = command('settings.scrollByDevice', 'Scrolling by the device: a mouse or a track pad', { keywords: FOUND_BY })
  const pans = command('settings.scrollPans', 'Scrolling pans the page, like a track pad', { keywords: FOUND_BY })
  const three = [zooms, byDevice, pans]
  const choices = (enabled: boolean) => command('file.settings', 'Choices of your own…', { group: 'File', keywords: 'preferences mouse gestures track pad trackpad', ...(enabled ? {} : { enabled: off }) })
  const screen = command('view.fullScreen', 'Whole screen', { keywords: 'fullscreen maximise' })

  it('“scroll” and “scrolling” lead with the three; “scr” keeps the row of the whole screen, the three right under it', () => {
    for (const typed of ['scro', 'scroll', 'scrolling']) expect(found([screen, ...three], typed).sort(), typed).toEqual(['settings.scrollByDevice', 'settings.scrollPans', 'settings.scrollZooms'])
    expect(found([...three, screen], 'scr')[0]).toBe('view.fullScreen')
    expect(found([...three, screen], 'scr').slice(1).sort()).toEqual(['settings.scrollByDevice', 'settings.scrollPans', 'settings.scrollZooms'])
  })

  it('“mouse”, “track pad” and “pad” keep the row of a person’s own choices, in Basic too; a greyed row is not kept above the command', () => {
    for (const typed of ['mouse', 'track pad', 'pad']) expect(found([...three, choices(true)], typed)[0], typed).toBe('file.settings')
    expect(found([...three, choices(true)], 'mouse')).toEqual(['file.settings', 'settings.scrollByDevice'])
    expect(found([...three, choices(false)], 'mouse')).toEqual(['settings.scrollByDevice', 'file.settings'])
    inBasic()
    for (const typed of ['mouse', 'track pad', 'pad']) expect(found([...three, choices(true)], typed)[0], `${typed}, in Basic`).toBe('file.settings')
  })

  it('“mouse wheel”, “zoom with mouse” and “magic mouse” ask for the command that zooms, “two fingers” for the one that goes by the device; in Basic too', () => {
    for (const typed of ['mouse wheel', 'zoom with mouse', 'magic mouse']) expect(found([...three, choices(true)], typed)[0], typed).toBe('settings.scrollZooms')
    expect(found([...three, choices(true)], 'two fingers')[0]).toBe('settings.scrollByDevice')
    inBasic()
    expect(found([...three, choices(true)], 'zoom with mouse')[0], 'in Basic').toBe('settings.scrollZooms')
    expect(found([...three, choices(true)], 'two fingers')[0], 'in Basic').toBe('settings.scrollByDevice')
  })
})

describe('the seventh view: “phases” and “phases view” lead with the command that goes to it', () => {
  const view = command('factory.view.phases', 'Go to Phases', { group: 'Factory', keywords: 'view tab' })
  const start = command('phase.start', 'Give this drawing its stages', { group: 'Factory', keywords: 'phase phases before after' })

  // The stand-in is read with the old titles of the real `phase.start` (src/commands/oldTitles.ts): once “Phases” is its old title there (the view's seat's F11; ruling
  // 1238) the typed word is that title to the letter, and the pair of ./stepsAside.ts is what keeps the view's command first. It holds with that row and without it.
  it('the view’s command leads, the command that starts the phases right under it', () => {
    expect(found([start, view], 'phases')).toEqual(['factory.view.phases', 'phase.start'])
    expect(found([start, view], 'phases view')).toEqual(['factory.view.phases', 'phase.start'])
  })
})

describe('the names of a shape’s two fields of phases lead with their commands where those can run, and nowhere else', () => {
  const comesIn = (enabled: boolean) => command('phase.comesIn', 'Chosen shapes come in with a stage…', { group: 'Factory', keywords: 'phase phases settle', ...(enabled ? {} : { enabled: off }) })
  const always = (enabled: boolean) => command('phase.always', 'Set the chosen shapes in every phase', { group: 'Factory', keywords: 'phase phases', ...(enabled ? {} : { enabled: off }) })
  const what = (enabled: boolean) => command('whatIs.open', 'What is this thing?', { keywords: 'comes in feeds leads to', ...(enabled ? {} : { enabled: off }) })

  it('a drawing with phases, something selected: “come in”, “comes in”, “come in with”, “comes in with” lead with the command, the row that led right under it', () => {
    for (const typed of ['come in', 'comes in', 'come in with', 'comes in with']) expect(found([what(true), comesIn(true)], typed), typed).toEqual(['phase.comesIn', 'whatIs.open'])
  })

  it('no phases, or nothing selected: the row that led leads, and the list is what it was', () => {
    expect(found([what(true), comesIn(false)], 'come in')).toEqual(['whatIs.open', 'phase.comesIn'])
    expect(found([what(true), comesIn(false)], 'comes in')).toEqual(['whatIs.open'])
    expect(found([what(true), comesIn(false)], 'comes in with')).toEqual(['whatIs.open', 'phase.comesIn'])
    expect(found([what(false), comesIn(false)], 'comes in with')).toEqual(['whatIs.open', 'phase.comesIn'])
  })

  it('a greyed row is not kept above the command where it can run (two shapes selected); the letters before “come in” are what they were', () => {
    for (const typed of ['come in', 'comes in', 'comes in with']) expect(found([what(false), comesIn(true)], typed)[0], typed).toBe('phase.comesIn')
    expect(found([what(true), comesIn(true)], 'come')[0]).toBe('whatIs.open')
  })

  it('“set phase” leads with the command of the first field where it can run, the row that led right under it', () => {
    expect(found([always(true), comesIn(true)], 'set phase')).toEqual(['phase.comesIn', 'phase.always'])
    expect(found([always(false), comesIn(false)], 'set phase')).toEqual(['phase.always', 'phase.comesIn'])
  })
})

describe('the two commands of the phases’ window: each leads its words where it can run, stands behind where it cannot, and takes no row that led', () => {
  // Each has its own verbs among its keywords and they share the nouns alone; the second line of the one that hides names the chip without a verb: no word of showing finds it.
  const show = (enabled: boolean) => command('phase.window', 'Show the stages’ window', { group: 'Factory', keywords: 'phase phases as before show open bring back chip window', ...(enabled ? {} : { enabled: off }) })
  const hide = (enabled: boolean) => command('phase.windowHide', 'Hide the stages’ window', { group: 'Factory', keywords: 'phase phases hide close window', meta: { hint: 'Leaves a small chip' }, ...(enabled ? {} : { enabled: off }) })
  const everything = (enabled: boolean) => command('phase.everything', 'Show all phases together', { group: 'Factory', keywords: 'phase phases', ...(enabled ? {} : { enabled: off }) })
  const toTheView = command('factory.view.phases', 'Open the view of the phases', { group: 'Factory' })
  const back = command('view.windowBack', 'Put the window back', { keywords: 'restore' })
  // The three states of a drawing: the window away (it can be shown), in sight (it can be hidden), and no phases (neither can run).
  const away = [show(true), hide(false)]
  const inSight = [show(false), hide(true)]
  const noPhases = [show(false), hide(false)]

  it('“show phases”: with the window away the command that shows it leads; in sight and with no phases, the row that led', () => {
    expect(found([everything(true), ...away], 'show phases')).toEqual(['phase.window', 'phase.everything'])
    expect(found([everything(true), ...inSight], 'show phases')).toEqual(['phase.everything', 'phase.window'])
    expect(found([everything(false), ...noPhases], 'show phases')[0]).toBe('phase.everything')
    expect(found([everything(true), ...away], 'show all phases')).toEqual(['phase.everything'])
  })

  it('“hide phases”: only the command that hides says it: in sight it leads; away it is found greyed, alone or behind a row that can run', () => {
    expect(found(inSight, 'hide phases')).toEqual(['phase.windowHide'])
    expect(found(away, 'hide phases')).toEqual(['phase.windowHide'])
    const talk = command('factory.present', 'Give a talk', { group: 'Factory', keywords: 'hide phantom' })
    expect(found([...away, talk], 'hide pha')).toEqual(['factory.present', 'phase.windowHide'])
  })

  it('“open phases”: with the window away the command that shows it leads; in sight and with no phases, the row that goes to the view', () => {
    expect(found([toTheView, ...away], 'open phases').slice(0, 2)).toEqual(['phase.window', 'factory.view.phases'])
    expect(found([toTheView, ...inSight], 'open phases')[0]).toBe('factory.view.phases')
    expect(found([toTheView, ...noPhases], 'open phases')[0]).toBe('factory.view.phases')
  })

  it('“window” keeps the row that puts a window back in every state, the command that can run right under it', () => {
    expect(found([...away, back], 'window').slice(0, 2)).toEqual(['view.windowBack', 'phase.window'])
    expect(found([...inSight, back], 'window').slice(0, 2)).toEqual(['view.windowBack', 'phase.windowHide'])
    expect(found([...noPhases, back], 'window')[0]).toBe('view.windowBack')
  })

  it('no word of showing finds the command that hides: in sight “show phases window” leads with the row that led, the greyed command that shows after it', () => {
    const talk = command('factory.present', 'Give a talk', { group: 'Factory', keywords: 'show phantom' })
    expect(found([...inSight, talk], 'show pha')).toEqual(['factory.present', 'phase.window'])
    const choose = command('phase.start', 'Choose a stage', { group: 'Factory', keywords: 'phase phases', meta: { hint: 'Shows the stages’ window from every view' } })
    expect(found([...inSight, choose], 'show phases window')).toEqual(['phase.start', 'phase.window'])
    expect(found([...away, choose], 'show phases window')).toEqual(['phase.window', 'phase.start'])
    expect(found(inSight, 'show chip')).toEqual(['phase.window'])
  })

  it('“back as before” stays with the row that steps a run back, greyed or not: the command that shows says each word among its keywords', () => {
    const stepBack = (enabled: boolean) => command('debug.back', 'Step back once', { keywords: 'back as before', ...(enabled ? {} : { enabled: off }) })
    expect(found([...away, stepBack(false)], 'back as before')).toEqual(['debug.back', 'phase.window'])
    expect(found([...away, stepBack(true)], 'back as before')).toEqual(['debug.back', 'phase.window'])
    expect(found(away, 'bring back phases')).toEqual(['phase.window'])
  })
})

describe('a family that stands behind until its own word is typed and, while it cannot run, whatever is typed', () => {
  const mover = (enabled: boolean) => command('phase.windowMove', 'Move the stages’ window with the arrow keys', { group: 'Factory', keywords: 'phase phases move drag window bar', ...(enabled ? {} : { enabled: off }) })
  const toNext = command('focus.next', 'Go to the next part of the window', { keywords: 'bar move' })
  const connector = command('tool.connect', 'Arrow tool')

  it('while it can run it leads its own verb, and stands behind for every other word it says', () => {
    expect(found([mover(true), toNext], 'move window')).toEqual(['phase.windowMove', 'focus.next'])
    expect(found([mover(true), toNext], 'window bar')).toEqual(['focus.next', 'phase.windowMove'])
    expect(found([mover(true), connector], 'arrow')).toEqual(['tool.connect', 'phase.windowMove'])
  })

  it('while it cannot run it stands behind even with its own verb typed; where it is the one row it leads, greyed', () => {
    expect(found([mover(false), toNext], 'move window')).toEqual(['focus.next', 'phase.windowMove'])
    expect(found([mover(false)], 'move stages')).toEqual(['phase.windowMove'])
  })
})

describe('the command that talks to the agent leads for its own words while it can run, and “talk” is the shape that led', () => {
  const keys = command('help.singleKeys', 'Use single-key shortcuts', { keywords: 'voice speech control dictate' })
  const slack = shape('slack', 'Slack', { keywords: 'talk chat' })
  const listen = (enabled: boolean) => command('voice.listen', 'Talk with the helper', { group: 'Agent', keywords: 'dictate microphone', ...(enabled ? {} : { enabled: off }) })

  it('“dictate” leads with it while it can run; while it cannot, the row that led leads and it stands right under', () => {
    expect(found([listen(true), keys, slack], 'dictate')).toEqual(['voice.listen', 'help.singleKeys'])
    expect(found([listen(false), keys, slack], 'dictate')).toEqual(['help.singleKeys', 'voice.listen'])
    expect(found([listen(false), keys, slack], 'microphone')).toEqual(['voice.listen'])
  })

  it('“talk” is the shape that led, whether or not the command can run', () => {
    for (const enabled of [true, false]) expect(found([listen(enabled), keys, slack], 'talk'), `can run: ${enabled}`).toEqual(['insert.concept.slack', 'voice.listen'])
  })
})

describe('the microphone’s command is found by “voice”, “listen” and “hear” under the row that led', () => {
  const listen = (enabled: boolean) => command('voice.listen', 'Talk with the helper', { group: 'Agent', keywords: 'dictate microphone', ...(enabled ? {} : { enabled: off }) })
  const hearing = command('voice.hearing', 'What the page can hear…', { group: 'Agent', keywords: 'voice hearing listen sound' })
  const voice = shape('voice', 'Voice')

  it('the row that led keeps its place, the command right under it, whether or not it can run', () => {
    for (const enabled of [true, false]) {
      expect(found([listen(enabled), hearing, voice], 'voice'), `voice, can run: ${enabled}`).toEqual(['insert.concept.voice', 'voice.listen', 'voice.hearing'])
      expect(found([listen(enabled), hearing, voice], 'hear'), `hear, can run: ${enabled}`).toEqual(['voice.hearing', 'voice.listen'])
      expect(found([listen(enabled), hearing, voice], 'listen'), `listen, can run: ${enabled}`).toEqual(['voice.hearing', 'voice.listen'])
    }
  })

  it('the letters on the way to a word are what they were', () => {
    expect(found([listen(true), hearing, voice], 'voic')).toEqual(['insert.concept.voice', 'voice.hearing'])
  })
})

describe('the command that goes to a shape outside a diagram takes no row that led before it came', () => {
  const outside = command('diagram.goOutside', 'Go to a shape beyond this diagram', { keywords: 'leave outside external', enabled: off })
  const byName = command('select.byName', 'Go to…', { keywords: 'find shape' })

  it('“go to a shape” is the row that goes to a thing by its name, the command right under it; its title typed on leads with it; in Basic too', () => {
    expect(found([outside, byName], 'go to a shape').slice(0, 2)).toEqual(['select.byName', 'diagram.goOutside'])
    expect(found([outside, byName], 'go to a shape beyond')[0]).toBe('diagram.goOutside')
    inBasic()
    expect(found([outside, byName], 'go to a shape').slice(0, 2), 'in Basic').toEqual(['select.byName', 'diagram.goOutside'])
  })
})

describe('the way out of a diagram: “outside” leads with it where it can run; “exit” and “leave” find it under the row that led', () => {
  const outside = (enabled: boolean) => command('diagram.goOutside', 'Go to a shape outside the open room', { keywords: 'leave outside external', ...(enabled ? {} : { enabled: off }) })
  const connect = command('agent.connect', 'Outside helpers: join one of your own…', { group: 'Agent', keywords: 'local terminal' })
  const screen = command('view.fullScreen', 'Whole screen', { keywords: 'big leave exit' })
  const leaveOut = (enabled: boolean) => command('build.leaveOut', 'Leave it out of the count', enabled ? {} : { enabled: off })

  it('“outside”: the command leads where a way leads out, the row that led right under it; elsewhere that row leads; in Basic too', () => {
    expect(found([connect, outside(true)], 'outside')).toEqual(['diagram.goOutside', 'agent.connect'])
    expect(found([connect, outside(false)], 'outside')).toEqual(['agent.connect', 'diagram.goOutside'])
    inBasic()
    expect(found([connect, outside(true)], 'outside'), 'in Basic').toEqual(['diagram.goOutside', 'agent.connect'])
    expect(found([connect, outside(false)], 'outside'), 'in Basic').toEqual(['agent.connect', 'diagram.goOutside'])
  })

  it('“exit” keeps the row of the whole screen, the command right under it, whether or not it can run; in Basic too', () => {
    for (const enabled of [true, false]) expect(found([outside(enabled), screen], 'exit'), `can run: ${enabled}`).toEqual(['view.fullScreen', 'diagram.goOutside'])
    expect(found([outside(true), screen], 'exi')).toEqual(['view.fullScreen'])
    inBasic()
    expect(found([outside(true), screen], 'exit'), 'in Basic').toEqual(['view.fullScreen', 'diagram.goOutside'])
  })

  it('“leave”: under the row that led while that can run or the command cannot; a greyed row is not kept above the command where it can run', () => {
    expect(found([outside(true), leaveOut(true)], 'leave')).toEqual(['build.leaveOut', 'diagram.goOutside'])
    expect(found([outside(false), leaveOut(true)], 'leave')).toEqual(['build.leaveOut', 'diagram.goOutside'])
    expect(found([outside(false), leaveOut(false)], 'leave')).toEqual(['build.leaveOut', 'diagram.goOutside'])
    expect(found([outside(true), leaveOut(false)], 'leave')).toEqual(['diagram.goOutside', 'build.leaveOut'])
  })
})

describe('the opening words of a question', () => {
  it('are passed over where other words follow: what is sought is the rest, its words as they were typed and a blank apart', () => {
    expect(['how do i add a layer', 'How do I add a layer', 'how do you copy', 'how can i present', 'how to zoom', 'HOW TO  Zoom in'].map(withoutQuestion)).toEqual(['add a layer', 'add a layer', 'copy', 'present', 'zoom', 'Zoom in'])
  })

  it('are what was typed where nothing follows them, where they are still being typed, and where they are not the opening', () => {
    for (const typed of ['how', 'how to', 'how to ', 'how do i', 'How do I ', 'how do', 'how can', 'how do it', 'how does it run', 'show how to zoom', 'howto zoom']) expect(withoutQuestion(typed), typed).toBe(typed)
  })

  it('are passed over once: a question in a question is the second one whole', () => {
    expect(withoutQuestion('how to how do i zoom')).toBe('how do i zoom')
  })

  it('pass the question’s mark over with them: a “?” at the end of the rest, or several, with blanks before them; never without them', () => {
    expect(['how do i add a layer?', 'how do i add a layer ?', 'How to zoom??', 'how can i present ? ?'].map(withoutQuestion)).toEqual(['add a layer', 'add a layer', 'zoom', 'present'])
    // A mark inside the rest is the rest's; with no opening words, or with nothing but a mark after them, the typing is what it is.
    expect(withoutQuestion('how do i a?b')).toBe('a?b')
    for (const typed of ['add a layer?', 'zoom ?', 'how to?', 'how do i ?', 'how do i ??']) expect(withoutQuestion(typed), typed).toBe(typed)
  })

  it('pass every mark a question ends with over, and the “¿” it may open with: a full stop, “!”, the wide “？”; a typing with no opening words keeps every mark', () => {
    expect(['how do i add a layer.', 'how do i add a layer?!', 'how to zoom？', 'how can i present ... !', '¿how do i add a layer?', '¿ How to zoom'].map(withoutQuestion)).toEqual(['add a layer', 'add a layer', 'zoom', 'present', 'add a layer', 'zoom'])
    // A mark inside the rest is the rest's.
    expect(withoutQuestion('how do i open a.b')).toBe('open a.b')
    for (const typed of ['add a layer.', 'zoom!', '¿zoom?', 'zoom？', 'how to.', 'how do i !?', '¿how do i']) expect(withoutQuestion(typed), typed).toBe(typed)
  })

  it('cost no more than the typing is long: fifty thousand characters of marks and blanks before one last letter are read in well under a tenth of a second', () => {
    const long = `how do i ${'? '.repeat(25_000)}a`
    const began = performance.now()
    const rest = withoutQuestion(long)
    const took = performance.now() - began
    expect(rest).toBe(long.slice('how do i '.length))
    // By the clock: the marks are read by patterns inside the engine of the language, where a test cannot count.
    expect(took).toBeLessThan(100)
  })

  it('make a question inherit the first row of its rest, a row that changes the drawing too: Enter after “how do i add a layer” is Enter after “add a layer”', () => {
    const ran: string[] = []
    const defs = [
      command('layer.addAbove', 'Add layer above', { run: () => void ran.push('layer.addAbove') }),
      command('layer.up', 'Go to the layer above', { enabled: off, run: () => void ran.push('layer.up') }),
    ]
    const first = (typed: string) => listed(splitDefs(defs), typed)[0]
    expect(first('how do i add a layer').command.id).toBe('layer.addAbove')
    expect(first('how do i add a layer')).toEqual(first('add a layer'))
    first('how do i add a layer').command.run()
    expect(ran).toEqual(['layer.addAbove'])
  })

  it('give the list of the rest, in both interfaces: the same rows, marked on the same letters', () => {
    const defs = [command('view.zoomIn', 'Zoom in'), command('help.tutorials', 'Tutorials', { keywords: 'lesson practice how to' })]
    for (const basic of [false, true]) {
      if (basic) inBasic()
      expect(listed(splitDefs(defs), 'how do i zoom')).toEqual(listed(splitDefs(defs), 'zoom'))
      expect(found(defs, 'how to zoom')).toEqual(['view.zoomIn'])
      // With nothing after them the words find what they found: the command that says them.
      expect(found(defs, 'how to')).toEqual(['help.tutorials'])
    }
  })
})

describe('an article before a name', () => {
  const defs = [shape('ask-person', 'Ask a person'), shape('person', 'Person'), command('agent.stop', 'Stop the agent'), shape('agent', 'AI agent')]

  it('is left out where what follows is typed whole: “a person” is the list of “person”', () => {
    expect(found(defs, 'a person')).toEqual(found(defs, 'person'))
    expect(found(defs, 'a person')[0]).toBe('insert.concept.person')
    expect(found(defs, 'an agent')[0]).toBe('insert.concept.agent')
  })

  it('stays before letters still being typed, and “the” is never left out', () => {
    expect(found(defs, 'a p')[0]).toBe('insert.concept.ask-person')
    expect(found(defs, 'the agent')[0]).toBe('agent.stop')
  })

  it('is left out before an everyday word of a shape said whole: “a backlog” is the list of “backlog”', () => {
    const queues = [shape('task-item', 'Task item', { keywords: 'a piece of work' }), shape('work-queue', 'Work queue')]
    expect(found(queues, 'backlog')[0]).toBe('insert.concept.work-queue')
    expect(found(queues, 'a backlog')).toEqual(found(queues, 'backlog'))
    expect(found(queues, 'a backlo')[0]).toBe('insert.concept.task-item')
  })

  it('stays in Basic', () => {
    inBasic()
    expect(found(defs, 'a person')[0]).toBe('insert.concept.ask-person')
  })

  it('costs one search a key: what follows is searched only where a command could be said whole by it', () => {
    const all = splitDefs(defs).map((command) => known(command))
    const searched: string[] = []
    const search = (typed: string) => {
      searched.push(typed)
      const found = all.flatMap((one) => {
        const how = foundHow(one, typed)
        return how ? [{ ...how, row: { command: one.command, enabled: true } }] : []
      })
      return inOrder(solidOnly(found), typed)
    }
    for (const typed of ['a p', 'a perso', 'a person', 'an agent', 'the agent', 'person']) withoutArticle(typed, all, search)
    expect(searched).toEqual(['a p', 'a perso', 'person', 'agent', 'the agent', 'person'])
  })
})

describe('the word a row was found by', () => {
  const s3 = shape('aws-simple-storage-service', 'Amazon Simple Storage Service', { meta: { names: ['S3'] } })
  const play = command('run.toggle', 'Play or pause the scenario')

  it('is said beside a title that does not show why the row came: another name, or an everyday word of the shape', () => {
    expect(alsoSaid([s3], 's3')).toEqual({ 'insert.concept.aws-simple-storage-service': 'S3' })
    expect(alsoSaid([shape('work-queue', 'Work queue')], 'back')).toEqual({ 'insert.concept.work-queue': 'backlog' })
  })

  it('is said where the title holds the word only as scattered letters', () => {
    expect(alsoSaid([play], 'run')).toEqual({ 'run.toggle': 'run' })
  })

  it('is not said where the title shows the word, nor for a word the keywords found', () => {
    expect(alsoSaid([shape('agent', 'AI agent')], 'agent')).toEqual({})
    expect(alsoSaid([shape('agent', 'AI agent')], 'coding agent')).toEqual({ 'insert.concept.agent': 'coding' })
    expect(alsoSaid([command('view.panel.inspector', 'Show properties panel', { keywords: 'inspector' })], 'inspector')).toEqual({})
  })

  it('is not said in Basic: a row says there what it always said', () => {
    inBasic()
    expect(alsoSaid([s3], 's3')).toEqual({})
  })

  it('is the words of its pair for a row that a pair put first, where nothing of its title shows why it leads', () => {
    const goTo = [command('factory.view.build', 'Go to Build'), command('select.byName', 'Select a shape by its name…', { keywords: 'find search go to jump' })]
    for (const typed of ['go', 'go t', 'go to']) expect(alsoSaid(goTo, typed), typed).toEqual({ 'select.byName': 'go to' })
    expect(alsoSaid(goTo, 'go to b')).toEqual({})
    const rename = [command('layer.rename', 'Rename layer'), command('edit.text', 'Edit text', { keywords: 'rename name' })]
    expect(alsoSaid(rename, 'ren')).toEqual({ 'edit.text': 'rename' })
    // A title that shows the pair's words says them itself.
    expect(alsoSaid([command('layer.toggleVisible', 'Show layer'), command('layer.addAbove', 'Add layer above')], 'layer')).toEqual({})
  })

  it('is written one way: a word in small letters, as the everyday words are, and a short name in capitals', () => {
    const words = Object.values(ALSO_SAID).flat()
    expect(words.filter((word) => word !== word.toLowerCase() && word !== word.toUpperCase())).toEqual([])
  })
})

describe('what was used last', () => {
  it('moves no row while a person types: the same words give the same rows every time', () => {
    const defs = [shape('trigger', 'Trigger'), shape('triage-agent', 'Triage agent')]
    expect(found(defs, 'tri')).toEqual(['insert.concept.trigger', 'insert.concept.triage-agent'])
    expect(found(defs, 'tri', ['insert.concept.triage-agent'])).toEqual(found(defs, 'tri'))
  })
})

describe('the icon set in use leads where what was typed names no set', () => {
  let inUse = ''
  // Made-up commands under the ids of four sets there are (`whatRowIs` asks whether an id is a set's). Each is ticked while it is the one in use; all share their keywords and the name the thing had.
  const set = (id: string, name: string, hint?: string): CommandDef =>
    command(`theme.${id}`, `Icon set: ${name}`, { keywords: `${id.replaceAll('-', ' ')} skin pictures factory shape theme`, checked: () => inUse === id, meta: { names: ['theme'], ...(hint ? { hint } : {}) } })
  const step = command('theme.next', 'Next icon set', { keywords: 'cycle switch change pictures factory shape theme', meta: { names: ['theme'] } })
  const sets = ['slate', 'tiles', 'factory-floor', 'classic']
  const all = [set('slate', 'Slate', 'Slate tiles.'), set('tiles', 'Icon tiles'), set('factory-floor', 'Factory floor'), set('classic', 'Classic shapes'), step]
  /** The list for a typing while a set is in use. With none in use ('') it is the list as it was: the rule has no row to hand the first place to. */
  const withInUse = (id: string, typed: string): string[] => {
    inUse = id
    return found(all, typed)
  }

  afterEach(() => {
    inUse = ''
  })

  it('takes the first row from the set that led, and no other row moves: for the thing’s name, the name it had and a keyword of every set', () => {
    for (const typed of ['icon set', 'icon', 'ico', 'theme', 'shape theme', 'pictures', 'skin']) {
      const was = withInUse('', typed)
      expect(whatRowIs(was[0]).iconSet, typed).toBe(true)
      for (const id of sets) expect(withInUse(id, typed), `${typed}, ${id} in use`).toEqual([`theme.${id}`, ...was.filter((row) => row !== `theme.${id}`)])
    }
  })

  it('leaves the order to a typing that finds some sets and not every one: a set’s name, and a word of one set’s title and of another’s second line', () => {
    expect(withInUse('', 'slate')).toEqual(['theme.slate'])
    expect(withInUse('factory-floor', 'slate')).toEqual(['theme.slate'])
    expect(withInUse('', 'tiles')).toEqual(['theme.tiles', 'theme.slate'])
    expect(withInUse('slate', 'tiles')).toEqual(['theme.tiles', 'theme.slate'])
  })

  it('leaves the order to a typing that says a whole word of the title of the set that leads: a keyword of every set that is the name of one', () => {
    for (const typed of ['factory', 'icon set factory']) {
      const was = withInUse('', typed)
      expect(was[0], typed).toBe('theme.factory-floor')
      expect(withInUse('slate', typed), typed).toEqual(was)
    }
  })

  it('a word that is only begun names no set yet: the set in use leads where another set led by the beginning of its name', () => {
    expect(withInUse('', 'icon set fac')[0]).toBe('theme.factory-floor')
    expect(withInUse('', 'icon t')[0]).toBe('theme.tiles')
    for (const typed of ['icon set fac', 'icon t']) expect(withInUse('slate', typed)[0], typed).toBe('theme.slate')
  })

  it('holds in Basic too: a first row that redraws the drawing unasked is not left as it was', () => {
    inBasic()
    expect(withInUse('', 'icon set')[0]).toBe('theme.slate')
    expect(withInUse('factory-floor', 'icon set')[0]).toBe('theme.factory-floor')
  })

  it('moves no row where the list does not lead with a set: the step to the next set leads its own title', () => {
    expect(withInUse('', 'next icon set')[0]).toBe('theme.next')
    expect(withInUse('factory-floor', 'next icon set')).toEqual(withInUse('', 'next icon set'))
  })
})

describe('a command that takes something away leads only where what was typed asks for it', () => {
  let canClear = true
  // Made-up commands: the rule reads what a row says, never an id. The removal's keywords are the shortest, so its score is the highest for “debug”.
  const clears = command('marks.clear', 'Clear all marks', { keywords: 'debug remove', enabled: () => canClear })
  const goes = command('marks.next', 'Go on to the next mark', { keywords: 'marks break debug debugger jump continue' })
  const lists = command('marks.list', 'List what is marked', { keywords: 'marks show all open table overview debug remove' })
  const marks = [clears, goes, lists]
  /** Whether each row of the list can run, by id. */
  const canRun = (defs: readonly CommandDef[], typed: string) => Object.fromEntries(listed(splitDefs(defs), typed).map((row) => [row.command.id, row.enabled]))

  afterEach(() => {
    canClear = true
  })

  it('found by a keyword while it can run, it gives the first row to the next command, whatever the scores, and no other row moves', () => {
    expect(found(marks, 'debug')).toEqual(['marks.next', 'marks.clear', 'marks.list'])
    // A word of its title that is no verb is the thing's name, and asks for nothing.
    expect(found(marks, 'marks')).toEqual(['marks.next', 'marks.clear', 'marks.list'])
  })

  it('the next command may be greyed: it leads, and Enter does nothing', () => {
    const waits = command('marks.set', 'Set a mark', { keywords: 'toggle debug', enabled: off })
    expect(found([clears, waits], 'debug')).toEqual(['marks.set', 'marks.clear'])
    expect(canRun([clears, waits], 'debug')).toEqual({ 'marks.set': false, 'marks.clear': true })
  })

  it('greyed, it stays where its name puts it', () => {
    canClear = false
    expect(found(marks, 'debug')).toEqual(['marks.clear', 'marks.next', 'marks.list'])
  })

  it('a word of taking away, whole or begun, leads with it: “clear”, “cle”, and “remove”, which is its keyword', () => {
    expect(found(marks, 'clear')[0]).toBe('marks.clear')
    expect(found(marks, 'cle')[0]).toBe('marks.clear')
    expect(found(marks, 'remove')).toEqual(['marks.clear', 'marks.list'])
    expect(found(marks, 'clear marks')[0]).toBe('marks.clear')
  })

  it('a command’s own verb for its deed asks for it where the lead ruled so: “mend”, “clean” and “rewrite”, whole or begun; “straighten” asks for nothing', () => {
    const mends = command('marks.mend', 'Remove the marks that cannot be', { keywords: 'mend clean up rewrite straighten' })
    const other = command('marks.other', 'Another thing', { keywords: 'one more row for the same words: mend clean up rewrite straighten' })
    for (const typed of ['mend', 'clean', 'clean up', 'rewrite', 'rewr']) expect(found([mends, other], typed), typed).toEqual(['marks.mend', 'marks.other'])
    expect(found([mends, other], 'straighten')).toEqual(['marks.other', 'marks.mend'])
  })

  it('its title typed whole leads with it, and so does a title it had, which holds no word of taking away', () => {
    // The app's own id under a made-up title: ../oldTitles.ts keeps a title that command had, read from there and spelled nowhere here.
    const [itHad] = oldTitlesOf('simulate.here.reset')
    const takesOut = command('simulate.here.reset', 'Take the changes out here', { keywords: 'what-if' })
    const shows = command('marks.drawn', 'Show it as drawn', { keywords: 'back to here changes out' })
    expect(found([takesOut, shows], itHad)).toEqual(['simulate.here.reset', 'marks.drawn'])
    expect(found([takesOut, shows], 'take the changes out here')[0]).toBe('simulate.here.reset')
    // Words of the title it had that are not the whole of it ask for nothing.
    expect(found([takesOut, shows], itHad.split(' ').slice(-2).join(' '))).toEqual(['marks.drawn', 'simulate.here.reset'])
  })

  it('reads what takes away off the row: a title that begins Clear, Remove, Delete or Reset, or takes a thing out or away', () => {
    const other = command('marks.other', 'Another thing', { keywords: 'one more row for the same word zap' })
    const leads = (title: string, more: Partial<CommandDef> = {}) => found([command('marks.one', title, { keywords: 'zap', ...more }), other], 'zap')[0]
    for (const title of ['Clear flags', 'Remove the start view', 'Delete layer', 'Reset the numbers', 'Take every mark away', 'Take out of my shapes', 'Take the changes out of the plan']) expect(leads(title), title).toBe('marks.other')
    // None: what takes nothing, what is put in or put away, what asks first (its title ends in “…”), and what a second press writes back (its second line says “Again:”).
    for (const title of ['Take a picture', 'Put in…', 'Put the watch window away', 'Remove this phase…', 'Clearance of the gate']) expect(leads(title), title).toBe('marks.one')
    expect(leads('Remove this step’s caption and tell it with the step before', { meta: { hint: 'Again: writes a caption back' } })).toBe('marks.one')
  })

  it('found by scattered letters alone the list is what it was: a slip of the verb still finds it', () => {
    const removes = command('marks.delete', 'Delete', { group: 'Edit' })
    const none = command('marks.none', 'Deselect everything', { group: 'Edit' })
    expect(found([removes, none], 'delte')).toEqual(['marks.delete', 'marks.none'])
  })

  it('in Basic too', () => {
    inBasic()
    expect(found(marks, 'debug')).toEqual(['marks.next', 'marks.clear', 'marks.list'])
    expect(found(marks, 'clear')[0]).toBe('marks.clear')
  })

  it('is read after the pairs: “stays” leads with the card’s setting where the row that clears what was opened lately can run, and with that row, greyed, where it cannot', () => {
    // The app's own ids: the card's setting steps aside for the row under it up to “stays” (./stepsAside.ts).
    const stay = command('settings.cardStay', 'How long a shape’s card stays…', { keywords: 'hover tooltip' })
    const recent = command('file.recent.clear', 'Clear the list of what was opened lately', { keywords: 'history what stays', enabled: () => canClear })
    expect(found([stay, recent], 'stays')).toEqual(['settings.cardStay', 'file.recent.clear'])
    canClear = false
    expect(found([stay, recent], 'stays')).toEqual(['file.recent.clear', 'settings.cardStay'])
  })

  it('where every command found takes away, the first leads', () => {
    const removes = command('marks.remove', 'Remove this mark', { keywords: 'one debug' })
    expect(found([clears, removes], 'debug')).toEqual(['marks.clear', 'marks.remove'])
  })
})

describe('a debugger’s words lead with the first command of their row that can run and takes nothing away', () => {
  let stands = false
  let inSight = false
  let set = false
  // The app's own ids: the table of ./alsoSaid.ts names them, and the watch window's two are a family that stands behind (./stepsAside.ts).
  const watch = command('debug.watch', 'Watch this stop', { group: 'Factory', keywords: 'inspect values debug window', enabled: () => stands && !inSight })
  const away = command('debug.watchAway', 'Put the watch window away', { group: 'Factory', keywords: 'hide close values debug window', enabled: () => inSight })
  const goes = command('debug.toBreakpoint', NEXT_TITLE, { group: 'Factory', keywords: 'break debug debugger jump continue', enabled: () => set })
  const clearAll = command('debug.breakpoints.clearAll', 'Clear all breakpoints', { group: 'Factory', keywords: 'breakpoints break debug debugger remove every', enabled: () => set })
  /** The breakpoint's command as its title follows the selection: it clears while one stands. */
  const breakpoint = () => command('debug.breakpoint', set ? 'Clear the breakpoint' : 'Set a breakpoint', { group: 'Factory', keywords: 'breakpoint break debug debugger stop pause set clear toggle remove', meta: { names: ['breakpoint', 'break'] } })
  const next = command('run.stepForward', 'Next step', { group: 'Factory', keywords: 'forward advance hop' })
  const debugger_ = () => [breakpoint(), clearAll, goes, watch, away]

  afterEach(() => {
    stands = false
    inSight = false
    set = false
  })

  it('a wording typed whole finds the commands of its row as their titles typed whole would, and says the word beside a title that does not show it', () => {
    stands = true
    set = true
    expect(found(debugger_(), 'debugging')).toEqual(['debug.watch', 'debug.toBreakpoint'])
    expect(alsoSaid(debugger_(), 'debugging')).toEqual({ 'debug.watch': 'debugging', 'debug.toBreakpoint': 'debugging' })
    // At the title's own score: a command whose title only holds the words stands under it.
    const over = command('marks.over', 'Step over the gap')
    expect(found([over, next], 'step over')).toEqual(['run.stepForward', 'marks.over'])
    expect(alsoSaid([over, next], 'step over')).toEqual({ 'run.stepForward': 'step over' })
    // A wording counts for no typing but itself: on the way to it the list is what it was.
    expect(found(debugger_(), 'debuggin')).toEqual([])
  })

  it('is not a word that is also said: a command of the open view that holds the words whole takes no row from it', () => {
    useUI.setState({ factoryView: 'story' })
    const last = command('story.end', 'Go to the last step', { group: 'Factory', keywords: 'step out end' })
    expect(found([last, next], 'step out')).toEqual(['run.stepForward', 'story.end'])
  })

  it('finds no command while that command takes away: “debugging” is no word for clearing a breakpoint', () => {
    expect(found([breakpoint(), goes], 'debugging')).toEqual(['debug.breakpoint', 'debug.toBreakpoint'])
    set = true
    expect(found([breakpoint(), goes], 'debugging')).toEqual(['debug.toBreakpoint'])
  })

  it('leads with the first command of its row that can run: the watch window at a stop, the way on with the window in sight, and no clear', () => {
    stands = true
    set = true
    expect(found(debugger_(), 'debug').slice(0, 3)).toEqual(['debug.watch', 'debug.toBreakpoint', 'debug.breakpoints.clearAll'])
    inSight = true
    expect(found(debugger_(), 'debug').slice(0, 2)).toEqual(['debug.toBreakpoint', 'debug.breakpoints.clearAll'])
    // On a shape that has one, the thing's name leads with the way on to the next, the clear right under it.
    expect(found(debugger_(), 'breakpoint').slice(0, 2)).toEqual(['debug.toBreakpoint', 'debug.breakpoint'])
  })

  it('moves no row where no command of its row can run: the rows stand greyed as their names put them', () => {
    expect(found(debugger_(), 'debug').slice(0, 2)).toEqual(['debug.breakpoint', 'debug.toBreakpoint'])
    expect(found(debugger_(), 'breakpoint')[0]).toBe('debug.breakpoint')
  })

  it('leaves a shape of the catalogue that the typing names whole where the list put it: “step” is the shape in Build, and “Next step” in every other view', () => {
    const step = shape('step', 'Step')
    expect(found([step, next], 'step')).toEqual(['insert.concept.step', 'run.stepForward'])
    useUI.setState({ factoryView: 'observe' })
    expect(found([step, next], 'step')).toEqual(['run.stepForward', 'insert.concept.step'])
  })

  it('is not read in Basic: a wording finds what the commands’ own words find', () => {
    stands = true
    set = true
    inBasic()
    expect(found(debugger_(), 'debugging')).toEqual([])
    expect(found([shape('step', 'Step'), next], 'step over')).toEqual([])
  })
})

describe('after “/”, the key that adds a shape, a wording that asks for several commands leads with the one that adds to the drawing', () => {
  const tab = command('settings.iconPacks', `${TAB_PACKS}…`, { group: 'File' })
  const myShapes = (more: Partial<CommandDef> = {}) => command('insert.myShapes', 'My shapes…', { group: 'Insert', ...more })
  /** The ids of the list as “/” opens it, best first. */
  const afterSlash = (defs: readonly CommandDef[], typed: string) => listed(splitDefs(defs), typed, [], true).map((row) => row.command.id)

  it.each(['pack', 'packs', 'icon pack'])('“%s” leads with “My shapes…” there and with the tab of the packs by any other door, the other right under it', (typed) => {
    const defs = [tab, myShapes()]
    expect(afterSlash(defs, typed)).toEqual(['insert.myShapes', 'settings.iconPacks'])
    expect(found(defs, typed)).toEqual(['settings.iconPacks', 'insert.myShapes'])
  })

  it('moves no row where the command that adds cannot run', () => {
    expect(afterSlash([tab, myShapes({ enabled: off })], 'pack')).toEqual(['settings.iconPacks', 'insert.myShapes'])
  })
})
