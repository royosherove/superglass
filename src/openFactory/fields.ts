/**
 * How a factory folder (Open Factory Spec) is drawn, as one table: the shape that stands for each kind of
 * thing, the layer that it stands on, and the short values of its file that it shows as facts. A fact is named
 * by the spec's own keys, typed here: no name of a fact is ever a word of a file.
 */

/** The layers of the drawing, from the top. A layer with no shape is not made. */
export const LAYERS = ['Automations', 'Blueprint', 'Workers', 'Factory'] as const
export type LayerName = (typeof LAYERS)[number]

export type Drawn = 'configuration' | 'start' | 'stage' | 'gate' | 'end' | 'foreman' | 'worker' | 'skill' | 'automation' | 'webhook' | 'runner' | 'scorer' | 'benchmark'

export interface Field {
  /** The shape's id in the catalogue. */
  concept: string
  layer: LayerName
  /**
   * The values of the file that the shape shows, each by its keys from the file's top with dots between them.
   * The fact is named by the keys after `|`, and by all of them where there is no `|`: the last key where that
   * tells the facts of one shape apart.
   */
  facts: readonly string[]
}

/** What a worker and an automation say of the model that does the work. */
const WORKS_WITH = ['model', 'harness.type', 'harness.model', 'harness|reasoningLevel'] as const

export const FIELDS: Record<Drawn, Field> = {
  configuration: {
    concept: 'open-factory-configuration',
    layer: 'Factory',
    facts: ['schemaVersion', 'workerDefaults.model', 'workerDefaults.harness.type', 'workerDefaults.harness.model', 'workerDefaults.harness.reasoningLevel', 'scorerDefaults.model', 'scorerDefaults.runner'],
  },
  start: { concept: 'open-factory-start', layer: 'Blueprint', facts: [] },
  stage: { concept: 'open-factory-stage', layer: 'Blueprint', facts: [] },
  gate: { concept: 'open-factory-gate', layer: 'Blueprint', facts: [] },
  end: { concept: 'open-factory-end', layer: 'Blueprint', facts: [] },
  foreman: { concept: 'open-factory-foreman', layer: 'Workers', facts: ['workerRole', ...WORKS_WITH] },
  worker: { concept: 'open-factory-worker', layer: 'Workers', facts: ['workerRole', ...WORKS_WITH] },
  skill: { concept: 'skill', layer: 'Workers', facts: [] },
  automation: { concept: 'open-factory-automation', layer: 'Automations', facts: ['enabled', ...WORKS_WITH] },
  webhook: { concept: 'open-factory-webhook', layer: 'Automations', facts: ['authMode', 'signatureScheme', 'secretName', 'deliveryIdHeader', 'enabled'] },
  runner: {
    concept: 'open-factory-runner',
    layer: 'Factory',
    facts: ['platform|os', 'platform|arch', 'platform.linux|dockerImage', 'platform.linux|registryCredentialSecretName', 'platform|mac.version', 'instanceShape|vcpus', 'instanceShape|memoryGb', 'capabilities|computerUse'],
  },
  scorer: { concept: 'open-factory-scorer', layer: 'Factory', facts: ['scopeMode', 'passingScore', 'samplingRate', 'model', 'runner'] },
  benchmark: { concept: 'open-factory-benchmark', layer: 'Factory', facts: ['scopeMode'] },
}

/** A fact of a shape: its name, and the keys that lead to its value from the file's top. */
export interface Fact {
  name: string
  keys: string[]
}

export const factOf = (written: string): Fact => ({ name: written.slice(written.indexOf('|') + 1), keys: written.replace('|', '.').split('.') })

/** The one fact that no key of the spec holds: how many stages stand inside a stage. */
export const STAGES_INSIDE = 'stages inside'

/** The name that a transition gives to the end of a blueprint. */
export const END = 'end'

/** The words that the spec keeps for itself: no stage has one as its name. */
export const NO_STAGE_NAME: readonly string[] = ['start', END, 'foreman']

/**
 * The facts of a stage that a person gives it in a drawing made by hand, each written under the key of the
 * spec of its name; a stage must say the first. A table of that road alone: a folder that is read draws no
 * fact on a stage.
 */
export const STAGE_SAYS = ['prompt', 'inputs', 'outputs'] as const

/** The facts of a gate that a person gives it in a drawing made by hand, written under the keys of the spec of their names: a gate must say both. A table of that road alone. */
export const GATE_SAYS = ['prompt', 'outputs'] as const

/**
 * The facts of a skill that a person gives it in a drawing made by hand: the first stands under its key in
 * the settings of SKILL.md and says when a worker uses the skill, so a skill must say it; the second is the
 * text of that file. A table of that road alone: a folder that is read draws no fact on a skill.
 */
export const SKILL_SAYS = ['description', 'prompt'] as const

/**
 * The facts of an automation that a person gives it in a drawing made by hand, beside those of the table: the
 * first is read into the list of its triggers, so an automation must say it; the second is the text of its
 * file. A table of that road alone: a folder that is read draws neither.
 */
export const AUTOMATION_SAYS = ['triggers', 'prompt'] as const

/**
 * The facts of a scorer that a person gives it in a drawing made by hand, beside those of the table: the first
 * is read into the list of its labels, the second is the text of its file, and a scorer must say both. A table
 * of that road alone: a folder that is read draws neither.
 */
export const SCORER_SAYS = ['labels', 'rubric'] as const

/** The names that the start and the end bear in a drawing of a folder: the labels of the two shapes of the pack. */
export const UNNAMED = { start: 'Start', end: 'End' } as const

/** The keys by which a file names what its lines lead to: workers, stages and a runner. */
export const LEADS_TO = {
  /** The runner of the factory's workers, of a worker and of an automation. */
  runner: 'runner',
  /** What an automation starts. */
  starts: { worker: 'worker', stage: 'stage' },
  /** What a scorer and a benchmark judge: one name, or a list of names. */
  judges: { workers: ['worker', 'workers'], stages: ['stage', 'stages'] },
} as const

/** The key of a worker under which it lists the workers that may start it. */
export const SPAWNABLE_BY = 'spawnableBy'

/** The key of a benchmark's suite under which it lists its tasks by the names of their files. */
export const SUITE_TASKS = 'tasks'

/** The things of a folder that a file names by their names. */
export type Named = 'runner' | 'worker' | 'stage'

/** The key of factory.yaml under which its blueprint stands, the key under which a blueprint, and a stage that holds stages, has its stages by their names, and the key under which a stage has its gates by theirs. */
export const BLUEPRINT = 'blueprint'
export const STAGES = 'stages'
export const GATES = 'gates'

/** The ways on from the start or from the stages at `from`: one name or a list of names, or the name under `stage`, alone or in a list. */
const waysOn = (from: string): string[] => [`${from}.to`, `${from}.to.stage`, `${from}.to.*.stage`]

/**
 * Every place of a file that names another thing of the folder, by the kind of the file: the keys from the
 * file's top with dots between them, where `*` is each entry of a mapping and each item of a list. A place
 * holds one name or a list of names. `scope`: the places of a blueprint and of each stage that holds stages,
 * from its own top. A new name of a thing follows in each of these. The stages inside a stage are a scope of
 * their own: a stage that is drawn is named by the ways on of the blueprint's own stages alone.
 */
export const NAMED_IN: Record<'factory' | 'scope' | 'worker' | 'automation' | 'scorer' | 'benchmark', Record<Named, readonly string[]>> = {
  factory: { runner: [`workerDefaults.${LEADS_TO.runner}`, 'scorerDefaults.runner'], worker: [`${BLUEPRINT}.worker`], stage: [...waysOn(`${BLUEPRINT}.start`), ...waysOn(`${BLUEPRINT}.${STAGES}.*`)] },
  scope: { runner: [], worker: [`${STAGES}.*.worker`], stage: [] },
  worker: { runner: [LEADS_TO.runner], worker: [SPAWNABLE_BY], stage: [] },
  automation: { runner: [LEADS_TO.runner], worker: [LEADS_TO.starts.worker], stage: [LEADS_TO.starts.stage] },
  scorer: { runner: [LEADS_TO.runner], worker: LEADS_TO.judges.workers, stage: LEADS_TO.judges.stages },
  benchmark: { runner: ['correctnessScorer.runner'], worker: [...LEADS_TO.judges.workers, 'configurations.*.workers.*.worker'], stage: LEADS_TO.judges.stages },
}

/** What stays in the folder and is not drawn, counted by its kind. */
export type Stays = Record<'prompts' | 'rubrics' | 'conditions' | 'inputsAndOutputs' | 'descriptions' | 'setupCommands' | 'skills', number>

/** The keys of a stage, of a gate and of a benchmark's task whose value is a stranger's sentence: each stays in the folder, counted as its kind. */
export const SENTENCES: ReadonlyArray<readonly [key: string, kind: keyof Stays]> = [
  ['prompt', 'prompts'],
  ['when', 'conditions'],
  ['inputs', 'inputsAndOutputs'],
  ['outputs', 'inputsAndOutputs'],
  ['description', 'descriptions'],
]
