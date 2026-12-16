/**
 * The AI factory runtime (docs/design/ai-factory-core.md, sections 4 and 5.1): the run on the stage and its
 * playback (`useRun`), the three functions the scene reads every frame (`stage`), how things are said
 * (the folder `words/`), and the engine that works a run out (`engine`).
 */
export {
  BEAT_REST,
  BEAT_SECONDS,
  baselineReader,
  beatRest,
  CAPTION_REST,
  chipWaits,
  drawingOfRun,
  editableScenario,
  factoryGraph,
  GLIDE_SECONDS,
  graphOfRun,
  HANDED_REFUSALS,
  lensReading,
  noteTrial,
  openScenario,
  phaseOfRun,
  pickScenario,
  playhead,
  playheadRested,
  REDO_DELAY,
  registerAdvice,
  registerConstraint,
  restorePlayback,
  RUN_SPEEDS,
  runBeats,
  runNamesGraph,
  runReader,
  showBeat,
  snapshotPlayback,
  stageScope,
  useRun,
  WATCH_SECONDS,
  whatIfIdleInRun,
} from './runStore'
export type { Callout, CompareWith, PlaybackSnapshot, RunPart, RunState, TriedRun } from './runStore'
// The fingerprint of a round's ground (`TriedRun.ground`, `Kept.ground`): its one writer is the pure folder's.
export { groundOf } from './waits'
export { advancePlayback, chainOfCard, connectorLook, hideRun, liveStir, pictureRevision, playbackIsAnimating, restBeatsFrom, stageLeast, stageMoment, stagePicture, stageTies, stageWaits, stationLook, stepShapes, stillPicture, waitCard } from './stage'
// The shapes that are on the stage at a beat of a story that builds the factory up part by part (6.6).
export { shownAt } from './playback'
export type { Badge, ConnectorLook, StageTie, StationLook, WaitSign } from './stage'
export * from './words'
export * as engine from './engine'
export * as stage from './stage'
