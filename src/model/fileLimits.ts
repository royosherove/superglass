import { ART_LIMITS } from '../art/parse'

/*
 * The most that the file of a drawing holds. They stand outside the reader of files (./validate.ts), which hands
 * them on, so that what the reader itself asks can read them without asking the reader.
 */

/** Sanity limits. A document beyond the collection limits is refused; over-long text is shortened. */
export const LIMITS = {
  /** Shapes in the whole document: the main diagram's and those of every diagram inside a shape, together. */
  nodes: 20_000,
  /** Connectors in the whole document, counted the same way. */
  edges: 40_000,
  /** Diagrams inside shapes. Far more than a document can use: each needs a shape to open it. */
  diagrams: 1_000,
  /** Loops of any one diagram (model/homeLoop.ts). Of too many, the first are kept. */
  loops: 2_000,
  /** Loops in the whole document, counted as its shapes are. Of too many, the first are kept. */
  loopsInAll: 20_000,
  /** Shapes that one loop passes between its home and its end, both trips together. Of too many, the first are kept. */
  loopMembers: 6,
  /** Points that bend one side of a loop. Of too many, the first are kept. */
  loopBends: 6,
  /** Explanations in the whole document: a tenth of the shapes it may hold. Of too many, the first are kept. */
  explanations: 2_000,
  /**
   * Characters of the pictures of all explanations together, as embedded, and of the pictures of sticky notes
   * with them (./noteDocPictures.ts). A picture past it is left out: never a refusal.
   */
  explanationPictures: 20_000_000,
  /** Layers of any one diagram. */
  layers: 200,
  /** Saved views of any one diagram. */
  views: 200,
  /** Bend points per connector. */
  waypoints: 200,
  /** Characters in a shape or connector label. */
  label: 10_000,
  /** Characters in a diagram, layer or saved-view name. */
  name: 200,
  /**
   * Characters in the artwork text of one shape (`artSvg`), as written and as kept: the artwork parser's own
   * limit, so whatever the app accepts as artwork anywhere, a document keeps.
   */
  artwork: ART_LIMITS.text,
  /**
   * Characters of JSON text. The artwork text of all shapes together is held to it as well, however the
   * document arrives: more than this could not be written to a file and read back.
   */
  text: 100 * 1024 * 1024,
  /** Phases of a drawing (model/phases.ts). Of too many, the first are kept. */
  phases: 12,
  /** Characters in a phase's name. */
  phaseName: 40,
  /** Characters in what a phase is about. */
  phaseAbout: 200,
  /** Changes of one phase: as many as a what-if may hold. */
  phaseChanges: 40,
  /**
   * Properties that this build does not know and one object keeps as written (`keptAsWritten`): of too many, the
   * first are kept. Then the characters in the name of one, and in its value when that is text.
   */
  keptProperties: 24,
  keptName: 40,
  keptText: 200,
  /** Warnings kept as text; `repairs` keeps counting past this. */
  warnings: 200,
} as const

/**
 * The limits of the AI factory parts of a document (docs/design/ai-factory-core.md, 2.5, and the first revision,
 * docs/design/ai-factory-spec.md, 3.3). Exported, like `LIMITS`, so that an editor or an operation can refuse
 * what a file may not hold. Past a limit a number is clamped, a text is shortened and a list keeps its first
 * entries (the kept runs: the latest), each with a warning. Five of them refuse a document, as the totals of
 * shapes and connectors do: `hopsInAll`, `startsInAll`, `showsInAll`, `looksInAll` and `lightsInAll`.
 */
export const FACTORY_LIMITS = {
  /**
   * The longest time, in seconds: a year, as a run counts one. It is the longest the engine lets a run last
   * (`ENGINE_LIMITS.seconds`, 366 days), so that no time a run can reach is beyond what a document can say.
   */
  seconds: 366 * 86_400,
  /** How many a shape handles at once. */
  workers: 100_000,
  /** Pieces of work a shape may hold or gather, or a scenario may send at one moment. */
  work: 100_000,
  /** Times a visit makes a call (`times`), or a piece of work may come back to a shape (`laps`). */
  times: 1_000,
  /** Dollars: what a visit or an hour costs, a budget. */
  money: 1_000_000_000,
  /** Tokens one visit uses. */
  tokens: 1_000_000_000,
  /** The ways a visit to one shape can end. */
  outcomes: 8,
  /** Characters in the name of an outcome: letters, digits or spaces, the first a letter. */
  outcomeName: 24,
  /** Things said about one shape, the characters in the name of one, and in what is said. */
  facts: 24,
  factName: 40,
  factValue: 200,
  scenarios: 100,
  /** In one scenario. */
  steps: 400,
  changes: 100,
  starts: 10_000,
  expects: 100,
  /** Connectors travelled in one step. */
  hops: 100,
  /**
   * Hops and starts in the whole document, over all its scenarios, counted before any of the AI factory part is
   * read (as shapes and connectors are counted): a document that holds more is refused as too large. A document
   * at every limit of one scenario would otherwise be longer than a file may be (`LIMITS.text`).
   */
  hopsInAll: 200_000,
  startsInAll: 200_000,
  /** Characters in what a start calls its piece of work ("Acme, March close"): one line. */
  startLabel: 80,
  /** Shapes one step brings onto the stage (`ScenarioStep.shows`). */
  shows: 200,
  /**
   * Shapes the steps of all scenarios bring onto the stage, in the whole document: counted before any of the AI
   * factory part is read and refused past it, as hops and starts are (`hopsInAll`) and for the same reason. A
   * hundred scenarios of 400 steps of 200 would be eight million references, and what is written of them is
   * longer than a file may be (`LIMITS.text`).
   */
  showsInAll: 200_000,
  /** Looks of shapes that one step holds (`ScenarioStep.looks`). */
  looks: 200,
  /** Looks of shapes that the steps of all scenarios hold, in the whole document: counted and refused as `showsInAll` is, and for the same reason. */
  looksInAll: 200_000,
  /** Shapes and connectors that one step names as taking part beside the work (`ScenarioStep.lights`). */
  lights: 200,
  /** Those of the steps of all scenarios, in the whole document: counted and refused as `showsInAll` is, and for the same reason. */
  lightsInAll: 200_000,
  /**
   * The most a hand-off's `share` may be. It is a weight among the hand-offs that leave a shape, as a connector's
   * weight is in Basic; only a call's `share` (the share of visits that make the call) is held to 0 to 1.
   */
  weight: 100,
  /** Changes to try on one scenario (its what-ifs), the changes in one of them, and the characters in its name. */
  whatIfs: 24,
  whatIfChanges: 40,
  whatIfName: 60,
  /** The document's own kinds of work. */
  kinds: 60,
  /** Runs kept to compare with. */
  kept: 20,
  /** Characters in what a scenario is about, a caption, the reason for a change, an expectation in words. */
  text: 2_000,
  /** The largest number a record of a run may hold: a count, a time added up, money, tokens. */
  record: 1e15,
} as const
