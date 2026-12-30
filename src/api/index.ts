/**
 * The automation vocabulary (ARCHITECTURE §4.11): pure TypeScript that runs in Node and in the browser.
 * The local server, the CLI and the MCP server are all thin layers over these functions; docs/api.md is the
 * reference.
 */
export { applyOps, createFromOps, MAX_OPS, OP_NAMES } from './ops'
export type {
  AddHomeLoopOp,
  AddLayerOp,
  AddShapeOp,
  AdoptWhatIfOp,
  ApplyOptions,
  ApplyResult,
  ChangeInput,
  CheckInput,
  ConnectOp,
  ConnectorFactoryInput,
  ConnectorRef,
  ConnectorStyleInput,
  CopyShapesOp,
  CreateSubDiagramOp,
  HomeLoopRef,
  HopInput,
  LayerRef,
  LayoutOp,
  LinkSubDiagramOp,
  MergeLayersOp,
  MoveToLayerOp,
  Op,
  OpName,
  OpResult,
  PresetInput,
  RemoveConnectorOp,
  RemoveHomeLoopOp,
  RemoveLayerOp,
  RemoveScenarioOp,
  RemoveShapeOp,
  RemoveViewOp,
  RemoveWorkKindOp,
  RenameOp,
  SaveViewOp,
  SetFactoryOp,
  SetNotationOp,
  SetScenarioOp,
  SetSettingsOp,
  SetWorkKindOp,
  ShapeFactoryInput,
  ShapeRef,
  ShapeStyleInput,
  StartInput,
  StepInput,
  UnwrapShapeOp,
  UpdateConnectorOp,
  UpdateHomeLoopOp,
  UpdateLayerOp,
  UpdateShapeOp,
  UpdateWhereOp,
  ShapeFilter,
  ConnectorFilter,
  ViewLook,
  WhatIfInput,
  WrapShapesOp,
} from './ops'
export { OpError } from './fields'
export { checkAnswered, checkDiagram, checkDocument, checkReport, describeCheck, describeFindings, summarizeFindings } from './check'
export { checkAnswer, fixableSaid, fixFor, operationWritten } from './checkCures'
export type { CheckAnswer, CuredFinding, FixOperation } from './checkCures'
export { findingsApart } from './cures'
export { PICTURE_SIZE, pictureNames } from './pictureNames'
export type { CheckReport, DiagramChecked, Finding, FindingKind } from './check'
export type { Pictured } from './pictureNames'
export { AskedError, FACTORY_PARTS, readCheckAsked, readFactoryAsked } from './asked'
export type { CheckAsked, FactoryAsked } from './asked'
export { layoutDiagram } from './layout'
export type { LayoutDirection, LayoutOptions, LayoutOutcome } from './layout'
export { describeDocument, summarize } from './outline'
export type { DocumentSummary } from './outline'
export { describeFactory, describeRun, describeScenario, factoryProblems, scenarioFindings, stripWords, workAsked } from './factoryText'
export type { DescribeRunOptions, WorkAsked } from './factoryText'
export { factoryReport, FactoryRequestError, KEPT_RUNS_LIMIT, readRunRequest, runScenario, scenarioBeats, scenarioList, scenarioNamed, whatWasTried, whatWasTriedAsking, withKeptRun, withKeptRunsOf, workedOutWhole } from './factory'
export type { FactoryConnector, FactoryPart, FactoryProblemInfo, FactoryReport, FactoryShape, RunComparison, RunPart, RunPlay, RunReport, RunRequest, RunTrace, RunWanted, ScenarioInfo } from './factory'
export { hasImportEnding, IMPORT_ENDINGS, IMPORT_WORDS, importRun, quotedName, readImportRequest, STANDARD_INPUT, traceFileName } from './traces'
export type { ImportOptions, ImportRequest, RecordedBlock, RecordedReport } from './traces'
export { askedOf } from './factory'
export type { RunAsked } from './factory'
export { countLucks, withLucks } from './lucks'
export { LineFullError, placeInLine } from './inTurn'
export { runScenarioInSlices, workedOutInSlices } from './runInSlices'
export type { LucksCheck, LucksCounted, LucksGroup, LucksNone, LucksPair, LucksRange, LucksReport, LucksTallies } from './lucks'
export { describeView, diagramNamed, FACTORY_LENS_IDS, FACTORY_VIEW_IDS, FOLLOW_ORDERS, MAX_UI_ACTIONS, PLAYBACK_VERBS, readFollow, readViewState, resolveUiActions, UI_ACTION_TYPES, UiActionError, wayToDiagram, workToFollow } from './view'
export type { ResolveOptions, UiAction, UiFactoryLens, UiFactoryView, UiFollow, UiPlayback, UiViewMode, UiViewpoint, ViewState } from './view'
export { describeChanges, factoryChanged, MAX_CHANGE_LINES } from './diff'
export type { DescribeChangesOptions } from './diff'
export { catalogue, cfnTypeCount, conceptAbout, findAwsResources, findCfnTypes, findConcepts, isAwsConcept, isTooLongToSearch, listAwsConcepts, listConcepts, listKinds, LONGEST_SEARCH, moreAwsResources, moreCfnTypes, SEARCH_TOO_LONG, searchedSays } from './catalogue'
export type { AwsConceptInfo, Catalogue, CfnTypesFound, ConceptInfo, KindInfo, NamedColor, ThemeInfo } from './catalogue'
