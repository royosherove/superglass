import {
  BACKGROUNDS,
  conceptLook,
  createDocument,
  createEdge,
  FIRST_LAYER_NAME,
  createLayer,
  createNode,
  LINE_COLORS,
  PALETTE,
} from '../model/defaults'
import { arriveUpright, becomeConcept, changeKind, promptLeavesWithConcept, takeMeaning } from '../model/become'
import { brokenAddress, notRead } from '../art/imageText'
import { hasOfficialArt, isOutsideSet, isShapeTheme, shapeThemes } from '../art/registry'
import { lookAtPackSets } from '../extend/icons/packSetsHere'
import { svgWorkOfBatch } from '../art/readSvg'
import type { SvgWork } from '../art/readSvg'
import { judgeSentArtwork, readSentArtwork } from './sentArtwork'
import { bodyParts, wearFigure } from '../solid/body'
import { builtParts, giveHeight, KEEP, liesFlat, noFigureOf, readSentParts, sentParts, standOnBase, takeParts } from './sentParts'
import type { SentBeside } from './sentParts'
import { svgParts } from './svgPart'
import type { SvgParts } from './svgPart'
import type { ShapeParts } from '../solid/parts'
import { canvasPictureSent } from '../files/words'
import { keptFile, layFiles, sentPicture, takeFile } from './files'
import type { SentFile } from './files'
import { insertDiagramBy } from './insertDiagram'
import { updateFromOriginalBy } from './updateFromOriginal'
import type { Follows } from './followSaid'
import type { InsertDoor } from './insertDiagram'
import { layLink, readSentLink, warnAddressesGone } from './linkSentForShape'
import { FIELD_OF_INSERT, INSERT_DOES_THAT, madeEmptyButThere, originalId } from './originals'
import type { Originals } from './originals'
import { layAddedPictures, readAddPictures } from './picturesForNote'
import { callAloneWords } from '../factory/advice/callAlone'
import { startsAgainAt } from '../factory/advice/startAgain'
import { isStickyNote, readsAsMarkdown } from '../model/noteDoc'
import { goneNewlyNamed, picturesNotNamed } from '../model/noteDocBlocks'
import { picturesThere } from '../model/noteDocPictures'
import { ownCopy } from '../model/ownCopy'
import { endElsewhereFirst, phasesOf, placeSaidFrom } from '../model/phases'
import { canvasPictureFill, canvasPictureId, PICTURE_TILE, PICTURE_WORDS, withCanvasPicture } from '../model/pictureFill'
import { promptSwapped, withPrompt } from '../model/prompt'
import { markPatch } from '../model/shapeColours'
import { cutWarnings } from '../factory/story/captionFit'
import { checkScenario, MEASURES, readFactory } from '../factory/engine'
import type { FactoryGraph } from '../factory/engine'
import { PLAYS } from '../factory/bottleneck'
import { stepsThatCannot as stepsThatCannotAsRead, storiesWorse } from '../factory/storiesCannot'
import { playingInstead } from '../factory/movie/edit'
import { planTurn, shapeOfTurn, turnedSays, whileLaidSays, whileLays, whileLeft, whileLeftSays } from '../factory/build'
import type { LoopStep } from '../factory/build'
import { makesNoneIn, movedWords, worksInside } from '../factory/build/movedInside'
import { adoptPatches, expand, expandPreset, FACTORY_PRESETS, inForce, offerOf, offersFor } from '../factory/simulate'
import { explainsSaid } from '../factory/whileQuiet'
import { nameNow } from '../factory/words/callWaits'
import { LINES_ANSWERED, linesTurned } from '../freehand/words'
import { copyOffsetAmong } from '../geometry/copyBeside'
import { placeBeyond, type RoomsHeld } from '../geometry/copyBeside'
import { getRoutes, whyNoCable } from '../geometry/routing'
import { hundredth, sankeyLaid, sankeysForgotten, settledOf } from '../geometry/sankeyLaid'
import type { SankeyLaid } from '../geometry/sankeyLaid'
import { sankeyOrder } from '../geometry/sankeyOrder'
import { withBarsInHand, withSankeysSettled } from '../geometry/sankeySettle'
import { glyphIds, hasGlyph } from '../glyphs'
import { keepIconMode, layFillRun, layFrame, layTitleAs, lookLinesAtEnd, movementLinesAtEnd, noteMovement, present, readCorner, readFillRun, readFont, readFrame, readGlow, readIconMode, readInks, readLabelMode, readPrompt, readMovement, readRadius, readTitleAs, sayCameInLook, sayCornerKept, sayCounted, sayFontWraps, sayRadiusKept } from '../look/fields'
import { LOOK_NAMES } from '../look/canvasLook'
import type { WrittenFont, WrittenIconMode } from '../look/fields'
import { connectorsTakingFont, sayFontLeftOnBand, sayFontOffBand } from '../look/fields'
import { takesPoint } from '../startEnd/points'
import { namesUnreadAtEnd } from './namesUnreadAtEnd'
import { noteDataFlow, packetsLineAtEnd } from './packetsShow'
import { POINT_WORDS } from './pointWords'
import type { PointKey } from './pointWords'
import { GLOW_BOUNDS, HALO_GONE } from '../look/glow'
import { batchHand, began, beginsAgain, handWins, laidIntoLook } from '../look/hand'
import type { BatchHand } from '../look/hand'
import { brandWork, layerIntoBrand } from '../look/brand'
import { connectorJoins, joinsLook } from '../look/joins'
import { keptOf, LOOKS_ASKED, withKept } from '../look/kept'
import { fillNamed, fillsInUse } from '../look/fillsInUse'
import type { FillInUse } from '../look/fillsInUse'
import { applyLook, lookOfTheCanvas, shapeIntoLook, shapeOutOfLook } from '../look/palette'
import type { LookAsked } from '../look/palette'
import { canvasGradientSays, gradientOfShapeForm, leftToTheme, lookLaidSays } from '../look/words'
import { FONT_NOT_ON_A_BAND, FONT_WENT_WITH_THE_BAND } from '../look/words'
import { documentBackground, layOwn, settingsInside } from '../model/backgroundOf'
import { GRID_STYLES, MARK_FORMS, SHAPE_FONTS } from '../model/choices'
import { isHexColor, NO_TEXT_PLATE } from '../model/colors'
import type { Cover } from '../model/cover'
import { decisionsOf, nameIn } from '../model/decisions'
import type { Considered, DecisionState } from '../model/decisions'
import { followDecisions } from '../model/decisionsFollow'
import { contentOf, flattenToRoot, newSubDiagram, ROOT_DIAGRAM, spotOf, subDiagramNameFor } from '../model/diagrams'
import type { Spot } from '../model/diagrams'
import { DIM_AUTO, DIM_LEVEL } from '../model/dimSetting'
import { layTurn, NOTATIONS } from '../model/notations'
import type { NotationTurn } from '../model/notations'
import { adoptChanges, BUILT_IN_SCENARIOS, createWhatIf, DEFAULT_FACTORY_DOC, defaultLinkRole, edgeLookForRole, edgeLookForRoleWithMeaning, headsAsMade, kindsOf, noteDashSaid, relookAtShapes, resolveEdgeFactory, resolveNodeFactory, staysOut, runsFrom, scenarioIdFromOutside, WORK_KINDS, withoutRefs } from '../model/factory'
import { DEG2RAD, footprintBounds, footprintUnion, pointInFootprint, rectsIntersect, rotateLocal } from '../model/geometry'
import { ACCOUNT_ID_MAX_LENGTH, accountIdOf, accountZoneConcepts, isAccountZone } from '../model/accountId'
import { PatternWork } from '../model/labelPattern'
import { layerHeights } from '../model/layerRoom'
import { layersGo, placesRead } from '../model/layersApart'
import { forgetHeadsSaid, HEAD_FIELDS, headFieldsSaid, noteHeadsSaid, saidHeads } from '../model/headsSaid'
import type { HeadField } from '../model/headsSaid'
import { LINE_MEANINGS } from '../model/lineMeaning'
import type { LineMeaning } from '../model/lineMeaning'
import { LOOP_LOGIC_KINDS, loopLogicOf } from '../model/loopLogic'
import type { LoopLogic } from '../model/loopLogic'
import { addLayerAt, layLayers, moveLayerAt, takeLayerAt } from '../model/layerList'
import { applyLayerMerge, isNodeEditable, planLayerMerge } from '../model/layers'
import { alignPositions, applyMoves, bendsThatTravel, bendsUnder, canChange, distributePositions, fixedBlocksStay, oneDistanceABlock, planMoves, tidy, zoneContents } from '../model/lineUp'
import type { AlignEdge, Axis } from '../model/lineUp'
import { dropEmptyLayers, dropFirstLayer, firstLayerUnneeded, layersLeftEmpty, leftEmptySentence, looksLikeFirstLayer, lowestLayerInUse, thingsOnLayers, type Stack } from '../model/layersLeft'
import { layerHeldBy, layerMoveReach, layerMoveSet, layerStep, moveLayer, stayedSays } from '../model/layerMove'
import { applyLayerSplit, letGoOfSplitBox, planLayerSplit } from '../model/layerSplit'
import { keepSheet, keepSheetBox, keepSheetGlow, keepSheetShape, keepSheetTint, SHEET_SHAPES, SHEET_TINT_BOUNDS, sheetBoxKept, sheetGlowTooFaint, sheetMark, sheetShapeOf, sheetTintOf } from '../model/layerSheet'
import type { SheetBox, SheetShape } from '../model/layerSheet'
import { keptSheetMargin, rectSheetBox, sheetBoxRect } from '../model/sheetPlace'
import { dropWhatItsKindHad } from '../model/wentWithKind'
import { applyMoveInto, idInside, moveIntoRefusal, readyMoveInto } from '../model/moveInto'
import { applyWrap, planWrap, wrapShape } from '../model/wrap'
import { ZONE_STRENGTH_BOUNDS, ZONE_STRENGTHS_TAKEN, zoneStrengthSent } from '../model/zoneStrengths'
import { homeLoopsLetGoSentence, homeLoopsUnwrappedSentence } from '../model/homeLoopTravel'
import { homeLoopsCopied, layCopies, shiftOnto, storeysLacking } from '../model/copy'
import { applyUnwrap, planUnwrap, unwrapRefusal, wayOutFor } from '../model/unwrap'
import type { UnwrapPlan } from '../model/unwrap'
import { crowdedSentence, storiesCannotSentence, unsaidEndsSentence } from '../model/unwrapSaid'
import { EXPLAIN_TITLES, explainItems, explanationOf, sameWords, withoutUnshown } from '../model/explanation'
import { CANVAS_RUN_WORDS, canvasRun, FILL_DIRECTION_USUAL, FILL_DIRECTIONS, withCanvasRun, withoutCanvasRun } from '../model/fillRun'
import type { FillDirection } from '../model/fillRun'
import { gridColourReads } from '../model/gridLook'
import { blocksOf, group, groupsOf, groupWordByShape, groupWordsOf, settleGroups, ungroup, whyNoGroup } from '../model/group'
import { grewPastInAll, grewPastSankeys, heldInAll, holdsNoMore } from '../model/held'
import { countHomeLoops, createHomeLoop, dropHomeLoops, HOME_LOOP_BEND_BY_MOST, homeLoopBends, homeLoopBendsKey, homeLoopsOf, isHomeLoopWide, patchedHomeLoop, putHomeLoop, trueHomeLoopBends, whyNoHomeLoop, whyNoMember, withMember, withoutLostHomeLoops, withoutMember } from '../model/homeLoop'
import type { HomeLoopCounts, HomeLoopTrip, LeftMember, LostBend } from '../model/homeLoop'
import type { Along } from '../model/insideCopy'
import { insideShape, liveDiagrams } from '../model/insideEnds'
import { listWords } from '../model/listWords'
import { reversedInPlace } from '../model/reverse'
import { renameSavedView } from '../model/savedViewNamed'
import { SANKEY_LIMITS, asPlainConnector, createSankey, isBandBow, isSankey, isSankeyUnit, lockedBarsOf, patchedSankey, readSankeys, sankeyHandOf, sankeysCarried, sankeysHeld, sankeysMadeTrue, sankeysOf, withSankey, withoutSankeys } from '../model/sankey'
import type { Band, SankeyPatch, SankeysRead } from '../model/sankey'
import { themeDealt } from '../model/sankeyColours'
import { READINGS_OF_A_MOVE, sankeysCopied, sankeysLeftSentence } from '../model/sankeyTravel'
import { barKey, sankeyMade, sankeyMerged, withSankeyParts } from '../model/sankeyMade'
import type { SankeyMadeRead } from '../model/sankeyMade'
import { SANKEY_STYLES, SANKEY_THEMES } from '../model/sankeyStyle'
import type { SankeyTableRow } from '../model/sankeyTable'
import { LOOK_ANGLES, markStartView, opensTurning, START_VIEW_NAME, startViewOf, turnStartView } from '../model/startView'
import { emptyName, isZone, lookWritten, placeMoved } from '../model/shapeDiffers'
import { READY_STATES, STATE_MAX_LENGTH, stateOf } from '../model/shapeState'
import { namesShape, type StepRefList } from '../model/stepFields'
import { readingOrder } from '../commands/navigate'
import { changeMark } from '../workMark/marked'
import type { MarkChange } from '../workMark/marked'
import { asTextSizeField, boundMetBy, newShapeTextSize, SHAPE_TEXT_SIZE, TEXT_SIZE_BOUNDS, TEXT_SIZE_FIELD, withShapeTextSize } from '../model/textSize'
import type { TextSizeBound } from '../model/textSize'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import { cleanText, count as counted, FACTORY_LIMITS, isFactName, isOutcomeName, isUsableId as fileKeepsId, LIMITS, writtenTooLong } from '../model/validate'
import type { TooManyInAll } from '../model/validate'
import { connectorTest, lettersOfConnectorRule, lettersOfShapeRule, matchShapes, nameKey as normal, SHAPE_KINDS, shapesByName, shapesMatcher, shapeTest } from '../model/shapeFilter'
import type { ColorInput, ConnectorFilter, LayerRef, ShapeFilter, ShapeRef, ShapesByName, StrictLookups } from '../model/shapeFilter'
import type { Rect2 } from '../model/geometry'
import type {
  AnchorSide,
  ArchDocument,
  ArrowHead,
  CameraPose,
  Color,
  DashStyle,
  DiagramContent,
  DocSettings,
  Doer,
  EdgeFactory,
  EdgeFlow,
  EdgeItem,
  EdgeRef,
  EdgeRouting,
  EdgeStyle,
  Explanation,
  FactoryDoc,
  GridStyle,
  HomeLoop,
  HomeLoopBendPoint,
  HomeLoopPatch,
  ID,
  LabelMode,
  Layer,
  LinkRole,
  MarkForm,
  MeasureId,
  NodeFactory,
  NodeItem,
  NodeRef,
  NodeRole,
  NodeRouting,
  NodeSim,
  NodeStyle,
  Projection,
  SavedView,
  Scenario,
  Sankey,
  SankeyHand,
  ScenarioChange,
  ScenarioCheck,
  ScenarioClock,
  ScenarioStart,
  ScenarioStep,
  Seconds,
  ShapeKind,
  Size3,
  StationRole,
  StepHop,
  StepLight,
  StepLook,
  SubDiagram,
  Vec2,
  WhatIf,
  WorkKindId,
} from '../model/types'
import { crossingsIn, finishConnectors, leftToFixIn, ordersIn } from './arrangedLeaves'
import type { ArrangementsKept } from './arrangedLeaves'
import { brandAsked, brandLaid, COLOURS_ARE_A_BRAND, FONT_IS_OF_A_BRAND, withRoad } from './brandLaid'
import type { BrandAsked } from './brandLaid'
import { brandsOfBatch } from './brandsForBatch'
import type { BrandHere, BrandsDoor, BrandsOfBatch } from './brandsForBatch'
import { brandPicture } from './brandPicture'
import type { BrandWorn } from './brandPicture'
import { BATCH_KINDS_TELL, LAYING_PLACE_WORK, LEAVES_LABELS, LEGEND_THING_WORK, listedWork, MARKING_THING_WORK, RULE_THING_WORK, ruleLettersWork, toldBeforehand, toldOfDocument, writtenWork } from './batchKindsTell'
import { NOT_BUNDLED } from './bundlesSaid'
import { copiesLaidSaid } from './copiesLaidSaid'
import { arrangingCures, checkContent, checkWork, columnsWidth, loopsLeft } from './check'
import type { LoopsKept } from './check'
import type { CheckSteps } from './checkBound'
import { findConcept, withOtherConcepts } from './conceptNamed'
import { writeCover } from './coverDoor'
import { removeDecisionNamed, setDecision as setDecisionBy } from './decisions'
import type { CuredKind, CureOperation } from './cures'
import { CONNECTOR_TEXT_COLOURS } from './diff'
import { layoutLeavesSays, leftAsTheyWere } from './layoutCures'
import { fixingSteps, fixSays, leftToFix, planFix, readFix, staying, TOO_MUCH_FIXING } from './fixOperation'
import type { DecisionDoor } from './decisions'
import { explanationField, heldByHandAlone } from './explanationField'
import { didYouMean, distance, Fields, insideCurlyMarks, isRecord, isUsableId, LONGEST_SHOWN, MOST_IDS_SHOWN, OpError, show, showLines, showSome, showWhole } from './fields'
import { bendByAboveMost, bendSaysMore, bendsBesideAnotherEnd, HIDDEN_WORDS, homeLoopAdded, homeLoopBendRefused, homeLoopListed, homeLoopPassesNoMore, homeLoopPassRefused, homeLoopRefused, homeLoopRemoved, homeLoopUpdated, moreLeftHomeLoops, MOST_LEFT_SAID, noBendsList, noHomeLoopBetween, noLoopWide, noHomeLoopCalled, noHiddenTrip, noHomeLoopRef, noPassedList, NO_MORE_LOOPS_FIT, NOTHING_TO_CHANGE, REVERSE_BESIDE_AN_END, stillPassed, tooManyPassed } from './homeLoopSaid'
import type { LoopShapesSaid, NoPassed, ShapeSaid } from './homeLoopSaid'
import { behindSays, readBy, sayAsRead, usualFlowIsNoneSays } from './connectorRead'
import { meaningGainedSays, relationsSay, startOutSays, stepOnRelationSays } from './relationSaid'
import type { ConnectorNoted } from './connectorRead'
import { oneLine, quoted, saidApart, sayShape, textSaid, withShapesSaid } from './labelSaid'
import { elsewhereFrom, liesOutsideFrom } from './zoneByPhase'
import type { LiesOutside } from './zoneByPhase'
import { sheetBoxWritten, sheetDrawnOf } from './sheetSaid'
import type { Fail, Roads } from './fields'
import { pictureOnShapes } from './pictureOnShapes'
import type { PictureOnShapes } from './pictureOnShapes'
import { readConnectorFilter, readShapeFilter } from './filterRead'
import { layersPutOver } from './layersPutOver'
import { crowdedIn3d } from './roomIn3d'
import { barsLeftSaid, layoutDiagram, pastAFile, sankeysStanding, ZONE_PADDING, ZONE_TITLE, ZONES_DEEP_AT_MOST, ZonesTooDeep } from './layout'
import { isStranger, noteGrownOver, noteLaidOut, putByHand, standInNone, strangersOf, strangersSaid } from './grownOver'
import type { GrownOver, ZoneGrown } from './grownOver'
import { closeBy, crossingsNow, noRoom, placeShapes, ROOM_WORK_AT_MOST, tooLong, zoneFinder } from './layoutShapes'
import type { NoRoom, ShapesAsked } from './layoutShapes'
import { nameReach } from './pictureNames'
import { colourSaid, colourSample, readColourMeanings } from './colourLegendRows'
import type { ColourMeaning } from './colourLegendRows'
import { legendRowIds, legendZoneId } from './legendIds'
import { LEGEND_TEXT_SIZE, legendPlaces, legendTextRoom, legendWordsRoom } from './legendLaid'
import type { LegendThing } from './legendIds'
import type { Footprint } from './legendLaid'
import { coloursStanding, legendsStanding, legendThingsStanding } from './legendStanding'
import { badgeSample, LEGEND_BADGE, lookOf, readThings, shapeSample } from './legendThings'
import type { ShapeLook, ThingAsked } from './legendThings'
import { LEGEND_SAMPLE, lineLegendRows } from './lineLegendRows'
import type { Count } from './layoutShapes'
import { tidyConnectorsAlone } from './connectorsAlone'
import { connectorsAfter, connectorsRead } from './connectorsKept'
import type { ConnectorsKept } from './connectorsKept'
import { connectorsNamed } from './connectorsNamed'
import { leastWorkOf, TIDY_WORK_AT_MOST, writeRoute } from './connectorTidy'
import { DEFAULT_LAYOUT_STRATEGY, LAYOUT_STRATEGIES, LAYOUT_STRATEGY_NAMES } from './layoutStrategies'
import { farEndSaid, isLoop } from './loopSaid'
import {
  BACK_NEEDS_VALUE,
  backNeedsBand,
  bandBendsSaid,
  bandStraightSaid,
  bendOffConnectorSaid,
  bowNeedsBand,
  barCarriedSaid,
  barHeldSaid,
  barWentCarriedSaid,
  barsGoBackSaid,
  barsTallSaid,
  backsOpenedSaid,
  bandCarriesSaid,
  bandIsPlainSaid,
  bandMadeSaid,
  bandsFull,
  barNamedTwice,
  closesNoRing,
  columnsLetGoSaid,
  columnsSaid,
  connectorIsBandSaid,
  diagramFull,
  goesBackSaid,
  handLaidSaid,
  keepsItsId,
  lockedBarsTakeNoLinks,
  linkFitsSeveral,
  linkNoObject,
  linkNotTaken,
  linkNoValue,
  linksLaidSaid,
  linksLeftOut,
  linkToItself,
  MOST_LINKS_SAID,
  NO_COLUMNS,
  NO_HAND,
  NO_ORDER,
  NO_UNIT,
  noBarCalled,
  noColumn,
  noPlaceByHand,
  notFollowedSaid,
  noLinkLaid,
  noLinks,
  noSankeyCalled,
  noSankeyRef,
  onlyBesideSankey,
  NOTHING_TO_LAY,
  orderNamesTooMany,
  orderOfSeveralColumns,
  orderSaid,
  placesGivenUpSaid,
  RECORD_NOT_LAID,
  recordSaid,
  setByHandReplacedSaid,
  REPLACE_NEEDS_LINKS,
  replaceNeedsEveryLink,
  SANKEY_NOT_MADE,
  sankeyCarriedSaid,
  sankeyWentCarriedSaid,
  sankeyChangedSaid,
  sankeyMadeSaid,
  sankeyRemoved,
  sankeyRemovedBarsKept,
  SIZE_NEEDS_BOTH,
  TOO_MANY_BANDS,
  tooManyLinks,
  unnamedRemovedSaid,
  valueNeedsBars,
  wordsKeptSaid,
} from './sankeySaid'
import { barsOfSankeys, type BarsOfSankeys } from './sankeyBarsAmong'
import type { BarSaid, LinksLeftOut } from './sankeySaid'
import { barsNotFollowed, handOfBar, sankeyNamed } from './sankeyRead'
import { outlinesSaid, pictureForBatch, withPackShapesLaid } from './packsForBatch'
import { layAndSay, layPhaseMarks, PHASES_BY_SET_PHASE, readPhaseMarks, removePhase as removePhaseBy, setPhase as setPhaseBy } from './phases'
import type { PhaseDoor } from './phases'
import { editShapesFromPhase, firstPhaseSaid, readFromPhase } from './shapeFromPhase'
import type { SentFromPhase, ShapeDoor } from './shapeFromPhase'
import { markEveryIntended } from './markEveryIntended'
import type { FindingLeft } from './markEveryIntended'
import { SIDES_WORK_AT_MOST, sidesNotChosen } from './reroute'
import { equalJoined } from './equalWarnings'
import { nextOfBatch } from './next'
import type { NextFacts } from './next'
import { countedByStrict, letPass, strictRefusal } from './strictBatch'
import { layOneAtATime, looksOf, looksWentSaid, readOneAtATime, startsAgainOf, startsAgainRefused, startsAgainSaid, statesOfStepsSaid, withNamesToSay } from './steps'
import { STARTS_AGAIN_MEANS, startsAgainBy } from './stepWords'
import type { StepRef } from './steps'
import { batchTooLong } from './tooLongSaid'
import { marksOnGoneSteps, moviesOfGoneScenario, removeMovie as removeMovieBy, setMovie as setMovieBy } from './movies'
import type { MovieDoor } from './movies'
import { ceilTo, spotsOfALayer } from './nextFreeSpot'
import type { SpotsOfALayer, SpotsTold } from './nextFreeSpot'
import type { MovieMode, MovieShape } from '../model/movie'
import { innerDiagram, keptExtensionRefused, packSetNotHere } from './view'
import type { Gaps, LayoutDirection, LayoutOptions, LayoutOutcome, LeftToFix } from './layout'
import type { LayoutStrategy } from './layoutStrategies'
import { setNotationBy } from './turnNotation'
import type { NotationDoor } from './turnNotation'
import { DREW_A_ZONE, isDrawnAsZone } from './zoneConcepts'

/**
 * The operation vocabulary: everything an agent needs to build and edit a diagram, as plain JSON, without
 * touching the document structure.
 *
 *   applyOps(doc, [
 *     { op: 'addLayer', name: 'Services' },
 *     { op: 'addShape', concept: 'gateway', label: 'API gateway', layer: 'Services' },
 *     { op: 'addShape', concept: 'database', label: 'Orders' },
 *     { op: 'connect', from: 'API gateway', to: 'Orders', label: 'reads' },
 *     { op: 'layout' },
 *   ])
 *
 * - Shapes are referred to by id or by label, layers by id or by name, connectors by id, by label or as
 *   `{ from, to }`. A reference must match exactly one thing; otherwise the op is refused with a message that
 *   says what is there.
 * - A batch is all or nothing: the first op that cannot be applied throws an `OpError` naming its index, and
 *   the document passed in is never changed (`applyOps` is pure and returns a new document).
 * - New ids are short and predictable (`n4`, `e2`, `l3`, `g1`, `v1`); an op may also bring its own `id`.
 * - Every op may carry `"diagram": "<sub-diagram id or name>"` to work inside the diagram a shape explodes into
 *   (ARCHITECTURE §4.10). Without it the op works on the root diagram.
 * - Shapes, connectors and layers are made by the model factories, so their defaults match the app's.
 * - What a shape or a connector does in a run (the AI factory interface) is its `factory`: any fields of
 *   `NodeFactory` or `EdgeFactory` (src/model/types.ts); null for a field puts it back to its default. Scenarios,
 *   kinds of work and office hours are operations too: setScenario, removeScenario, adoptWhatIf, setWorkKind,
 *   removeWorkKind, setFactory. What is removed from the drawing goes out of the scenarios in the same batch.
 * - A connector is drawn for the interface the person works in (`applyOps(doc, ops, { interface })`; absent:
 *   AI factory): there `connect` gives it the look, and the data flow, of what the rules read it as, and a
 *   connector turned round (`reverse`) takes with it the looks of what the turn makes other kinds, and says what
 *   the turn did to a run; in Basic both do what they always did (docs/design/ai-factory-spec.md, 12.1 and 2.10).
 *
 * docs/api.md is the reference, with an example of every op.
 */

/* ------------------------------------------------------------------- types */

// The filter "which shapes" and the two references it is written with are the model's (src/model/shapeFilter.ts):
// published here, beside the operations that take them.
export type { ConnectorFilter, LayerRef, ShapeFilter, ShapeRef }

/** The id or the label of a connector, or the two shapes it joins. */
export type ConnectorRef = string | { from: ShapeRef; to: ShapeRef }

interface Targeted {
  /** The sub-diagram to work in (its id or name). Default: the root diagram. */
  diagram?: string
}

export interface ShapeStyleInput {
  fill?: ColorInput
  stroke?: ColorInput | 'auto'
  strokeWidth?: number
  /** The outline in dashes or dots, drawn on a zone: any other shape keeps the word and its solid line. "solid" takes it off. */
  dash?: DashStyle
  /** "brackets" gives a zone four corner brackets in place of its wall and of its dashes; "whole" or null takes them off. A dash laid without this word takes them off too. Any other shape keeps the word. */
  frame?: 'brackets' | 'whole' | null
  /** "tab" lays the title of a zone on a tab in its corner; "corner" or null takes the tab off. Any other shape keeps the word. */
  titleAs?: 'tab' | 'corner' | null
  /** How strong the floor of a zone is drawn, from 0 (no floor) to 1, in the place of `opacity`; null takes the word off. A number is refused on a shape that is no zone. */
  fillOpacity?: number | null
  /** The share of its strength at which the frame of a zone is drawn, from 0 (no frame) to 1; null takes the word off. A number is refused on a shape that is no zone. */
  strokeOpacity?: number | null
  /** The share of its strength at which the title of a zone is drawn on the stage, from 0 (no title) to 1; null takes the word off. A number is refused on a shape that is no zone. */
  labelOpacity?: number | null
  textColor?: ColorInput | 'auto'
  /**
   * The colour of the mark drawn on the shape (the sign of an icon tile, a picture's own drawing): a colour, "auto"
   * for the ink that reads on its fill, or null to give a picture back the colours it was drawn in. Left out,
   * with a warning, on a shape that has no mark (src/model/shapeColours.ts has the one rule).
   */
  markColor?: ColorInput | 'auto' | null
  fontSize?: number
  bold?: boolean
  italic?: boolean
  /** "mono" sets the name or the words of a shape in the monospace font; "none" or null gives them the usual font back. */
  font?: WrittenFont | null
  /**
   * How the shape's icon is drawn, as "Icons in one colour" writes it: "mono" for one colour (the sign in one ink
   * on the shape's own fill), "outline" as "Icons as outlines" writes it (a see-through tile with its edge and
   * its sign in one ink), "none" for the icon as it was made. Left out, with a warning, on a shape that is not
   * drawn as an icon.
   */
  iconMode?: WrittenIconMode
  opacity?: number
  /** "cut" cuts the corners of a box, a rounded box or a zone straight, as wide as its radius; "round" or null gives round corners back. Any other shape keeps the word. */
  corner?: 'cut' | 'round' | null
  /** How the name of this one shape is shown, whatever the drawing says for the others: "flat" lies on the shape, "billboard" floats and faces the reader; null gives the shape back to the label mode of the drawing. */
  labelMode?: LabelMode | null
  /** How the words of the label of this one shape are coloured: "shell" draws them as the lines of a shell, each command in the colour of the text with its sign in an accent ink and each answer in a softer ink; "code" draws each comment, each quoted text and each number in an ink of its own, by one fixed rule that knows no language; "none" or null gives one ink back. */
  inks?: 'shell' | 'code' | 'none' | null
  /** A picture that repeats on the top of a plain shape or on the floor of a zone: the id of a picture among the files of the drawing, or the card an upload answered; null takes the picture off. A shape of another kind is refused where the operation names it, and passed over by a rule. */
  picture?: SentFile | null
  /** The width of one tile of that picture, in the units of the drawing: 5 to 100,000, and 40 where none is said and none stood. Sent alone, it changes the tiles of the picture that stands. */
  pictureTile?: number
}

export interface ConnectorStyleInput {
  color?: ColorInput | 'auto'
  width?: number
  dash?: DashStyle
  arrowStart?: ArrowHead
  arrowEnd?: ArrowHead
  opacity?: number
  /** The size of the connector's text, 1 to 1000; null gives the connector back the size of its drawing. */
  fontSize?: number | null
  /** The colour of the connector's text, as # and three or six hex digits; null gives the text back its usual colour. */
  textColor?: string | null
  /** The colour of the plate under the connector's text, as # and three or six hex digits; null gives the plate back its usual colour. Said without `textPlate`, it draws the plate again. */
  textBackground?: string | null
  /** The word none: no plate is drawn under the connector's text, and the line still stops at the text. null draws the plate again. */
  textPlate?: typeof NO_TEXT_PLATE | null
  /** "mono" sets the label of the connector in the monospace font, where every letter is as wide as the next; "none" gives it the usual font back, and so does null on a connector that stands. A band of a Sankey bears no label and takes none. */
  font?: WrittenFont | null
}

/** What ends the sentence that refuses a `textPlate` that is neither the word nor null. */
const TEXT_PLATE_MUST_BE = `must be the word "${NO_TEXT_PLATE}", for no plate under the text, or null for a plate drawn again.`

/**
 * What a shape does in a run: any fields of `NodeFactory` (role, by, workers, takes, varies, hours, holds,
 * patience, gathers, joins, outcomes, sends, laps, makes, every, cost, costPerHour, tokens, fails, resumes,
 * flaws, catches, budget, facts). Times are in seconds, money in dollars, shares from 0 to 1. null for a field
 * puts it back to the default of the shape's concept; `outcomes` and `facts`, when given, replace the whole map.
 * A fact named `intended.<code>` with the value "yes" marks a finding of that code as intended.
 */
export type ShapeFactoryInput = { [K in keyof NodeFactory]?: NodeFactory[K] | null }

/**
 * The mark of what leaves a shape (`NodeItem.mark`): the work, or in Basic the data, that leaves it is drawn
 * this way through every later shape, unless it left a marked shape before (the first mark stays). `color` is
 * its colour, and is needed where the shape has no mark yet; `glyph` an icon on its tile in place of its
 * kind's (null: its kind's again); `form` the tile's form, dot, diamond or triangle (null: the usual tile again).
 */
export interface MarkInput {
  color?: ColorInput
  glyph?: string | null
  form?: MarkForm | null
}

/** What a connector is in a run: any fields of `EdgeFactory` (role, carries, on, share, times, parks, only); null for a field puts it back to its default. */
export type ConnectorFactoryInput = { [K in keyof EdgeFactory]?: EdgeFactory[K] | null }

export interface AddLayerOp extends Targeted {
  op: 'addLayer'
  name?: string
  /** Above (default) or below `relativeTo`; without `relativeTo`, on top of the stack or underneath it. */
  where?: 'above' | 'below'
  relativeTo?: LayerRef
  color?: ColorInput
  visible?: boolean
  locked?: boolean
  /** As in `updateLayer`. The sheet of a new layer is see-through: the number shows once the sheet is made solid. */
  sheetTint?: number | null
  id?: ID
}

export interface UpdateLayerOp extends Targeted {
  op: 'updateLayer'
  layer: LayerRef
  name?: string
  color?: ColorInput
  visible?: boolean
  locked?: boolean
  /** New place in the stack, counted from the bottom (0). */
  index?: number
  /** Make this the ground layer: it sits at height 0 while no layer under it needs more space for a tall shape. */
  ground?: true
  /** How solid the layer's sheet is in the 3D view: 0 see-through (as every layer starts), 1 a floor that hides what lies under it. */
  solid?: number
  /**
   * The layer's sheet is outline only in the 3D view: no surface, its outer edge a striped line, its name tag as
   * it is. True takes the place of a number; false, or a number in `solid`, brings the sheet back.
   */
  outlineOnly?: boolean
  /**
   * Moves the layer across its plane by this distance, in units of the drawing: its shapes that are not locked, in
   * every phase, the bend points between them and the box it keeps of its sheet. One of the two left out is 0.
   * Done after the other fields of the operation. Refused where it would take a place past the end of the world.
   */
  moveBy?: { x?: number; z?: number }
  /**
   * The box of the layer's sheet in the 3D view: its middle (`x`, `z`) and its size, the four together. Refused
   * where it would leave a shape of the layer outside the sheet or nearer to its rim than a kept sheet lies, in
   * the outline that the layer has after this operation: the refusal says a box that holds the shapes and is
   * taken when it is sent.
   * Null: the sheet has the size that is worked out from its shapes again. Done before `moveBy`.
   */
  sheet?: SheetBox | null
  /**
   * The outline of the layer's sheet in the 3D view. "square" is the sheet that every layer starts with; null
   * takes the word off the layer, which then has that sheet again.
   */
  sheetShape?: SheetShape | null
  /**
   * How strongly the edge of the layer's sheet glows in the 3D view, over 0 up to 1: a soft light along its border
   * in the layer's colour. The sheet of the layer in hand keeps its own look. Refused where the number is too
   * small to show; 0 or null takes the glowing edge off.
   */
  sheetGlow?: number | null
  /**
   * How much more of the layer's colour its solid sheet wears in the 3D view, over 0 up to 1: 1 is the strongest
   * colour on which names stay easy to read, worked out for the canvas. A sheet that is see-through or outline
   * only keeps the number and does not show it. 0 or null gives the sheet the quiet wash of its colour again.
   */
  sheetTint?: number | null
}

export interface RemoveLayerOp extends Targeted {
  op: 'removeLayer'
  layer: LayerRef
}

/**
 * Merges layers into one, as an image editor does: every shape of the others moves to the layer that stays,
 * where it stood, and the others go. The layer that stays is `into` when it is one of them, else the topmost
 * of them; it keeps its own name, colour, lock and visibility. Where it takes back the layer that splitLayer or
 * "Split layer" made beside it, and its sheet was not moved or sized since, it is the layer that it was again.
 */
export interface MergeLayersOp extends Targeted {
  op: 'mergeLayers'
  /** Two or more layers of the diagram, by id or name. */
  layers: LayerRef[]
  /** The one of them that stays. Default: the topmost. */
  into?: LayerRef
}

/**
 * Splits a layer in two, as "Split layer" of the layers pane does: the shapes that are named go to a new layer
 * that stands beside the layer, at its height, each where it stood, and each of the two layers keeps a box of its
 * sheet from then on. A locked shape that is named stays. mergeLayers of the two is the way back.
 */
export interface SplitLayerOp extends Targeted {
  op: 'splitLayer'
  /** The layer to split, by id or name. */
  layer: LayerRef
  /** The shapes of that layer that go to the new layer, by id or label; not all of them. Left out: the new layer is empty. */
  shapes?: ShapeRef[]
  /** What the new layer is called. Left out: the name of the layer with the first number from 2 on that no layer bears. */
  name?: string
  id?: ID
}

export interface AddShapeOp extends Targeted {
  op: 'addShape'
  /** A shape kind (see the catalogue). Default: the concept's kind, else `roundedBox`. */
  kind?: ShapeKind
  /** A concept id or name from the catalogue: brings its shape, colour, size, label and flow behaviour. */
  concept?: string
  label?: string
  /**
   * On a sticky note alone (`kind` "note" and no concept): `"markdown"` makes its label a small document, read as
   * Markdown; null or nothing, a plain note. `label` alone never changes it.
   */
  labelAs?: 'markdown' | null
  /**
   * On a sticky note alone: one to four pictures that the note keeps from then on, each the id of a file of the
   * drawing or a card with the picture as `data`. The note reads as Markdown, and a line of its label names each by
   * its number, `![what it shows](picture 1)`: one that the label does not name gets a line at the end.
   */
  addPictures?: SentFile[]
  /** Default: the ground layer. */
  layer?: LayerRef
  /** Centre of the shape on its layer, or `"auto"` (default): the next free spot. */
  position?: 'auto' | Vec2
  /** A zone (its id or label) to put the shape inside: it goes on the zone's layer, in the zone, which grows to hold it, as do the zones around it. */
  in?: ShapeRef
  size?: Partial<Size3>
  style?: ShapeStyleInput
  /** Elevation of the shape's base above its layer. */
  lift?: number
  /** Degrees, clockwise seen from above. */
  rotation?: number
  /** Data-flow behaviour. */
  flow?: Partial<NodeSim>
  /** What it does in a run (the AI factory interface). */
  factory?: ShapeFactoryInput
  /** How what leaves it is drawn from there on, through every later shape. */
  mark?: MarkInput
  locked?: boolean
  /** Where the shape stands, in a short word of your own: "planned", "built", "tested". */
  state?: string
  /** The id of the account that an account zone stands for, as text: "123456789012". Only with a concept that is an account zone. */
  accountId?: string
  /**
   * On a Diagram shape alone (`concept` "linked-diagram"): the diagram of the workspace that the shape links to, by
   * its id or by its file. No operation links one to a web address.
   */
  linkedDiagram?: string
  /** true: a run starts at this shape; false: none starts here, whatever the drawing reads. Not for a text or a note. */
  startPoint?: boolean
  /** true: a run ends at this shape; false: none ends here, whatever the drawing reads. Not for a text or a note. */
  endPoint?: boolean
  /** For kind `image`: the picture as a base64 `data:image/…` URL. */
  image?: string
  /**
   * For kind `image`, in place of `image`: a stored file the shape shows. An id of the document's files, or the
   * card an upload answered ({ hash, bytes, type, name }), which makes its entry or finds the one with the same hash.
   */
  file?: SentFile
  /**
   * A picture of your own, as SVG text in the artwork format (docs/api.md: a viewBox, plain shapes, no scripts
   * or images). The shape becomes artwork: its footprint follows the picture and its name goes underneath.
   * "brand:logo" is the logo of the brand that the drawing wears.
   */
  artSvg?: string
  /**
   * A shape of your own that STANDS in 3D, written as parts: { "superglass": "shape/1", "parts": [ … ] } (docs/api.md,
   * "A shape of parts"), or the list of parts alone. In place of a kind. The shape becomes kind "art"; its size is the
   * base its figure stands on, which the answer says; "size" beside it makes the figure smaller or larger. "concept"
   * beside it says what the figure is, for a run, a story and a notation, and changes nothing of its look.
   */
  parts?: ShapeParts | ShapeParts['parts']
  id?: ID
}

export interface UpdateShapeOp extends Targeted {
  op: 'updateShape'
  /** One shape, or `shapes`: a list of them, or `"all"` for every shape of the diagram (to restyle them together). */
  shape?: ShapeRef
  shapes?: ShapeRef[] | 'all'
  /**
   * The id or the name of a phase of the drawing: the `label`, `position`, `size` and `concept` or `kind` sent with
   * it count from that phase on, and earlier phases keep the shape as it was. Every other field counts in every
   * phase and is refused beside it (./shapeFromPhase.ts). Without it, as with null, an operation is of every phase.
   */
  fromPhase?: string | null
  /**
   * On a sticky note with pictures it keeps a line of its own for each picture that reads
   * `![what it shows](picture 1)`: `addPictures` adds one, and no operation takes a picture off a note.
   */
  label?: string
  /**
   * On a sticky note alone (`kind` "note" and no concept): `"markdown"` makes its label a small document, read as
   * Markdown; null makes the note plain again. `label` alone never changes it.
   */
  labelAs?: 'markdown' | null
  /**
   * Pictures for ONE sticky note, as in `addShape`: they land behind those that the note has, and the answer says
   * the number of each. `label` in the same operation may name the new numbers.
   */
  addPictures?: SentFile[]
  /**
   * A new picture for ONE shape that is artwork (kind "art"), as SVG text, judged as `addShape` judges it. The
   * shape keeps its id, its connectors and its places in the scenarios; its size follows the picture where it
   * still had the size its old picture gave it. "brand:logo" is the logo of the brand that the drawing wears. "keep" beside a new "concept" leaves the picture the shape has.
   */
  artSvg?: string
  /**
   * New parts for ONE shape that is a picture or a figure of its own (kind "art"), judged as `addShape` judges
   * them. The shape keeps its id, its connectors and its places in the scenarios; the new figure is fitted into
   * the size the shape has. A shape that the icon set draws takes parts where "concept" is sent with them. "keep"
   * beside a new "concept": the shape says what it is and keeps the figure it has.
   */
  parts?: ShapeParts | ShapeParts['parts'] | typeof KEEP
  /** A new kind. Whatever was still as the old kind made it (size, opacity, outline…) becomes as the new kind makes it. */
  kind?: ShapeKind
  /**
   * Turns the shape into this concept, drawn the way the document's shape theme draws it: whatever was still as
   * the old sort made it (the shape or picture, a dimension, a colour, the default label) becomes as the new
   * concept makes it, and whatever was changed since is kept. null only clears the tag.
   */
  concept?: string | null
  position?: Partial<Vec2>
  size?: Partial<Size3>
  style?: ShapeStyleInput
  lift?: number
  rotation?: number
  flow?: Partial<NodeSim>
  /** What it does in a run: the fields given are merged into what is stored; null for a field (or for all of `factory`) goes back to the defaults. */
  factory?: ShapeFactoryInput | null
  /** How what leaves it is drawn from there on: the parts given are set and the rest of its mark stays; null takes the mark away. */
  mark?: MarkInput | null
  locked?: boolean
  /** Where the shape stands, in a short word of your own; null takes the state off. */
  state?: string | null
  /** The id of the account that an account zone stands for, as text; null takes the id off. Only on a shape whose concept is an account zone. */
  accountId?: string | null
  /** The diagram of the workspace that a Diagram shape links to, as in `addShape`; null takes the link off. */
  linkedDiagram?: string | null
  /** true: a run starts at the shape; false: none starts there, whatever the drawing reads; null takes the word off. Not for a text or a note. */
  startPoint?: boolean | null
  /** true: a run ends at the shape; false: none ends there, whatever the drawing reads; null takes the word off. Not for a text or a note. */
  endPoint?: boolean | null
  /** Move it to this layer. */
  layer?: LayerRef
  /** Move it into this zone (its id or label): a zone takes along what stands in it. null moves it out of the zone it is in, to the next free spot. */
  in?: ShapeRef | null
}

export interface RemoveShapeOp extends Targeted {
  op: 'removeShape'
  shape?: ShapeRef
  shapes?: ShapeRef[]
}

export interface MoveToLayerOp extends Targeted {
  op: 'moveToLayer'
  shape?: ShapeRef
  shapes?: ShapeRef[]
  layer: LayerRef
  /**
   * True: each zone among the shapes goes with the shapes that stand in it, to any depth, as when a person moves
   * the zone; a shape that may not move stays. Default: the named shapes alone.
   */
  contents?: boolean
}

export interface ConnectOp extends Targeted {
  op: 'connect'
  from: ShapeRef
  /** The shape that `from` names makes a loop: a connector from the shape to itself. A zone named twice is refused. */
  to: ShapeRef
  label?: string
  routing?: EdgeRouting
  fromSide?: AnchorSide
  toSide?: AnchorSide
  /** Where along `fromSide` the connector attaches, -1 … 1 (0 the middle). Only with a side of n, s, e or w. */
  fromOffset?: number
  toOffset?: number
  /** Where the label stands along the line: 0 at its start … 1 at its end. Only with a label; left out, where the router puts it. */
  labelAlong?: number
  style?: ConnectorStyleInput
  flow?: Partial<EdgeFlow> | boolean
  /**
   * What it is in a run. In AI factory the connector gets the look of what it is read as, with or without a
   * `role` (a call is thinner, uses is dashed with a dot, a relation dotted with no arrowhead), and its data
   * flow is off for a use and a relation; `style` and `flow` still win, field by field. In Basic only a `role`
   * given here brings a look, and the data flow is left alone.
   */
  factory?: ConnectorFactoryInput
  waypoints?: Vec2[]
  /**
   * The shape inside `from` that the connector comes out of, and the shape inside `to` that it goes in at: the id
   * or the label of a shape of the diagram that `from` or `to` opens (`EdgeEnd.inside`). Without them a run goes
   * in where the app chooses and leaves when the inside is done.
   */
  fromInside?: ShapeRef
  toInside?: ShapeRef
  /**
   * The logic a loop says, only where `from` and `to` are one shape: "while" (again and again while something
   * holds) or "recursive" (the shape calls itself); null says nothing. In AI factory "while" also lays what
   * makes a run go round the loop, as in updateConnector.
   */
  logic?: LoopLogic | null
  /** What the connector says of its two shapes: "trusts" says that `from` trusts `to`; null says nothing. */
  means?: LineMeaning | null
  /** An amount, 0 to 1e15: the connector is a band of the Sankey of which `from` and `to` are two bars, as wide as its amount. Between other shapes it is refused: `setSankey` adds a bar. */
  value?: number
  /** Only with `value`: true marks the band as the one that goes back in its ring. */
  back?: boolean
  id?: ID
}

export interface UpdateConnectorOp extends Targeted {
  op: 'updateConnector'
  connector: ConnectorRef
  /** Re-attach the start of the connector to this shape (its id or label). */
  from?: ShapeRef
  /** Re-attach the end of the connector to this shape. */
  to?: ShapeRef
  label?: string
  routing?: EdgeRouting
  fromSide?: AnchorSide
  toSide?: AnchorSide
  /** Where along its side an end attaches, -1 … 1 (0 the middle); null lets the router place it again. */
  fromOffset?: number | null
  toOffset?: number | null
  /** Where the label stands along the line: 0 at its start … 1 at its end; null gives its place back to the router. Left out, it stays where it is. */
  labelAlong?: number | null
  style?: ConnectorStyleInput
  flow?: Partial<EdgeFlow> | boolean
  /** What it is in a run: merged into what is stored; null for a field (or for all of `factory`) goes back to the defaults. The look is not changed. */
  factory?: ConnectorFactoryInput | null
  /** Bend points; null or an empty list removes them. */
  waypoints?: Vec2[] | null
  /** The amount of a band of a Sankey, 0 to 1e15; on a connector between two bars of one Sankey it makes the connector a band of it; null makes a band a plain connector. */
  value?: number | null
  /** true marks a band as the one that goes back in its ring; false or null takes the mark off. */
  back?: boolean | null
  /** The bend of a band of a Sankey, -40,000 to 40,000, written as it is sent: how far its middle is pulled across the flow; 0 or null straightens the band. */
  bow?: number | null
  /**
   * The shape inside its start's shape that it comes out of, and inside its end's shape that it goes in at, as in
   * connect; null takes what an end says off. An end that is given another shape (`from`, `to`) says what the
   * operation gives and else nothing.
   */
  fromInside?: ShapeRef | null
  toInside?: ShapeRef | null
  /**
   * The logic a loop says, only on a connector whose two ends are one shape when the operation is done: "while"
   * or "recursive"; null takes it off. In AI factory "while" lays what the app's own choice lays: the loop
   * becomes a hand-off for the first way its shape ends that says no (a shape with none is given "failed" at
   * 10%), and the shape gives up after 3 laps where it had no number; a loop that was made a call, a use or a
   * hand-off of its own by hand keeps that and gets the word, and the laps where the shape had none. Any other
   * value, on a loop that said "while", takes off only a hand-off that is to the letter what "while" lays (the
   * role and the outcome "while" asks for, nothing more: one that a person made so goes too), and leaves the
   * shape as it is. In Basic the word alone is laid.
   */
  logic?: LoopLogic | null
  /** What the connector says of its two shapes: "trusts" says that the shape at its start trusts the shape at its end; null takes it off. */
  means?: LineMeaning | null
  /** Swap the two ends, whole: a way in becomes a way out. */
  reverse?: true
}

export interface RemoveConnectorOp extends Targeted {
  op: 'removeConnector'
  connector: ConnectorRef
}

/**
 * Lays a legend: a zone named Legend that holds a row for each thing it lists, a small sample and its words beside
 * it. With `colours` it says what they mean, in the words sent, and lists the styles of the connectors below them
 * where the diagram uses two or more. With `rows` it shows single things of the diagram, each with the words sent. Without
 * either, it lists the connector styles alone, the style that the most
 * connectors wear first. All of it is ordinary shapes and follows no restyle. Sent again, it takes away the legend
 * that it laid before, the zone and what it laid in it, and lays the new one in its place.
 */
export interface AddLegendOp extends Targeted {
  op: 'addLegend'
  /** What the colours mean: each fill, by its name or as `#2f7d5b`, with its words; 12 at the most, listed in this order. A colour that no shape wears is listed too, and the answer says it. */
  colours?: Record<string, string>
  /** What single things of the diagram stand for, a row each with its words: the line of a connector, the badge of a shape (its state, or that it opens a diagram) or a small picture of a shape. 12 at the most, listed under the colours. Left out: those of the legend that stands stay; an empty list takes them out. */
  rows?: ({ words: string } & ({ connector: ConnectorRef } | { badge: string } | { shape: string }))[]
  /** Beside `colours` or `rows`: false leaves the styles of the connectors out, true lists them where only one is in use too, or where a row shows a line. */
  connectors?: boolean
  /** true: a legend in every diagram of the document that has something to list (the root and all sub-diagrams) instead of one. Without `layer`, `at` and `diagram`. */
  everywhere?: boolean
  /** The layer the legend stands on. Default: the layer of the legend that stands, else the ground layer; a legend of colours goes to the lowest layer that holds something where the ground layer holds nothing. */
  layer?: LayerRef
  /** The top left corner of the zone. Default: where the legend that stands has its corner, else under everything the diagram holds, at its left edge. */
  at?: Vec2
}

/** The id of a loop, or the two shapes it runs between. A text that a loop says never names it. */
export type HomeLoopRef = string | { home: ShapeRef; end: ShapeRef }

/** A loop: a thing of its own that runs from its home shape out to its end shape and back. Never a connector. */
export interface AddHomeLoopOp extends Targeted {
  op: 'addLoop'
  home: ShapeRef
  end: ShapeRef
  /** The shapes that the loop passes on the trip out, in order from its home to its end. */
  out?: ShapeRef[]
  /** The shapes that it passes on the trip back, in order from its end to its home. */
  back?: ShapeRef[]
  /** Left out: the next colour that no loop at the home wears. */
  color?: ColorInput
  /** What the loop says on its way out and on its way back, each read as the label of a connector. Left out or empty: nothing. */
  outLabel?: string
  backLabel?: string
  /** How wide the loop is, as half its width over half its length: above 0 and at most 1, which is a full circle. Left out: the usual width. */
  wide?: number
  /** The trip that is not drawn. Left out or "none": both are drawn. */
  hidden?: HomeLoopPatch['hidden']
  /** The points that bend the way out and the way back of the new loop, as `updateLoop` takes them; null or an empty list: a plain side. */
  outBends?: HomeLoopBendPoint[] | null
  backBends?: HomeLoopBendPoint[] | null
  id?: string
}

export interface UpdateHomeLoopOp extends Targeted {
  op: 'updateLoop'
  loop: HomeLoopRef
  home?: ShapeRef
  end?: ShapeRef
  /** The shapes that the loop passes on the trip out, in place of those it passed there. An empty list: none. */
  out?: ShapeRef[]
  /** The shapes that it passes on the trip back, in place of those it passed there. An empty list: none. */
  back?: ShapeRef[]
  color?: ColorInput
  /** What the loop says on its way out and on its way back from now on; null or an empty text takes that text away. Beside `reverse`: laid on the swapped loop. */
  outLabel?: string | null
  backLabel?: string | null
  /** How wide the loop is from now on, as in `addLoop`; null gives the usual width again. Beside `reverse` it stays. */
  wide?: number | null
  /** The trip that is not drawn from now on; "none" draws both again. Beside `reverse`: the trip as the swapped loop has it. */
  hidden?: HomeLoopPatch['hidden']
  /**
   * The points that bend the way out and the way back from now on: a list stands in the place of the points of that
   * side, null or an empty list makes the side plain again. Beside `reverse`: of the trips as the swapped loop has
   * them. Not together with a `home` or an `end` that is another shape.
   */
  outBends?: HomeLoopBendPoint[] | null
  backBends?: HomeLoopBendPoint[] | null
  /** Swaps home with end and `out` with `back`. Not together with any of the four. */
  reverse?: true
}

export interface RemoveHomeLoopOp extends Targeted {
  op: 'removeLoop'
  loop: HomeLoopRef
}

/** A Sankey: its id, the id or the label of one of its bars, or the id of one of its bands. */
export type SankeyRef = string

/** One amount that flows from one bar of a Sankey to another. */
export interface SankeyLink {
  /** The bar that the amount leaves and the bar that it reaches: the name of a bar of this Sankey, or its id. A name that no bar of it wears makes a bar. */
  from: string
  to: string
  /** The amount: a number from 0 to 1e15. */
  value: number
  /** What the band says, and its colour: kept on the band as a connector keeps its label and the colour of its line (`style.color`). */
  label?: string
  color?: ColorInput
}

/**
 * Makes a Sankey from links: a bar (a shape of kind "box") for each name, a band (a connector that carries an
 * amount) for each link, and the record of the Sankey. Nobody sets a width or a place: the bars and the bands
 * lie as the amounts say. With `sankey` the Sankey that it names is changed instead: its links are laid onto it
 * (a pair of bars that has a band gets the amount, a new pair gets a band, a new name gets a bar, and nothing is
 * removed unless `replace` says so), and every other field but `id` is laid on what stands. A link that cannot
 * be taken is left out and named in a warning, and the rest is done.
 */
export interface SetSankeyOp extends Targeted {
  op: 'setSankey'
  /** The Sankey to change. Left out: a new one. */
  sankey?: SankeyRef
  /** 1 to 2,000 links. Beside `sankey` they may be left out where another field changes the Sankey. */
  links?: SankeyLink[]
  /** Only beside `sankey` and `links`: true leaves the Sankey with these links alone. A band between a pair of bars that no link names is removed, and a bar that is left without a band goes with every connector at it. */
  replace?: boolean
  /** What is counted, beside every amount: "$", "TWh", "%". One line of 12 characters at the most. Beside `sankey`, null says plain numbers again. */
  unit?: string | null
  /** How it is drawn: "ribbons" (the usual one), "paper", "outline" or "labelled". */
  style?: string
  /** Its colours: "drawing" (the usual one), "pastel", "meaning" or "one". */
  theme?: string
  /** How far each column stands lower than the one before it in 3D: 0 (flat, the usual one) to 200. */
  fall?: number
  /** The corner of its frame toward the top left of the page. Left out: under everything that the diagram holds. */
  at?: Vec2
  /** Its frame: `width` along the flow and `depth` across it, each 80 to 40,000. Left out: room for its columns and its fullest column. */
  size?: { width: number; depth: number }
  /** Only beside `sankey`: the column of a bar, by its id or its label: a whole number from 0 to 63, or null for the column that its flows give it. Null for all gives every bar back to its flows. */
  columns?: Record<string, number | null> | null
  /**
   * Only beside `sankey`: where a bar stands by hand, by its id or its label: how far from where the Sankey lays it,
   * `x` along the flow and `z` across it, each within 40,000 either way, and its upright `height`, 2 to 100,000;
   * what an entry leaves out, the Sankey says. Null puts that bar back; null for all puts every bar back.
   */
  hand?: Record<string, { x?: number; z?: number; height?: number } | null> | null
  /** Only beside `sankey`: "tidy" searches every column for an order with few crossings; a list of bars of one column (ids or labels) gives those bars, from the top, the places that they hold among them. */
  order?: 'tidy' | string[]
  /** The layer of its new bars. Left out: the ground layer, or the layer of the first bar of the Sankey that `sankey` names. */
  layer?: LayerRef
  /** The id of a new Sankey. Left out: the first of sk1, sk2 … that is free. */
  id?: ID
}

/** Removes a Sankey with its bars and every connector at them; with `keepShapes` the bars stay as shapes and the bands as plain connectors. */
export interface RemoveSankeyOp extends Targeted {
  op: 'removeSankey'
  sankey: SankeyRef
  keepShapes?: boolean
}

/** Document settings. They belong to the whole document, but for the background: with `diagram` that is of one sub-diagram. */
export interface SetSettingsOp {
  op: 'setSettings'
  /** A sub-diagram by its id or name, sent with `background` and no other setting. */
  diagram?: string
  /** A colour, or the id of a background preset such as `"paper"`; with `diagram` null takes the sub-diagram's own off, and it is drawn on that of the document again. */
  background?: ColorInput | null
  /** Where the gradient of the canvas starts: a colour as `background` takes it, sent together with `backgroundTo`; the canvas colour is then the middle of the two and is written by the app. */
  backgroundFrom?: ColorInput
  /** Where the gradient of the canvas ends: a colour, sent together with `backgroundFrom`; null takes the gradient off, and the canvas has its first colour again. */
  backgroundTo?: ColorInput | null
  /** Which way the gradient of the canvas runs: `"down"` (the usual way, said by no word of the file), `"right"`, `"up"` or `"left"`; alone it turns the gradient that the canvas shows. */
  backgroundDirection?: FillDirection
  layerSpacing?: number
  showLayerPlanes?: boolean
  showGrid?: boolean
  showShadows?: boolean
  gridSize?: number
  snapToGrid?: boolean
  /** The colour of the grid, written as # and three or six hex digits; null goes back to the usual colour, which is reckoned from the canvas colour. A colour that does not read on the canvas is kept, and the grid is drawn in the usual one. */
  gridColor?: Color | null
  /** How the grid is drawn: `"dots"` for a dot where the lines would cross; `"lines"` and null go back to lines, which a drawing says by no key. */
  gridStyle?: GridStyle | null
  /** True: three or more curved connectors of one colour, width and dash between the same two zones or shapes run side by side; false: every connector is drawn alone. Nothing is written on a connector. */
  bundles?: boolean
  /** True: the flat view, and every flat picture and file, draws each layer below the one above it, so that shapes that stand one above another in 3D no longer hide each other; false: each layer lies where its shapes stand. Nothing is moved: the positions and the 3D view stay. */
  layersApart?: boolean
  /** The drawing explains and nobody runs it: no finding about running it is listed, and a story still plays. False goes back to what the drawing holds; false is never written into the document. */
  explains?: boolean
  labelMode?: LabelMode
  /**
   * The shape theme: which set of pictures concept shapes are drawn with (`tiles`, `notation`, `schematic`,
   * `slate`, `pictograms`, `silhouettes`, `factory-floor`, `hand-drawn`, or `classic` for the plain basic shapes). Switching restyles every concept shape of the
   * document, as the app's own theme switch does; positions, labels and connectors stay.
   */
  shapeTheme?: string
  /**
   * Colours, lines, a font, a canvas and corners of your own on the whole drawing, in every diagram: a brand as an
   * object (`"format": "superglass-brand"`), the name of one that the workspace keeps, or `"none"` to take the one that is on it off. A value that somebody
   * chose stays, and the answer counts it. The drawing keeps the rules, so what later operations add comes in
   * them. What the same operation says beside the brand stands; a `palette` is laid over it.
   */
  brand?: Record<string, unknown> | string | null
  /**
   * The look of the whole drawing: `"dark"` or `"neon"` writes ordinary colours into every diagram (the canvas,
   * plain shapes in stock colours, the wash of zones, and every line, text and connector colour that would not
   * read there); `"none"` brings back every colour that the look turned and nobody changed since. The answer
   * counts what turned and how many colours of your own became automatic. A `background` in the same operation
   * stands in place of the canvas colour of the look. A shape that is added or pasted and a block that is inserted
   * while the look stands come in the look; set the look again only to take in shapes copied in an older version
   * of the app.
   */
  palette?: LookAsked
  /**
   * How far the rest steps back while a step of a scenario is lit: a share of its opacity from 0.1 (nearly gone) to
   * 0.9 (almost as drawn), or `"auto"` (the default): reckoned from the background so that names can still be read.
   */
  dimLevel?: number | 'auto'
  /** The size of the text on every connector that says none of its own, 1 to 1000; null says nothing again, which is the usual size. */
  connectorFontSize?: number | null
  /** The size of the text on the shapes of the drawing, 6 to 200, as the size of the name on a plain box: every text on every shape gets larger or smaller by the same share; null goes back to the usual size. */
  shapeFontSize?: number | null
  /** The size of the name of every layer beside its sheet in the 3D view, 1 to 1000; null goes back to the usual size. */
  layerFontSize?: number | null
  /**
   * The picture of the canvas, a PNG, JPEG, GIF or WebP: an id of the drawing's files, or the card an upload
   * answered (with `data` where the bytes travel inside it, up to 2 MB). It repeats behind the drawing, over the
   * canvas colour; null takes it off.
   */
  backgroundPicture?: SentFile | null
  /** The width of one tile of the canvas picture in the units of the drawing, 5 to 100,000: 40 where none is said and none stood. Sent alone, it changes the tiles of the picture that stands. */
  backgroundPictureTile?: number
  sim?: { speed?: number; maxPackets?: number; seed?: number; showCounters?: boolean }
}

/**
 * Writes the same drawing in another notation: every shape that has a counterpart there becomes that shape, and
 * says what it was, so that `"none"` gives each its own back. Names, places, connectors, stories and the numbers
 * of a run stay. A shape with no counterpart, and one with a figure or a picture of its own, stays and is named in
 * the answer (`say`); the `ids` are the shapes that turned. Every diagram of the document, or the one of `diagram`
 * (`"root"`: the main one).
 */
export interface SetNotationOp extends Targeted {
  op: 'setNotation'
  /** `"c4"`: a C4 model; `"threat"`: a threat model; `"plain"`: plain shapes; `"aws"`: what was a service of AWS is one again; `"none"`: each shape is what it was. */
  to: 'c4' | 'threat' | 'plain' | 'aws' | 'none'
  /** Said by hand, before the table: for a shape of the catalogue, by its id, the one that it becomes. The keys are what the shapes were before any turn. */
  map?: Record<string, string>
}

/**
 * Changes every shape, or every connector, that matches a rule, in one step: "make every database teal",
 * "turn the agents on the Workers layer into ephemeral agents", "dash every connector into a queue".
 * Give `shapes` or `connectors` (one of the two) and `set`: for shapes what `updateShape` takes for several
 * shapes (kind, concept, size, style, lift, rotation, flow, factory, mark, locked, state, accountId, layer, startPoint, endPoint), for connectors what
 * `updateConnector` takes (label, means, routing, fromSide, toSide, fromOffset, toOffset, style, flow, factory).
 * The result says how many matched (`matched`) and which (`ids`); nothing matching is not an error.
 */
export interface UpdateWhereOp extends Targeted {
  op: 'updateWhere'
  shapes?: ShapeFilter
  connectors?: ConnectorFilter
  set: Record<string, unknown>
  /** true: in every diagram of the document (the root and all sub-diagrams) instead of one. */
  everywhere?: boolean
}

/** Renames the document, or the sub-diagram named by `diagram`. */
export interface RenameOp extends Targeted {
  op: 'rename'
  name: string
}

/** Gives a shape an empty diagram of its own. When it already has one, returns that diagram's id. */
export interface CreateSubDiagramOp extends Targeted {
  op: 'createSubDiagram'
  shape: ShapeRef
  name?: string
  /** The id of the new diagram. Left out, it gets a free one. */
  id?: ID
}

/**
 * Puts a copy of a whole diagram inside a shape, with every diagram inside it: a diagram of the workspace (`from`), or
 * one that is sent whole (`document`). One of the two is given. Its shapes keep their ids, the diagrams get new ones.
 */
export interface InsertDiagramOp extends Targeted {
  op: 'insertDiagram'
  shape: ShapeRef
  /** The id or the file name of a diagram of the workspace. */
  from?: string
  /** A whole drawing, as its file holds it. */
  document?: unknown
  /** What the diagram inside is called. Left out: as the original. */
  name?: string
  /** The id of the diagram that the shape opens. Left out, it gets a free one. */
  id?: ID
  /** Puts it in the place of a diagram with shapes that the shape opens. An empty one gives way without it. */
  replace?: boolean
  /** The phase of the original, by its name or its id, as of which it is copied. */
  phase?: string
  /** What comes along beside the drawing itself: its stories, told inside the shape, and its decisions. Left out, they stay in the original. */
  with?: Along[]
  /** With `from`: the copy follows the original by itself from then on, as long as nothing in it is changed here. */
  live?: boolean
}

/**
 * Brings copies that insertDiagram put inside shapes up to date from their originals, as those are now: the copies that
 * these shapes open, the one that `diagram` names, every copy of the original `from`, or, with none of these, every
 * copy in the document. What was changed here stays, and so do the places and the looks.
 */
export interface UpdateFromOriginalOp extends Targeted {
  op: 'updateFromOriginal'
  shape?: ShapeRef
  shapes?: ShapeRef[]
  /** The id of the original in the workspace. */
  from?: string
  /** Takes the original for what was changed here too. */
  overwrite?: boolean
  /** The places and the looks of the original too. */
  looks?: 'original'
  /** `true`: these copies follow their originals by themselves from then on; `false`: no longer, and nothing else is done. */
  live?: boolean
}

/** Points shapes at an existing sub-diagram (several shapes may share one), or at none with `to: null`. */
export interface LinkSubDiagramOp extends Targeted {
  op: 'linkSubDiagram'
  shape?: ShapeRef
  shapes?: ShapeRef[]
  to: string | null
}

/**
 * Wraps shapes of a diagram in one new shape, which stands where they stood: they and the connectors between
 * them become the diagram inside it under the ids they have, each shape on a copy of its own layer, the
 * connectors to other shapes end at it, and the scenarios follow (model/wrap.ts; what the app's "Wrap the
 * selection in a new shape" does).
 */
export interface WrapShapesOp extends Targeted {
  op: 'wrapShapes'
  /** Two or more shapes of the diagram, by id or label. */
  shapes: ShapeRef[]
  /** What the new shape is: a concept of the catalogue, or a basic kind. Default: a rounded box. */
  concept?: string
  kind?: ShapeKind
  /** Its text. Default: the kind's own. */
  label?: string
  /** The one of the layers the shapes stand on that it stands on. Default: the one that holds most of them. */
  layer?: LayerRef
  id?: ID
}

/**
 * Unwraps a shape: the diagram inside it comes back onto the diagram the shape stands on, every connector that
 * ended at the shape ends at the shape inside it said, the scenarios follow, and the shape goes with its diagram
 * (model/unwrap.ts; what the app's "Unwrap this shape" does). The reverse of wrapShapes.
 */
export interface UnwrapShapeOp extends Targeted {
  op: 'unwrapShape'
  /** A shape with a diagram inside that no other shape opens. */
  shape: ShapeRef
}

/**
 * Moves shapes of a diagram into the diagram inside another shape of it, which gets one where it has none: the
 * connectors between them go with them, each to a shape that stays ends at that shape, and the scenarios follow
 * (model/moveInto.ts; what the app's "Move into the diagram inside…" does).
 */
export interface MoveIntoOp extends Targeted {
  op: 'moveInto'
  /** One or more shapes of the diagram, by id or label. */
  shapes: ShapeRef[]
  /** The shape of the same diagram that they go into. */
  into: ShapeRef
}

/**
 * Copies shapes of a diagram with the connectors between them, as the app's Duplicate does (model/copy.ts): each
 * copy holds what its original holds, opens the same diagram inside, and is never locked. The copies stand
 * beside their originals, or at `position`, or on `layer` or in the diagram `into` at the places of their
 * originals.
 */
export interface CopyShapesOp extends Targeted {
  op: 'copyShapes'
  /** One or more shapes of the diagram, by id or label. A shape named twice is copied once. */
  shapes: ShapeRef[]
  /** The diagram the copies go to: a sub-diagram (its id or name), or "root". Default: the diagram the shapes are in. */
  into?: string
  /**
   * The one layer of that diagram every copy stands on. Default: each copy on the layer of its original; in
   * another diagram the copies keep their storeys, the lowest on its ground layer.
   */
  layer?: LayerRef
  /** Where the middle of the copies together lands. Default: beside the originals. */
  position?: Vec2
  /**
   * True: each zone among the shapes is copied with the shapes that stand in it, to any depth, locked ones too,
   * and with the connectors among all that is copied. Default: the named shapes alone.
   */
  contents?: boolean
}

/** Makes a group of shapes of one layer, as Group does in the app: a person then picks and moves them as one. */
export interface GroupShapesOp extends Targeted {
  op: 'groupShapes'
  shape?: ShapeRef
  /** Two or more shapes of one layer, by id or label. A shape that is in another group brings its whole group. */
  shapes?: ShapeRef[]
  /** An id of your own for the group. Default: a fresh one (u1, u2…). */
  id?: ID
}

/** Ends every group that a named shape is in: its shapes are separate shapes again. One shape of a group is enough. */
export interface UngroupShapesOp extends Targeted {
  op: 'ungroupShapes'
  shape?: ShapeRef
  shapes?: ShapeRef[]
}

/**
 * Saves a camera position: a ready-made `look` at the whole diagram, or an explicit pose. With `view` it changes
 * the saved view of that id or name and makes none: a view that is named so keeps its camera unless one is sent.
 */
export interface SaveViewOp extends Targeted {
  op: 'saveView'
  /** The saved view to change, by its id or its name; `name` is then its new name. */
  view?: string
  name?: string
  look?: ViewLook
  position?: [number, number, number]
  target?: [number, number, number]
  projection?: Projection
  zoom?: number
  /**
   * true: the drawing opens with this view from now on (its start view: the mark comes off every other view of
   * the diagram). false: it no longer does. With `start` and nothing of the camera, a view that is there keeps
   * its camera. With `diagram` it is that diagram's own start view: a person who goes inside is shown it from there.
   */
  start?: boolean
  /**
   * true: the drawing opens turning slowly once round, through its start view. false: it opens still. Only with
   * `start: true` or on the view that is the start view: the word goes where the mark goes.
   */
  slowTurn?: boolean
}

export interface RemoveViewOp extends Targeted {
  op: 'removeView'
  view: string
}

/**
 * Tidies a layer, or every layer (default), on the grid: into a layered flow, or the way `strategy` names
 * (api/layout.ts); or, with `shapes`, only the shapes named (api/layoutShapes.ts).
 */
export interface LayoutOp extends Targeted {
  op: 'layout'
  layer?: LayerRef | 'all'
  /**
   * Two or more shapes of the diagram, by id or label: only they are arranged, among themselves, by the
   * connectors between them. They keep their middle and are set down clear of every shape that stays, each in
   * the zone it stood in; nothing else moves, and a zone in the list is left out. Not with `layer`. `force` is
   * not asked: naming shapes is the asking.
   */
  shapes?: ShapeRef[]
  direction?: LayoutDirection
  /** How the shapes are set out, by a name of api/layoutStrategies.ts: a flow where left out. */
  strategy?: LayoutStrategy
  spacing?: { rank?: number; node?: number }
  /**
   * Arrange even a diagram the check finds nothing wrong with. Without it such a diagram is left as it is, so
   * that an arrangement someone made by hand is not thrown away by a layout that has nothing to fix.
   */
  force?: boolean
  /**
   * True: the connectors of the diagram are tidied alone, as "Tidy the connectors" does in the app with nothing
   * selected, and no shape moves (api/connectorsAlone.ts). Not with `layer`, `shapes`, `direction`, `strategy`,
   * `spacing` or `force`: each of them says how shapes are arranged. False is as left out.
   */
  connectorsOnly?: boolean
  /**
   * With `connectorsOnly` true: the ids of the connectors to tidy (api/connectorsNamed.ts). They are given up whole
   * and take the best way anew, as in the app when they are selected, and every other connector stands.
   */
  connectors?: ID[]
}

/**
 * Cures what the check finds and can be cured with no shape moved (api/fixOperation.ts, api/cures.ts): connectors
 * take other sides or bend points, labels move along their lines, and an empty layer that a diagram started
 * with goes. It works on the drawing as the operations before it left it.
 */
export interface FixOp extends Targeted {
  op: 'fix'
  /** Every diagram of the document in the place of one. Not with `diagram`. */
  everywhere?: boolean
  /** Only these kinds of finding. Absent: every kind that can be cured. */
  kinds?: CuredKind[]
}

/** The ways of `alignShapes`: a side or the middles on one line, or equal gaps. The sides are those of the drawing, as the flat view has them. */
export const ALIGN_WAYS = ['left', 'centre', 'right', 'top', 'middle', 'bottom', 'spreadAcross', 'spreadDown'] as const
export type AlignWay = (typeof ALIGN_WAYS)[number]

/**
 * Lines shapes up on one side or through their middles, or spaces them evenly, as Align and Space evenly do in
 * the app (model/lineUp.ts): only places change. A group whose shapes are all named moves as one, a zone carries
 * the shapes inside it, and a shape that is locked or on a locked or hidden layer stays where it is.
 */
export interface AlignShapesOp extends Targeted {
  op: 'alignShapes'
  /** Two or more shapes of one diagram, by id or label; three or more to space them evenly. */
  shapes?: ShapeRef[]
  /**
   * `left`, `right`, `top`, `bottom`: that side of every shape on one line (left is the lowest x, top the lowest
   * z). `centre`: the middles on one line up and down; `middle`: on one line across. `spreadAcross`, `spreadDown`:
   * equal gaps along x or along z, the outer two staying where they are.
   */
  how?: AlignWay
}

/** A shape of the document in a scenario: its id or label (in the diagram the operation works in), or the stored form. */
export type ScenarioShapeRef = ShapeRef | NodeRef

/**
 * One connector travelled in a step: `"Ticket -> Coding agent"`, a connector id or label, `{ from, to }`,
 * `{ connector }`, or the stored form `{ edge }`. `diagram` names the sub-diagram the connector is in when it
 * is not the one the operation works in; `back` travels it against its arrow; `label` names the work on this hop.
 *
 * Where a hop is looked for: in the diagram it names itself, else in the one its step names, else in the
 * operation's; and when it is in none of these, in the one diagram of the document where it is (the answer then
 * says which: `Step 9 is inside "Inside CI pipeline" (g1).`). So a story goes inside a shape step by step.
 */
export type HopInput =
  | string
  | { from: ShapeRef; to: ShapeRef; back?: boolean; label?: string; diagram?: string }
  | { connector: ConnectorRef; back?: boolean; label?: string; diagram?: string }
  | { edge: ID; back?: boolean; label?: string; diagram?: string }

/** One step of a told scenario. A text alone is a hop with no caption: `"Ticket -> Coding agent"`. */
export type StepInput =
  | string
  | {
      /** One connector travelled; or `hops`: several at once, for a split or a join. Neither: a caption with nothing moving. */
      hop?: HopInput
      hops?: HopInput[]
      /** The caption. */
      say?: string
      /** A short name for lists. */
      title?: string
      /** What the caption points at when nothing moves. */
      at?: ScenarioShapeRef
      /** For the presenter. Never on the stage. */
      notes?: string
      /** True, on a step of one hop: the work starts again at the shape this step leaves, and nothing travels to it. False takes it off. */
      startsAgain?: boolean
      /** Shapes that come onto the stage with this step (ids, or what is written on them). */
      shows?: ScenarioShapeRef[]
      /** How shapes look from this step on while the story is told: each names its shape and says a name, a fill colour or both, or `asDrawn` alone, which puts the shape back as the drawing has it. With `forThisStep` true beside a name or a colour the look holds at this step alone. */
      looks?: Array<{ node: string; diagram?: string; label?: string; style?: { fill?: string }; asDrawn?: true; forThisStep?: boolean | null }>
      /** The shapes and connectors that take part in this step beside the work, which stays where it is: each entry names ONE, a shape under "node" (its id or what is written on it), or a connector under "connector" (its id, its label, "A -> B" or its two ends) or under "edge" (its id). */
      lights?: Array<{ node: string; diagram?: string } | { connector: string | { from: string; to: string }; diagram?: string } | { edge: string; diagram?: string }>
      /** The camera of the step, as a file keeps it: "whole", or a pose. Taken back as it was written. */
      shot?: ScenarioStep['shot']
      /** The sub-diagram this step is in (its id or name; "root" for the main one): where its hops, `at` and `shows` are looked for first. */
      diagram?: string
      /** Keep this id for the step (unique within the scenario). Default: st1, st2… */
      id?: ID
    }

/**
 * Work a scenario sends on purpose: a shape alone (one piece of work at the start), or with when, how many, as
 * what kind, and what the piece of work is called ("Acme, March close").
 */
export type StartInput = ShapeRef | { at: ScenarioShapeRef; when?: Seconds; count?: number; kind?: WorkKindId; label?: string; diagram?: string }

/** A what-if or a fault: one of `shape`, `connector` and `concept` (or the stored `target`), and the run properties that are different. */
export interface ChangeInput {
  shape?: ShapeRef
  connector?: ConnectorRef
  /** Every shape of this concept. */
  concept?: string
  target?: NodeRef | EdgeRef | { concept: string }
  set: Partial<NodeFactory> | Partial<EdgeFactory>
  from?: Seconds
  until?: Seconds
  say?: string
  diagram?: string
}

/**
 * A ready-made change, by its name (docs/design/ai-factory-spec.md, 10.6): one for the whole factory ("Twice the
 * work", "A second reviewer", "No human review", "A slower model", "Free their place while waiting for people"), or
 * "Skip it" with `at`: the shape to skip. It is written out into the changes it makes where it is put, from the
 * numbers in force there (rule 7): the changes before it in its what-if, else the scenario's own, else what is
 * drawn. So it is the what-if the card's "+" makes for that scenario.
 */
export interface PresetInput {
  preset: string
  at?: ShapeRef
  diagram?: string
}

/** A named set of changes to try on a scenario. `id` keeps the what-if it had; a name that stays keeps its id too. */
export interface WhatIfInput {
  /** 1 to 60 characters, unique within the scenario. Default: the name of its first ready-made change. */
  name?: string
  /** One sentence, when the name is not enough. */
  about?: string
  changes: Array<ChangeInput | PresetInput>
  id?: ID
}

/** Something that should be true at the end of a run. */
export interface CheckInput {
  measure: MeasureId
  at?: ScenarioShapeRef
  is: 'under' | 'over'
  value: number
  say?: string
  diagram?: string
}

/**
 * Makes a scenario when none has that id or name, else replaces the fields given (a list given replaces the
 * whole list). Naming a built-in scenario copies it into the document first. With "diagram", shapes and
 * connectors are looked up in that sub-diagram first; a step, a hop, a start or a change may name its own, and
 * one that is in none of these is found in the one diagram of the document where it is.
 */
export interface SetScenarioOp extends Targeted {
  op: 'setScenario'
  /** The id or the name of the scenario. */
  scenario: string
  name?: string
  about?: string
  load?: 'one' | 'stream'
  starts?: StartInput[]
  steps?: StepInput[]
  changes?: ChangeInput[]
  expects?: CheckInput[]
  /** The changes to try on it, each under a name. Given, it replaces the list; a what-if whose name stays keeps its id. */
  whatIfs?: WhatIfInput[]
  /**
   * One what-if added, or the one of that name (or `id`) changed, the scenario's others left alone
   * (ai-factory-toc.md, T8.2). `play`: the id of the thing to try it was made by; without a name it then goes by
   * that thing's name. One that is added is marked as made by an agent (`WhatIf.by`); one that is changed keeps
   * who made it. A scenario that is full (24 what-ifs) takes no more, and nothing of it is dropped. Not with
   * "whatIfs" in one operation.
   *
   * It is also taken as the text of a run gives it for a thing to try: ONE change with "play" (and a name, when it
   * needs one) beside it, `{ "preset": "Works all hours", "at": "Reviewers", "play": "allHours" }`.
   */
  addWhatIf?: (WhatIfInput | ChangeInput | PresetInput) & { play?: string; name?: string; about?: string; id?: ID }
  /**
   * ONE step added, the others left alone (src/api/steps.ts). `after`: the step it follows, by its number (1 the
   * first of the stored steps, as the scenario's text numbers them) or its id; 0: first; absent: after the last.
   * It gets the next free id, or the `id` given (refused when taken). Not with "steps" in one operation.
   */
  addStep?: StepInput | (Exclude<StepInput, string> & { after?: StepRef })
  /**
   * ONE step changed: ONLY the fields given are replaced (a field given as null is taken off); its id, notes,
   * camera, shown shapes, looks, lights and whatever else is not named stay, and so does every other step. `after` moves it
   * (as in "addStep"). Not with "steps" in one operation.
   */
  setStep?: Exclude<StepInput, string> & { step: StepRef; after?: StepRef }
  /**
   * Steps taken away, each by its number or its id (50 at most): all found, or none removed. In one operation
   * every number means the story as it was before the operation, and the order is: remove, change, add. Not
   * with "steps".
   */
  removeSteps?: StepRef[]
  /** One what-if taken away by its name or id, or a list of them: all found, or none removed. The others and every kept run stay. Not with "whatIfs". */
  removeWhatIf?: string | string[]
  clock?: Partial<ScenarioClock>
  /** Its place among the document's scenarios, 0 first. */
  index?: number
}

export interface RemoveScenarioOp {
  op: 'removeScenario'
  scenario: string
}

/**
 * Makes or changes a movie: a film of a story or of a run with its camera (src/api/movies.ts). With "make":
 * "auto" and "story" or "run" the movie is made as the app's one press makes it, anew where it is there. With
 * neither, the movie that `movie` names is renamed, or its opening, ending, picture, captions or view mode set,
 * or ONE of its camera marks added ("addMark"), changed ("setMark") or some removed ("removeMarks").
 * `say`: what was made or changed, with the film's length and its camera marks.
 */
export interface SetMovieOp {
  op: 'setMovie'
  /** The name of the movie to make, or the name or the id of the movie to change. */
  movie: string
  /** The story the movie follows step by step: a scenario with steps, by its name or id. With "make". */
  story?: string
  /** The scenario the movie films as a run, by its name or id. With "make". */
  run?: string
  make?: 'auto'
  /** A new name for the movie. */
  name?: string
  mode?: MovieMode
  shape?: MovieShape
  /** Seconds the film stands before the first step, and after the last rest: 0 to 30 each. */
  opening?: number
  ending?: number
  /** false: the film shows no captions; true: it shows them again. */
  captions?: boolean
  /** One camera mark more: where the camera is at a moment of the film, and how it comes there. */
  addMark?: MarkInput
  /** A camera mark changed: `mark` is its number in the film's order (1 the first) or its id; what is left out stays. */
  setMark?: Partial<MarkInput> & { mark: number | ID }
  /** Camera marks removed, each by its number in the film's order or its id. */
  removeMarks?: Array<number | ID>
}

/** A camera mark as an operation says it (src/api/movies.ts). */
export interface MarkInput {
  /** Its moment: the film's first or last frame, a step of the story (its number from 1, or its id; `part` 0 as the step begins, 1 as its rest ends), or a second of the film. */
  at: 'start' | 'end' | { step: number | ID; part?: number } | { time: number }
  /** What the camera shows: the whole diagram, the step as the story frames it, a camera, shapes by their names (framed for the film's picture), or a saved view by its name. */
  view: 'whole' | 'step' | CameraPose | { frame: ShapeRef[]; viewpoint?: ViewLook } | { saved: string }
  /** "cut": the view before stays until this moment, then this one at once. "glide" (the usual way) takes a cut back. */
  way?: 'cut' | 'glide'
  /** How long the way in takes, 0.2 to 60 seconds; left out: as long as the picture's change asks for. */
  seconds?: number
  /** What the camera does until the next way in begins: turn slowly, follow the work, or stand (the usual). */
  then?: 'orbit' | 'follow' | 'stand'
  orbit?: { about?: ShapeRef; degreesPerSecond?: number }
}

/** Removes a movie, named by its name or id. */
export interface RemoveMovieOp {
  op: 'removeMovie'
  movie: string
}

/**
 * "Write the what-if into the drawing": writes every change of a what-if into the shapes and connectors it
 * names and removes the what-if, as the app's own action does (`adoptChanges` in src/model/factory.ts is the
 * one implementation), and says what was written in the app's own sentence. A what-if that is empty, or names
 * nothing that is in the diagram, writes nothing and stays.
 */
export interface AdoptWhatIfOp {
  op: 'adoptWhatIf'
  /** The id or the name of the scenario. */
  scenario: string
  /** The id or the name of one of its what-ifs. */
  whatIf: string
}

/** Adds one of the document's own kinds of work, or changes the one with that id. */
export interface SetWorkKindOp {
  op: 'setWorkKind'
  id: WorkKindId
  /** Singular and lower case: "tax form". */
  name?: string
  color?: ColorInput
  /** A glyph id, such as "file-text". */
  glyph?: string
}

export interface RemoveWorkKindOp {
  op: 'removeWorkKind'
  id: WorkKindId
}

/** What holds for the whole document: its office hours and the first page of its design document. One of the fields at least: `picture` is the key of an older script. */
export interface SetFactoryOp {
  op: 'setFactory'
  /** When shapes whose hours are "office" work. */
  office?: { from?: number; to?: number; weekends?: boolean }
  /** The first page of the design document (src/api/coverDoor.ts): a part that is left out stays, and an empty text takes it off. */
  cover?: Cover
  /** The key of an older script, true or false: it is taken, written nowhere and changes nothing, and the answer says so. */
  picture?: boolean
}

/**
 * Marks every finding under To fix that can be left as it is as intended, in the main diagram and in every
 * diagram inside a shape. It has no field of its own: it is about the whole document.
 */
export interface MarkIntendedOp {
  op: 'markIntended'
}

/**
 * Records a decision on the drawing (model/decisions.ts), or with `decision` changes the one of that tag ("D2") or
 * id: a part that is left out of a change stays, and "" takes a part off. `shapes` and `connectors`, of `diagram`
 * or of the main one, say what it is about; with neither a new decision is about the whole drawing. Every part
 * is words: one that is longer than a record keeps, or holds a mark that nobody sees, is refused.
 */
export interface SetDecisionOp extends Targeted {
  op: 'setDecision'
  decision?: string
  /** What was decided, in a sentence. */
  title?: string
  state?: DecisionState
  /** With the state "replaced": the tag or the id of the decision that took this one's place. */
  replacedBy?: string
  why?: string
  /** What else was considered, eight at the most: an option in words, or with why not. */
  considered?: Array<string | Considered>
  follows?: string
  /** Who decided. */
  by?: string
  /** The day it was decided, as 2026-11-27. It is never read from a clock. */
  on?: string
  shapes?: ShapeRef[]
  connectors?: ConnectorRef[]
}

/** Takes a decision off the drawing, by its tag ("D2") or its id. Its number is not given again. */
export interface RemoveDecisionOp {
  op: 'removeDecision'
  decision: string
}

/**
 * Makes a phase of the drawing (src/model/phases.ts) after the last one, or at the place that `index` says; or
 * with `phase` changes the one of that id or name: `name` renames it, `index` moves it, `about` says what it is.
 * A name that a phase has already finds that phase.
 */
export interface SetPhaseOp {
  op: 'setPhase'
  /** The id or the name of the phase to change. Left out: `name` makes a phase, or finds the one of that name. */
  phase?: string
  name?: string
  /** Its place in the order: 0 is the first. */
  index?: number
  /** One sentence on what the phase is; "" takes it off. */
  about?: string
}

/**
 * Takes a phase away, by its id or its name. With no `into` nothing of the drawing is deleted: what came in with
 * the phase comes in with the one after it. With `into` it is merged into that neighbour, as the page's question
 * does it, and what is then in no phase at all is deleted.
 */
export interface RemovePhaseOp {
  op: 'removePhase'
  phase: string
  into?: 'before' | 'after'
}

export type Op =
  | AddLayerOp
  | UpdateLayerOp
  | RemoveLayerOp
  | MergeLayersOp
  | SplitLayerOp
  | AddShapeOp
  | UpdateShapeOp
  | UpdateWhereOp
  | RemoveShapeOp
  | MoveToLayerOp
  | ConnectOp
  | UpdateConnectorOp
  | RemoveConnectorOp
  | AddLegendOp
  | AddHomeLoopOp
  | UpdateHomeLoopOp
  | RemoveHomeLoopOp
  | SetSankeyOp
  | RemoveSankeyOp
  | SetSettingsOp
  | SetNotationOp
  | RenameOp
  | CreateSubDiagramOp
  | InsertDiagramOp
  | UpdateFromOriginalOp
  | LinkSubDiagramOp
  | WrapShapesOp
  | UnwrapShapeOp
  | MoveIntoOp
  | CopyShapesOp
  | GroupShapesOp
  | UngroupShapesOp
  | SaveViewOp
  | RemoveViewOp
  | LayoutOp
  | FixOp
  | AlignShapesOp
  | SetScenarioOp
  | RemoveScenarioOp
  | SetMovieOp
  | RemoveMovieOp
  | AdoptWhatIfOp
  | SetWorkKindOp
  | RemoveWorkKindOp
  | SetFactoryOp
  | MarkIntendedOp
  | SetDecisionOp
  | RemoveDecisionOp
  | SetPhaseOp
  | RemovePhaseOp

export type OpName = Op['op']

export type ViewLook = 'iso' | 'top' | 'front' | 'side'

/** What one op did. `id` is the thing it made or changed; `ids` when there can be several. */
export interface OpResult {
  op: OpName
  id?: ID
  ids?: ID[]
  /** markIntended: how many findings were marked as intended. */
  marked?: number
  /** markIntended: the findings that stay listed under To fix, each by its code and its place; the first twelve. */
  left?: FindingLeft[]
  /** addShape: where the shape was put. */
  position?: Vec2
  /** addShape and updateShape of a shape of parts: the size the shape keeps, which is the base its figure stands on. */
  size?: Size3
  /** createSubDiagram: false when the shape already had a diagram. setScenario, setWorkKind, setDecision, setPhase, setSankey: false when it was there and was changed. */
  created?: boolean
  /** removeShape / removeLayer: connectors that went with the shapes. removePhase with "into": the connectors that were in no other phase and were deleted. */
  removedConnectors?: ID[]
  /** removeShape / removeLayer: loops that went with the shapes; absent where none went. */
  removedLoops?: ID[]
  /** updateFromOriginal: the copies that something came to or went from, each by its diagram with the original that it was brought up to date from. */
  updated?: Array<{ diagram: ID; from: string }>
  /** insertDiagram / updateFromOriginal with "live": the copies that follow their originals from now on, or no longer. */
  follows?: Follows[]
  /** updateFromOriginal: what of this drawing's own work went, a sentence each; each is a warning too. Absent where nothing did. */
  lost?: string[]
  /** removeLayer: shapes that were on it. removePhase with "into": the shapes that were in no other phase and were deleted. */
  removedShapes?: ID[]
  /** layout: the layers that were arranged. */
  layers?: ID[]
  /** layout: the strategy, where the operation named one. */
  strategy?: LayoutStrategy
  /** layout: true when the arrangement was left as it was because the check found nothing to fix. */
  kept?: boolean
  /** fix: how many of the things that the check found are gone. */
  fixed?: number
  /** fix: true where it stopped at its bound: sent again in a batch of its own it goes on. */
  ended?: boolean
  /** fix: how many of them stay; absent where it ended before it had looked at everything. layout: how many things the check still finds in the diagram afterwards; absent where a search for room ended at its bound, which no check follows. */
  findings?: number
  /** layout: connectors that were given sides to keep them clear of shapes and of each other; with "connectorsOnly" the connectors that the tidy changed. */
  rerouted?: ID[]
  /** layout: connectors that were given bend points round what stood in their way; absent where none was. */
  bent?: ID[]
  /** layout: the gaps it took so that nothing is hidden in 3D, where the usual ones left that; absent where they did not. */
  spacing?: Gaps
  /** layout: connectors whose words it moved along the line, clear of a shape; absent where none was. */
  labelsMoved?: ID[]
  /** layout: the first connectors of moved shapes of which a side went back to automatic; absent where none did. */
  sidesReset?: ID[]
  /** layout: how many such connectors there are in all. */
  sidesResetCount?: number
  /** copyShapes: the new connectors, between the new shapes (`ids`: those, in the order their originals were named, then with "contents" the copies of what came with a zone). */
  connectors?: ID[]
  /** updateWhere: how many shapes or connectors the rule matched (they are listed in `ids`). */
  matched?: number
  /** fix: the empty layers that went. mergeLayers: the layers that went (`id` is the one that stays, `ids` the shapes that moved to it). */
  removedLayers?: ID[]
  /** updateLayer with "moveBy": how far the layer went. */
  movedBy?: Vec2
  /** updateLayer with "moveBy": how many shapes of the layer moved. */
  moved?: number
  /** updateLayer with "moveBy": how many locked shapes of the layer stayed where they were. splitLayer: how many locked shapes that it names stayed on the layer. Absent where none did. */
  stayed?: number
  /**
   * connect, updateConnector: where the connector's label stands along its line (0 its start … 1 its end), as it
   * is stored, where the operation put it there or turned it round with the connector (`reverse`). Absent
   * otherwise, and where the place is the router's.
   */
  labelAlong?: number
  /**
   * What the operation did, in one sentence, where the ids alone do not say it. mergeLayers: which layer stays
   * and how many shapes moved. splitLayer (`id` is the new layer, `ids` the shapes that went to it): both layers and how many shapes went and stayed. updateLayer: only with "moveBy": how far the layer went with how many shapes, the
   * locked shapes that stayed, and each Sankey whose bars were laid again. adoptWhatIf: what was written, as the app's toast says it (`id` is the scenario,
   * `ids` what was written; none when the what-if names nothing that is there: it then stays). wrapShapes and
   * unwrapShape (`ids`: the shapes that came out): what was wrapped or unwrapped. moveInto: always, what went where
   * and what became of the connectors (`id` is the shape that they went into, `ids` the shapes by their ids inside).
   * insertDiagram: always, what was put where, as of which phase, what it took the place of and what stayed in the original (`id` is
   * the diagram that the shape opens now, `ids` those further in). updateFromOriginal: always, what came to which copy
   * and what stays as it is here (`ids` are the copies that something came to; what was changed in both is a warning each). connect and updateConnector:
   * only where the operation made the connector a loop (both its ends on one shape) or said or took off the
   * logic of one (`logic`), where an end says a shape
   * inside (`fromInside`, `toInside`) or no longer does, and, for a connector turned round in AI factory
   * (`reverse`), where the turn changed something of a run. removeShape, removeLayer
   * and linkSubDiagram: only where connectors no longer say where they go in or come out. setScenario: only with
   * "addStep", "setStep", "removeSteps" or "removeWhatIf": what was done, in the story's numbers after the
   * change, and the ids of all its steps in order (src/api/steps.ts). addShape and updateShape: for a shape of
   * "parts": what was built, how large it stands and how to look at it (src/api/sentParts.ts); updateShape with
   * "fromPhase": always, what counts from which phase on and what earlier phases keep (src/api/shapeFromPhase.ts); addShape also where a
   * concept alone drew a zone: that it did, and the field that draws a plain shape (src/api/zoneConcepts.ts); behind
   * these, and from updateWhere too, where the style said "picture" or "pictureTile": how many shapes wear the
   * picture, its file, the width of a tile, and how many shapes were passed over (src/api/pictureOnShapes.ts). addLoop, updateLoop
   * and removeLoop: always, the loop by its two shapes (src/api/homeLoopSaid.ts). copyShapes: always, how many shapes
   * and connectors were copied, where to, and the first of their new ids; for a named zone also how many shapes
   * came with it ("contents") or stand in it and were not copied; where loops came with the copies, how many, and
   * the first of their new ids, and how many found no room. moveToLayer: only where something stands in a
   * named zone: how many shapes came with it ("contents") and which stayed, or how many stayed on their layer. setPhase and removePhase: always,
   * the phase by its id and its name, and what came of the things that named a removed one (src/api/phases.ts).
   * fix (`ids`: the connectors that changed): always, how many things went of how many, what changed by its ids,
   * and how many more stand in other diagrams (src/api/fixOperation.ts); why something stays is a warning each.
   * layout: with "shapes": how many shapes were arranged, or that they were left where they are; with
   * "connectorsOnly": always, how many connectors were tidied of how many, in counts alone (src/api/connectorsAlone.ts).
   * saveView: a view's old and new name where "view" gave it a new one, and what became of the start view and the slow turn.
   * setSankey and removeSankey: always, the Sankey by its id and how much it holds (src/api/sankeySaid.ts; `id` is
   * the Sankey; `ids` the bars that setSankey made or that removeSankey took away).
   * addLegend: always, each row as a reader who sees no picture reads it (a colour with how many shapes wear it), how many styles are not listed, what
   * it replaced, how many connectors went with that, how many shapes of the old legend were changed
   * since and stay, and how the legend is made again (`id` is the zone; `ids` the zone, then the sample and the
   * text of each row; `removedShapes` the shapes of the legend that stood, `removedConnectors` what ended at them).
   * setNotation: always, how many shapes turned by their roles, which stay and why (`LEFT_NAMED` by name), and what to
   * send next (src/api/turnNotation.ts; `ids` are the shapes that turned).
   * setFactory: with "cover": which parts were written or taken off, by their names and never by their words
   * (src/api/coverDoor.ts); with "picture": that it changes nothing.
   */
  say?: string
}

/** How a batch is applied. */
export interface ApplyOptions {
  /**
   * The interface the person who asked works in: `connect` draws a connector as that interface would, and
   * `reverse` turns one as that interface does (12.1, 2.10). Absent: 'factory', the app's default.
   */
  interface?: 'factory' | 'basic'
  /**
   * The folder of the workspace that the batch is asked for: an operation can then name a shape of a pack that is
   * installed there, by its id. The process that runs the batch says it; it is no field of an operation and is
   * read from no request. Absent: a drawing with no workspace, for which no pack is read.
   */
  packsOf?: string
  /**
   * Whether that workspace has a diagram of this id: asked where an operation links a shape to one, so that the
   * answer says where there is none. It opens no diagram. Absent: nobody knows, and the answer says nothing of it.
   */
  hasDiagram?: (id: string) => boolean
  /**
   * The id of the other diagram of that workspace that this text is the id or the name of, asked where an operation
   * makes an empty diagram of that name, or points a shape at it as if it were inside. Absent: nobody knows.
   */
  diagramCalled?: (text: string) => string | undefined
  /** The diagrams of that workspace that the operations put inside shapes, read before the batch (`readOriginals`). Absent: a drawing in no workspace. */
  originals?: Originals
  /** The brands that this workspace keeps, asked where an operation names one. Absent: a drawing in no workspace. */
  brands?: BrandsDoor
  /** Refuse the batch where it would leave a warning (`strictBatch.ts` says which are counted). */
  strict?: boolean
}

export interface ApplyResult {
  /** The new document, with the root diagram open. The document passed in is untouched. */
  doc: ArchDocument
  /** One entry per op, in order. */
  results: OpResult[]
  /** Things that were applied but deserve a second look. */
  warnings: string[]
  /** The one step that the answer may offer next, without its words (`src/api/next.ts`). */
  next?: NextFacts
}

/* --------------------------------------------------------------- constants */

export const OP_NAMES: readonly OpName[] = [
  'addLayer',
  'updateLayer',
  'removeLayer',
  'mergeLayers',
  'splitLayer',
  'addShape',
  'updateShape',
  'updateWhere',
  'removeShape',
  'moveToLayer',
  'connect',
  'updateConnector',
  'removeConnector',
  'addLegend',
  'addLoop',
  'updateLoop',
  'removeLoop',
  'setSankey',
  'removeSankey',
  'setSettings',
  'setNotation',
  'rename',
  'createSubDiagram',
  'insertDiagram',
  'updateFromOriginal',
  'linkSubDiagram',
  'wrapShapes',
  'unwrapShape',
  'moveInto',
  'copyShapes',
  'groupShapes',
  'ungroupShapes',
  'saveView',
  'removeView',
  'layout',
  'fix',
  'alignShapes',
  'setScenario',
  'removeScenario',
  'setMovie',
  'removeMovie',
  'adoptWhatIf',
  'setWorkKind',
  'removeWorkKind',
  'setFactory',
  'markIntended',
  'setDecision',
  'removeDecision',
  'setPhase',
  'removePhase',
]

export { SHAPE_KINDS }
export const SIDES: readonly AnchorSide[] = ['auto', 'n', 's', 'e', 'w', 'up', 'down']
export const ROUTINGS: readonly EdgeRouting[] = ['orthogonal', 'straight', 'curved']
export const DASHES: readonly DashStyle[] = ['solid', 'dashed', 'dotted']
export const ARROW_HEADS: readonly ArrowHead[] = ['none', 'arrow', 'dot', 'bar']
export const NODE_ROLES: readonly NodeRole[] = ['auto', 'source', 'process', 'sink']
export const NODE_ROUTINGS: readonly NodeRouting[] = ['random', 'all', 'roundRobin']
export const LABEL_MODES: readonly LabelMode[] = ['flat', 'billboard']
export const PROJECTIONS: readonly Projection[] = ['perspective', 'orthographic']
export const VIEW_LOOKS: readonly ViewLook[] = ['iso', 'top', 'front', 'side']
export const STATION_ROLES: readonly StationRole[] = ['source', 'work', 'wait', 'none']
export const DOERS: readonly Doer[] = ['agent', 'code', 'person', 'system']
export const LINK_ROLES: readonly LinkRole[] = ['flow', 'call', 'uses', 'link']
export const MEASURE_IDS = Object.keys(MEASURES) as MeasureId[]

/** The same limits the document validator applies (model/validate.ts), so an op cannot make a file it would repair. */
const WORLD = 1_000_000
const EXTENT = 100_000
const CAMERA = 10_000_000
const NAME_MAX = 200
const LABEL_MAX = 10_000
const MAX_LAYERS = LIMITS.layers
const MAX_WAYPOINTS = 200
/** Most ops one batch may hold. */
export const MAX_OPS = 10_000
/**
 * Most characters the answers of one batch may be together: each answer as JSON, with the warnings. Under a
 * fifth of what one text holds, so that the whole answer of a batch is sent as one text, also where the end of
 * the batch adds to its answers and where a dry run sends the drawing with them.
 */
export const MAX_ANSWERS = 100_000_000

/** Said by the operation whose answer takes the answers of its batch past `MAX_ANSWERS`: what to send instead. */
const ANSWERS_TOO_LONG = `the answers of this batch would be longer than one batch may answer (${MAX_ANSWERS.toLocaleString('en-US')} characters). Send the operations before this one as one batch, and the rest after it.`

/**
 * The most work the layouts of one batch do between them before no further layout begins. Each layout tells what
 * its search for room counted (the unit of `ROOM_WORK_AT_MOST`: one thing held against another), before each
 * check of a drawing that it asks what that check holds against what and the routes that it works out
 * (`checkWork`), and where it chooses the sides of connectors the steps that the router's searches took for the
 * routes worked out there, as they are worked out (`SIDE_STEP_WORK`). The first layout of a batch always runs
 * where no `alignShapes` and no growing of zones around a zone (`growAround`) before it used the budget up (`MOVED_SHAPE_WORK`),
 * and a layout that began is carried out, unless its places are ones a drawing file cannot hold
 * (`pastWhatAFileHolds`): each choosing of sides alone ends at a bound of its own (`SIDES_WORK_AT_MOST`). One layout of a tidy drawing of 4,000 shapes, the dearest found that
 * somebody would send, tells 24 million (three checks of 8 million each): the budget stands four times over it.
 * One layout of every diagram of the dearest example tells 1.2 million, half of it for its choosings, and forty
 * layouts of its main diagram 45 million.
 */
export const BATCH_LAYOUT_WORK_AT_MOST = 2 * ROOM_WORK_AT_MOST

/**
 * The most work that the layouts of one batch do between them to try other orders where connectors cross
 * (./layoutOrders.ts). Past it a layout takes the order that it finds by itself: no batch is refused for its
 * tries, so they are not told to the budget above. The tries of twelve drawings of 17 shapes stay under it.
 */
export const BATCH_ORDERS_WORK_AT_MOST = 30_000_000

/**
 * The most work the searches for a free spot of one batch do: past it the operation that searches is refused. One
 * unit is a thing done: a footprint read, a spot tried, a cell of the net laid or asked, a rectangle held against
 * a spot (./nextFreeSpot.ts). A search tells at most a quarter more than a walk through every footprint tells for
 * the same shape, so a batch is refused only where that walk alone tells more than nine thousand million units.
 * A batch that tells the whole bound holds the thread over a minute on a machine of 2026 before it is
 * refused (twenty zones as large as a file holds and then shapes of a size of their own each: at the 7,828th,
 * after 67 seconds beside other work); one shape on a drawing in memory with a footprint without end, about two and a half minutes.
 * Two thousand shapes of forty sizes in turn on a drawing of two thousand tell 27 million; two thousand shapes,
 * each followed by an operation that moves, sizes, copies or takes a shape, what the walk tells: up to two
 * thousand million.
 */
export const SPOT_WORK_AT_MOST = 12_000_000_000

/** Said by a search for a free spot that passes `SPOT_WORK_AT_MOST` after an earlier operation of its batch searched: both ways out. */
export const TOO_MUCH_SEARCHING = 'this batch asks for more searching for free spots than one batch may do. Give the shapes a "position", or send the operations before this one as one batch and the rest after it.'

/** Said by an addShape that passes it as the first operation of its batch that searches. */
export const TOO_MUCH_SEARCHING_FOR_ONE = 'looking for a free spot for this shape asks for more searching than one batch may do. Give the shape a "position".'

/** Said by an updateShape that passes it as the first operation of its batch that searches. */
export const TOO_MUCH_SEARCHING_TO_LEAVE = 'taking these shapes out of their zone asks for more searching for free spots than one batch may do. Name fewer shapes at a time.'

/** Said by a layout that comes after the layouts of its batch used their budget of work up: what to send instead, which is always carried out as far as the next such layout. */
export const TOO_MUCH_ARRANGING = 'this batch asks for more arranging than one batch may do. Send the operations before this one as one batch, and the rest after it.'

/**
 * The most work the operations of one batch do between them by walking the drawing: the operation that takes the
 * count past it is refused, unless it is the first of its batch. One unit is one shape or connector looked at, and
 * each kind of operation tells what it walks. `BATCH_KINDS_TELL` (./batchKindsTell) says the units of each kind for
 * each shape and each connector of its diagram, and of an unwrap for each of the whole document, and a shape is
 * counted on its layer before and after an operation that may take the last thing off one: both are told and asked
 * before the operation is carried out. A copyShapes
 * tells each shape and connector of its diagram and of the document and, as 16 units (`ROOM_HELD_WORK`), each room
 * that its search for a place past what stands holds against a place, and an updateWhere each thing that its rule
 * is held against: at the door of the walk, asked after the operation. Where the rule tests labels or looks a shape
 * up by its label, it tells a unit for each 20 letters (`RULE_LETTERS_A_UNIT`) of the labels that it reads, asked before the walk. An updateWhere, and an updateShape that
 * names several shapes, tells for each shape that it writes (`writtenWork`): told and asked before the first is written. A markIntended tells each thing that it
 * reads, behind the bound of marking (`INTENDED_WORK_AT_MOST`). A picture or a file that an operation brings as a
 * card tells 7 units (`CARD_ENTRY_WORK`) for each entry that the table of files holds, 2 where the table holds its
 * file already, and 3 for each entry and each shape of every diagram where room is made in a table that cannot
 * take it: told and asked at the judge of the card (./files), before the table and the shapes are walked for it.
 * Pictures for a sticky note tell their characters, 5 units for each shape of every diagram and each block of an
 * explanation, and the letters of the note's label each time that it is read (./picturesForNote). An
 * updateShape that says "fromPhase" tells each shape of every diagram once for each time that the shapes of a phase
 * are read, and 800 units (`NAMED_SHAPE_WORK`, ./shapeFromPhase) for each shape that it names, twice that where it
 * sends a kind or a concept, and the letters of the names and of the pictures that it reads: told and asked before the first reading.
 * 2,000 new pictures that each bring another card tell 14 million between them.
 * By measure a unit takes about 200 nanoseconds where the layers and the copies are told (160 to 460 on a busy
 * machine of 2026). The dearest
 * batch found that somebody would send, 1,700 shapes with no place on a drawing of 2,000, a shape that stood
 * taken away after each, tells 6.8 million: the bound stands four times over it. It refuses the 701st of operations that each move a shape
 * to a layer of a drawing of 20,000 shapes, the 246th of copies on a drawing of 19,000 shapes and 38,000
 * connectors, and the 1,763rd of copies of one shape beside each other on a drawing of three. One operation
 * alone and the end of a batch are bounded by what a file holds, not by this count: by measure one copy of
 * 10,000 shapes and 20,000 connectors takes 0.2 seconds, and the end of a batch on twice as many 0.5.
 */
export const BATCH_WORK_AT_MOST = 28_000_000

/** A room held against a place counts as so many units of `BATCH_WORK_AT_MOST`: the search asks the shapes of the row and the column of that place for their rooms and their order as well. */
export const ROOM_HELD_WORK = 16

/** Said by the operation that takes the work of its batch past `BATCH_WORK_AT_MOST`: what to send instead, of which the first batch is carried out and the second gets on by an operation at the least. */
export const TOO_MUCH_WORK = 'this batch asks for more work than one batch may do. Send the operations before this one as one batch, and the rest after it.'
/** Said behind it where the batch brought a picture or a file as a card. */
export const CARD_BY_ITS_ID = 'A picture that the drawing holds already can be sent by its id.'

/**
 * How much the `markIntended` of one batch may read between them. Each reads the factory and the whole list of
 * findings, so it tells what that reading walks as it stands when it begins (`intendedWork`). The first of a batch
 * always runs, and a later one while the sum with its own count is no more than this: twice the shapes that a
 * document holds, so sixteen on 2,500 shapes that nothing joins and a hundred on 150 shapes with 250 connectors.
 * What a marking reads also counts toward the work of one batch, which can refuse a later one sooner.
 */
export const INTENDED_WORK_AT_MOST = 2 * LIMITS.nodes

/** Said by a `markIntended` that would take what those of its batch read past `INTENDED_WORK_AT_MOST`: what to send instead. */
export const TOO_MUCH_MARKING =
  'this batch asks for more marking than one batch may do: a marking sent again with nothing changed in between marks nothing new. Send the operations before this one as one batch, and the rest after it.'

/**
 * What `alignShapes` tells the same budget for each shape that it moves: a place written and an id answered, in
 * the unit of one shape that a moving zone is asked about. Its recipe tells the shapes of the diagram for each
 * zone that moves (`planMoves`). A shape put in a zone that stands in a zone tells it the same way for what gives
 * way (`growAround`), there weighed by `GIVE_WAY_WEIGHT`, and the shapes of the diagram once; its search for a free spot tells one unit for each spot
 * that it tries. So lining up counts with the layouts of its batch: no `alignShapes` begins at
 * or past the budget, and one whose own work would pass what is left is refused before it moves anything.
 */
const MOVED_SHAPE_WORK = 10

/**
 * How much heavier than its count the budget takes what `growAround` asks of the zones that give way. Each of them
 * is asked about every shape of the diagram, and such a question takes several times as long as a unit of a
 * search for room. By this weight one batch asks 20 million of them at the most: a zone that grows once beside
 * 3,000 zones (9 million) or 300 times beside 50 zones and 500 shapes is carried out, and a batch that keeps
 * growing a zone beside thousands of zones is refused.
 */
const GIVE_WAY_WEIGHT = 5

/**
 * What `growAround` tells that budget for each connector that it looks at, for the bend points that travel. An
 * operation walks the connectors of the diagram once, at the first zone around that gives way, and keeps those
 * with bend points by the shape that each leaves; at every zone that gives way it then looks only at the kept
 * ones that leave a shape that moves. Settled by the clock: a batch that keeps growing the innermost of a
 * hundred zones in a drawing of 40,000 connectors is carried out for 200 operations and refused within seconds
 * at 300, and 500 operations six zones deep beside 2,000 connectors are carried out.
 */
const CONNECTOR_WALK_WORK = 10

/**
 * What `growAround` tells that budget for each bend point that travels with the shapes that give way: a place
 * held against what a file holds and written. A connector may hold 200 of them, so they are told by their
 * number, before they are moved. Settled by the clock: a batch that keeps making 400,000 bend points travel is
 * refused within seconds, before its 200th operation, and 100 operations that each make 40,000 travel are
 * carried out.
 */
const BEND_MOVED_WORK = 2

/**
 * What an operation on a Sankey that stands tells the same budget for each shape and each connector of its
 * diagram, once for each time that it reads them: once for the amount or the mark "back" of a connector, twice
 * more where the amount is taken off a band, twice for `setSankey` beside "sankey" that says more than links,
 * once more for "columns", once more for "theme", twice more for "order" and three times more where the
 * order is found by a search.
 * Settled by the clock: a batch of such operations on a Sankey of 2,000 bands, or beside 19,000 shapes, is
 * refused within seconds, and 10,000 amounts set on a Sankey of 200 bands are carried out. Links laid without
 * more tell nothing, as before.
 */
const SANKEY_READ_WORK = 10

/**
 * What `replace` tells that budget besides: for each link that it lays, for each bar and each band that its
 * links make, and for each band, bar and other connector that it takes away. One replace that lays 1,999 links
 * to new bars tells 29 million and is carried out.
 */
const REPLACE_WORK = { link: 600, made: 7_000, gone: 150 }

/**
 * What another theme tells that budget besides, for each bar of the Sankey: its fill is held against the rule
 * of the theme, and where the drawing wears a look the bar is read back from the look and laid into it again.
 * Settled by the clock: a batch of themes on a Sankey of 4,000 bars, in a look or in none, is refused within
 * seconds, at its 358th operation, and 10,000 themes on a Sankey of twenty bars are carried out.
 */
const THEME_BAR_WORK = 25

/**
 * What `setSankey` tells that budget besides where it says "hand": it reads the shapes and the connectors of
 * its diagram so many times more for the bars, and it lays the Sankey once to say which place is not followed,
 * which is told for each band of the Sankey. Settled by the clock: a batch of 2,000 such operations on a
 * Sankey of 2,000 bands is refused within seconds, and one operation that places 2,000 bars is carried out.
 */
const HAND_WORK = { readings: 2, band: 85 }

/**
 * What `updateShape` tells that budget where it places a bar of a Sankey: it reads the shapes and the
 * connectors of its diagram so many times (three times by the writer of a place by hand, and once as the bar
 * is left), and it lays the Sankey twice, as it lay and as it lies with the bar by hand, which is told for each
 * band of that Sankey. Settled by the clock: a batch of 2,000 placements on a Sankey of 2,000 bands is refused
 * within seconds, at its 140th operation with the laying that follows each (`BARS_LAID_WORK`), and 2,000
 * placements on a Sankey of twenty bars are carried out.
 */
const BAR_PLACED_WORK = { readings: 4, band: 170 }

/**
 * What `updateShape` tells it in a diagram that holds a Sankey, where the operation says a place, a size, a
 * turn or a lift: so much for each connector that is walked to see which shapes are bars, and so much for
 * each bar that it makes another height. The connectors are walked once while one `updateShape` follows
 * another, and told then; an operation that names a bar tells the walk again, one that names none tells
 * nothing more. Settled by the clock: 10,000 such operations on plain shapes beside 40,000 connectors are
 * carried out; a batch that makes the 2,001 bars of a Sankey another height again and again is refused at
 * its 198th operation.
 */
const BAR_SOUGHT_WORK = { connector: 3, tall: 250 }

/**
 * What `updateShape` tells it where it lays the Sankeys of a diagram before the batch ends, so that the next
 * operation reads each bar where one operation a batch has it: one reading of the shapes and the connectors,
 * and one laying, told for each band. A Sankey of which every bar has been placed is laid twice more, as it
 * lay before the moves and as it lies carried, told for each of its bands.
 */
const BARS_LAID_WORK = { readings: 1, band: 85 }

/** Numbers are written to a hundredth: a bar stands at a place that it stands no further from than this, along the flow and across it. */
const WRITTEN_WITHIN = 0.006

/** Said by an `alignShapes` that passes the budget with nothing told before it in its batch: no smaller batch would carry it out. */
export const TOO_MUCH_LINING_UP = 'this one operation asks for more arranging than one batch may do: too many zones would move, each with the shapes inside it. Nothing is moved.'

/**
 * The limits of the AI factory parts are the document validator's own (`FACTORY_LIMITS` in model/validate.ts,
 * docs/design/ai-factory-core.md 2.5): what an operation accepts is what a file keeps.
 */
const YEAR = FACTORY_LIMITS.seconds
const MAX_WORKERS = FACTORY_LIMITS.workers
const MAX_WORK = FACTORY_LIMITS.work
const MAX_TIMES = FACTORY_LIMITS.times
const MAX_MONEY = FACTORY_LIMITS.money
const MAX_TOKENS = FACTORY_LIMITS.tokens
const MAX_OUTCOMES = FACTORY_LIMITS.outcomes
const MAX_FACTS = FACTORY_LIMITS.facts
const FACT_MAX = FACTORY_LIMITS.factValue
export const MAX_SCENARIOS = FACTORY_LIMITS.scenarios
export const MAX_STEPS = FACTORY_LIMITS.steps
export const MAX_CHANGES = FACTORY_LIMITS.changes
const MAX_STARTS = FACTORY_LIMITS.starts
const MAX_EXPECTS = FACTORY_LIMITS.expects
const MAX_HOPS = FACTORY_LIMITS.hops
export const MAX_KINDS = FACTORY_LIMITS.kinds
const SAY_MAX = FACTORY_LIMITS.text
const FACT_NAME_MAX = FACTORY_LIMITS.factName
const MAX_WHAT_IFS = FACTORY_LIMITS.whatIfs
const MAX_WHAT_IF_CHANGES = FACTORY_LIMITS.whatIfChanges
const WHAT_IF_NAME_MAX = FACTORY_LIMITS.whatIfName
/** What a piece of work is called (a start's `label`), the shapes one step brings onto the stage: the specification's 3.3. */
const START_LABEL_MAX = FACTORY_LIMITS.startLabel
const MAX_SHOWS = FACTORY_LIMITS.shows
const MAX_LOOKS = FACTORY_LIMITS.looks
const MAX_LIGHTS = FACTORY_LIMITS.lights
/**
 * Hops, starts, looks of shapes and lights in the whole document, over all its scenarios: a file that holds more of one
 * is refused as too large when it is read (`checkFactoryTotals` in model/validate.ts), so an operation that would
 * take a document past one of them is refused, with the count.
 */
const MAX_HOPS_IN_ALL = FACTORY_LIMITS.hopsInAll
const MAX_STARTS_IN_ALL = FACTORY_LIMITS.startsInAll
const MAX_LOOKS_IN_ALL = FACTORY_LIMITS.looksInAll
const MAX_LIGHTS_IN_ALL = FACTORY_LIMITS.lightsInAll
/**
 * Letters in the names of all looks of the whole document, over all its scenarios: an operation that would take a
 * document past it is refused, with the count. A file writes one letter of a name with six characters at the most,
 * so these names take a tenth of what a file may be (`LIMITS.text`) at the most, whatever they hold. A file that
 * brings more is read as it is, and an operation that brings no letter more is taken on it.
 */
const MAX_LOOK_NAMES_IN_ALL = Math.floor(LIMITS.text / 10 / 6)
/** The most a hand-off's `share` may be: a weight among the hand-offs for one outcome. Only a call's is a share of visits, 0 to 1. */
const MAX_WEIGHT = FACTORY_LIMITS.weight
/** A fact whose name begins so marks a finding as intended: `intended.<code>`, and its value is "yes" (3.1, 3.4). */
const INTENDED = 'intended.'
/** The ready-made changes for the whole factory of the specification's 10.6, by the names they go by: what a refusal offers. */
const PRESET_NAMES: readonly string[] = FACTORY_PRESETS.filter((preset) => !preset.more).map((preset) => preset.name)
const KIND_ID = /^[a-z][a-z0-9-]{0,39}$/

const IMAGE_URL = /^data:image\/[a-z0-9][a-z0-9.+-]{0,40}(?:;[a-z0-9.+=_-]{1,60}){0,4};base64,[A-Za-z0-9+/]+={0,2}$/i

/* ----------------------------------------------------------------- context */

/** The diagram one op works on: the root or a sub-diagram. */
interface Scope {
  content: DiagramContent
  diagramId: ID | null
  /** How messages name it: `the diagram`, `sub-diagram "Inside API" (g1)`. */
  where: string
}

/** What one diagram holds that wears an id of its own: its shapes, connectors, layers and loops. */
function* idsWithin(content: DiagramContent): Generator<ID> {
  for (const layer of content.layers) yield layer.id
  yield* Object.keys(content.nodes)
  yield* Object.keys(content.edges)
  for (const loop of homeLoopsOf(content)) yield loop.id
}

/** Whether a shape, a connector, a layer or a loop of the diagram wears this id. */
const wornIn = (content: DiagramContent, id: ID): boolean =>
  Object.hasOwn(content.nodes, id) || Object.hasOwn(content.edges, id) || content.layers.some((layer) => layer.id === id) || homeLoopsOf(content).some((loop) => loop.id === id)

/**
 * Knows the ids that a batch has met, and hands out ids that nothing in the document uses yet.
 *
 * A shape, a connector, a layer or a loop is one by its id in its own diagram: another diagram of the document may
 * have one of the same id. A diagram, a group, a Sankey, a view, a story, a phase and the like are one in the
 * whole document, and nothing in it wears their id beside them.
 */
class Ids {
  /** Every id of the document, whatever wears it. */
  private readonly taken = new Set<string>()
  /** The ids of which the document has one. */
  private readonly single = new Set<string>()
  /** The ids met in each diagram, null for the main one. */
  private readonly within = new Map<ID | null, Set<string>>()
  /** The ids handed out for a thing of a diagram, whichever diagram it was. */
  private readonly made = new Set<string>()
  private readonly next: Record<string, number> = {}
  /** The ids that decisions name: one that is gone is not made again, or the decision would be about the new thing. */
  private readonly decidedOn: ReadonlySet<string>

  constructor(doc: ArchDocument) {
    this.decidedOn = new Set(decisionsOf(doc).flatMap(({ about }) => about.flatMap((one) => ['node' in one ? one.node : one.edge, ...(one.diagram === undefined ? [] : [one.diagram])])))
    this.meet(doc, null)
    for (const sub of Object.values(doc.diagrams ?? {})) {
      this.claim(sub.id)
      this.meet(sub, sub.id)
    }
    for (const movie of doc.factory?.movies ?? []) this.claim(movie.id)
    for (const id of Object.keys(doc.explanations ?? {})) this.claim(id)
    for (const phase of phasesOf(doc)) this.claim(phase.id)
    const scenarios = doc.factory?.scenarios
    if (Array.isArray(scenarios)) {
      for (const scenario of scenarios) {
        if (typeof scenario?.id === 'string') this.claim(scenario.id)
        if (Array.isArray(scenario?.whatIfs)) for (const whatIf of scenario.whatIfs) if (typeof whatIf?.id === 'string') this.claim(whatIf.id)
      }
    }
    // Start after the highest number in use, so the id of something that was removed is not handed out again
    // while its neighbours are still around.
    for (const id of this.taken) {
      const match = /^([a-z]|sk)(\d{1,9})$/.exec(id)
      if (match) this.next[match[1]] = Math.max(this.next[match[1]] ?? 1, Number(match[2]) + 1)
    }
  }

  /** Keeps every id that this diagram holds: those of its things in it alone, the others for the whole document. */
  meet(content: DiagramContent, diagramId: ID | null): void {
    for (const id of idsWithin(content)) this.claimIn(diagramId, id)
    for (const sankey of sankeysOf(content)) this.claim(sankey.id)
    // The word of a group too: a new group must not wear the word of one that stands.
    for (const word of groupWordsOf(content)) this.claim(word)
    for (const view of content.views) this.claim(view.id)
  }

  /** Whether anything of the document wears this id: asked for a thing of which the document has one. */
  has(id: string): boolean {
    return this.taken.has(id)
  }

  /**
   * Whether a new shape, connector, layer or loop of this diagram may not wear this id: the diagram has or had one
   * in this batch, or it is the id of a thing of which the document has one. What was handed out in this batch and
   * stands nowhere any more was removed, from a diagram that nobody noted: it is kept from all of them.
   */
  hasIn({ content, diagramId }: Scope, doc: ArchDocument, id: string): boolean {
    if (this.single.has(id) || this.within.get(diagramId)?.has(id)) return true
    // A shape that a wrap or a move brought here in this batch was met in the diagram it came from.
    return this.taken.has(id) && (wornIn(content, id) || (this.made.has(id) && !allScopes(doc).some((scope) => wornIn(scope.content, id))))
  }

  /** Keeps an id for a thing of which the document has one. */
  claim(id: string): void {
    this.taken.add(id)
    this.single.add(id)
  }

  /** Keeps an id for a shape, a connector, a layer or a loop of one diagram. */
  claimIn(diagramId: ID | null, id: string): void {
    this.taken.add(id)
    const met = this.within.get(diagramId)
    if (met) met.add(id)
    else this.within.set(diagramId, new Set([id]))
  }

  make(prefix: 'n' | 'e' | 'l' | 'h' | 'g' | 'v' | 's' | 'w' | 'm' | 'x' | 'p' | 'u' | 'sk'): ID {
    let n = this.next[prefix] ?? 1
    while (this.taken.has(`${prefix}${n}`) || this.decidedOn.has(`${prefix}${n}`)) n++
    this.next[prefix] = n + 1
    const id = `${prefix}${n}`
    if (prefix === 'n' || prefix === 'e' || prefix === 'l' || prefix === 'h') {
      this.taken.add(id)
      this.made.add(id)
    } else this.claim(id)
    return id
  }
}

interface Context {
  /** The working copy: root diagram open, free to change. */
  doc: ArchDocument
  /** The drawing as it stood before the batch, root diagram open: never changed. */
  start: ArchDocument
  ids: Ids
  /** Shapes this batch put in the next free spot: a diagram that holds any of them is a first draft, not an arrangement someone made. */
  placedForYou: Set<Spot>
  /** The zones that this batch said reach out of a zone that does not grow, each with that zone: a pair is said once a batch. */
  reachesOutSaid: Set<string>
  /** What the zones of this batch grew over and no operation put in them: said at the end of the batch where it stands there still. */
  grownOver: GrownOver
  /** The diagrams whose slow turn this batch ended and has not laid again: a start view made later is told that the turn is not brought back. */
  turnsEnded: Set<DiagramContent>
  /** Scenarios this batch made or changed: checked against the drawing as the batch leaves it. */
  scenariosSet: Set<ID>
  /** Connectors this batch made, or changed in what decides how a run reads them: what such a one is in a run is said as the batch leaves the drawing (connectorRead.ts). */
  connectorsNoted: ConnectorNoted[]
  /** What each shape or connector showed when this batch first took its explanation off: words for it later in the batch replace that. */
  unexplained: Map<Spot, Explanation>
  /** How many explanations this batch has written so far: no batch writes more than a drawing holds. */
  written: { explanations: number }
  /** What the layouts, the lining up and the growing of zones around a zone of this batch have told of their work so far: a layout or an `alignShapes` begins only while it is under `BATCH_LAYOUT_WORK_AT_MOST`. `tries`: what its layouts have told of trying other orders, which ends at `BATCH_ORDERS_WORK_AT_MOST` and refuses nothing. */
  arranging: { work: number; tries: number }
  /** The steps that every `fix` of this batch took so far. */
  fixing: CheckSteps
  /** The diagrams (null: the main one) whose last layout in this batch left something that a `fix` may cure, and how many things. */
  leftByLayout: Map<ID | null, number>
  /** What the searches for a free spot of this batch have told of their work so far, and the first operation that searched: a search goes on only while the work is no more than `SPOT_WORK_AT_MOST`. */
  searching: { work: number; first?: number }
  /** What the operations of this batch have told of their walks of the drawing so far, in the units of `BATCH_WORK_AT_MOST`: asked after each operation. `cards`: true once one brought a picture or a file as a card. */
  walking: { work: number; cards?: boolean }
  /**
   * Refuses the operation in hand where what its batch has told is past `BATCH_WORK_AT_MOST`, never the first of a
   * batch: for a kind that is asked at a door of its own.
   */
  askTheCount: () => void
  /** How much the `markIntended` of this batch have read so far, each by `intendedWork`: one more begins only where the sum with its own is no more than `INTENDED_WORK_AT_MOST`. */
  intended: { work: number }
  /** What is left of the steps that the pictures of this batch may draw together where they are read as SVG: past it a picture is refused by name. */
  svgWork: SvgWork
  /** What the answers of this batch have spent so far on counting the shapes that stand in a named zone and are not taken: past `ZONE_COUNT_WORK_AT_MOST` an answer says no such count. */
  zonesCounted: { work: number }
  /** The connectors that loop over themselves, as the layouts found them since the last operation that was no layout. */
  loopsFound: LoopsKept['found']
  /** Where a hand began: the drawing at the start of the batch, then as the last look that the batch laid left it. What the batch wrote since is a hand's (src/look/hand.ts). */
  hand: BatchHand
  /** The first shape of each label, a diagram at a time, while one addShape follows another: any other operation may change a label or take a shape. Only addShape reads it. */
  labelled: Map<DiagramContent, Map<string, NodeItem>>
  /** The shapes of a diagram by what they are called (`labelsAfter`). */
  byName: Map<DiagramContent, ShapesByName>
  /** The footprints of each layer of a diagram as a search for a free spot read them, while one addShape follows another, with connectors drawn in between: each new shape joins them as it stands when its operation ends; any other operation may move a footprint or take one, so the next search holds them against the shapes that stand (`spotsSure`). Only addShape reads it. */
  spots: Map<DiagramContent, Map<ID, SpotsOfALayer>>
  /** The kept footprints that no operation could have touched since they were read or last held against their layer. */
  spotsSure: Set<SpotsOfALayer>
  /** What `connect` has read of the connectors of each diagram, for the next one. */
  connectorsKept: ConnectorsKept
  /** Which shapes of a diagram are bars of a Sankey, with the count of the connectors walked for it, while one updateShape follows another: none makes a band or takes one. Only updateShape reads it. */
  barsSought: Map<DiagramContent, BarsOfSankeys>
  /** What updateShape said of one bar of a Sankey: said anew as the batch ends, where the batch carried that Sankey whole after it was said (`sayBarsCarried`). */
  barsNoted: BarNoted[]
  /** The bars of each Sankey that updateShape placed in this batch, a diagram at a time: a Sankey of which every bar was put one same step away is carried (`carriedByMoves`). */
  barsMoved: Map<DiagramContent, Map<ID, Map<ID, BarMoved>>>
  /** The diagrams whose Sankeys lie in the working copy as their records say, while one updateShape follows another: any other operation may change a record, and moves no bar. Only updateShape reads it. */
  barsTrue: Set<DiagramContent>
  /** The diagrams in which an operation said a bar by hand, gave one a column or set an order: their Sankeys are laid before the next operation (`laySankeysNow`), and by the end of the batch after the last. */
  barsBehind: Set<DiagramContent>
  /** The diagrams whose Sankeys this batch laid before it ended, each as it was last laid (`laySankeysNow`): the step that ends the batch takes a Sankey as carried by where its bars stand since then. */
  sankeysLaid: Map<DiagramContent, SankeyTables>
  /** The copy of each diagram that the arrowheads given back are read in, while one restyle of a connector follows another (`restylesAConnector`); absent in any other operation, which reads a copy of its own. Only `giveHeadsBack` reads it. */
  headsRead?: Map<DiagramContent, DiagramContent>
  /** The loops of the working copy counted once, while one addLoop follows another; absent, a loop is counted as it comes. Only addLoop reads it. */
  loopCounts?: HomeLoopCounts
  /** Whether the workspace of the batch has a diagram of this id (`ApplyOptions`); absent where nobody knows. */
  hasDiagram?: (id: string) => boolean
  /** The id of the other diagram of that workspace that a text means (`ApplyOptions`). */
  diagramCalled?: (text: string) => string | undefined
  /** The diagrams of the workspace that the batch puts inside shapes (`ApplyOptions`). */
  originals?: Originals
  /** The brands of the workspace (`ApplyOptions`). */
  brands?: BrandsDoor
  /** The brand that this batch laid last, with its pictures, which a drawing does not keep; and what its brands were read to. */
  brandHere: { laid?: BrandHere; read: BrandsOfBatch }
  /** The diagrams of the workspace under whose names createSubDiagram made an empty one in this batch. */
  madeEmpty: Set<ID>
  /** Whether an insertDiagram of this batch has said how stories and decisions come along. */
  copyWithSaid: { done: boolean }
  /** The stories that came along with a copy in this batch, each with the story that it is a copy of. */
  storiesCopied: Map<ID, StoryCopied>
  /** The interface the batch draws for: what `connect` gives a new connector, and what `reverse` lays and says of a run (12.1). */
  interface: 'factory' | 'basic'
  warnings: string[]
  index: number
  fail: Fail
  /** The fields of the operation in hand: an entry of one of its lists names the place of a field by them. */
  whole?: Fields
  /**
   * Refuses because a reference fits several things in the diagram it was looked for in. The same as `fail`,
   * but for a reference of a scenario, which is looked for in more than one diagram: several in one of them is
   * the end of the search, since looking in another would not say which was meant.
   */
  several: Fail
  /**
   * How a refusal says that a shape like the one named is in another diagram. Absent: `add "diagram" to the op`,
   * which is right for an operation that works in one diagram. A reference of a scenario names its own diagram.
   */
  elsewhere?: (scope: Scope) => string
  /** What each copyShapes of this batch laid exactly on its originals, by the index of the operation: counted as the batch ends. */
  laidOnOriginals: Map<number, LaidOnOriginals>
  /** The diagrams that createSubDiagram made in this batch, by id, each with the place of that operation in the batch and the id of its first layer. */
  diagramsMade: Map<ID, { index: number; first: ID }>
  /** The layers that an updateLayer of this batch named: somebody has a use for each, whatever it looks like now. */
  layersUpdated: Set<Spot>
  /** The layers that addLayer made in this batch, each with the place of that operation in the batch. */
  layersAdded: Map<Spot, number>
  warn: (message: string) => void
}

/** The copies that one copyShapes laid exactly on their originals, each original beside its copy. */
interface LaidOnOriginals {
  pairs: [original: ID, copy: ID][]
  /** How many letters the first sentence of its answer has: how many of them lie so is said after it. */
  first: number
}

/** The values of a sticky note's word, `labelAs` (../model/noteDoc.ts). */
const LABEL_AS: ReadonlyArray<NonNullable<NodeItem['labelAs']>> = ['markdown']

/** What an operation says of a sticky note's word: a value of it, null for a plain note, undefined where it says nothing. */
type LabelAsSaid = NonNullable<NodeItem['labelAs']> | null | undefined

const readLabelAs = (f: Fields): LabelAsSaid => (f.isNull('labelAs') ? null : f.oneOf('labelAs', LABEL_AS))

/**
 * Lays what an operation says of the word on a shape as the operation leaves it. The word is a sticky note's
 * alone, as the reader of a file holds it: on any other shape it is refused, with `isNot` for which shape and
 * what to send instead. Null takes the word off whatever shape holds one, and is nothing to a shape with none.
 * The label is not read: what a note's words are is the note's to say, never its text's.
 */
function layLabelAs(c: Context, node: NodeItem, said: LabelAsSaid, isNot: string): void {
  if (said === undefined) return
  if (said === null) {
    delete node.labelAs
    return
  }
  if (!isStickyNote(node)) c.fail(`"labelAs" is the word of a sticky note ("kind": "note" and no concept), which ${isNot}.`)
  node.labelAs = said
}

/** Why no operation takes a picture off a sticky note: the end of each sentence that refuses one. */
const PICTURES_STAY = 'no operation takes a picture off a note'
/**
 * And "pictures", the list of a sticky note's pictures, is no field of any operation, whatever is written under
 * it: an operation adds pictures behind those that are there, and writes the list no other way.
 */
const PICTURES_BY_ADDING = `"addPictures" of addShape and updateShape adds pictures to a sticky note, and ${PICTURES_STAY}: leave "pictures" out.`

/**
 * A label that an operation wrote on a sticky note still names every picture that the note has: an operation
 * that meant a rename must not cost a person their pictures. And it names no picture that is gone where the
 * label `before` named none: a place that is gone and named is a picture that is missed, which the browser's
 * own store of pictures looks for and may fill.
 */
function keepPicturesNamed(c: Context, node: NodeItem, before: string): void {
  const [gone] = goneNewlyNamed(node.label, before, node.pictures ?? [])
  if (gone !== undefined) c.fail(`"label" has a line for picture ${gone} of the sticky note ${show(node.id)}, which is gone: leave that line out.`)
  const missed = picturesNotNamed(node.label, node.pictures ?? [])
  if (missed.length === 0) return
  const which = missed.length === 1 ? `picture ${missed[0]}` : `pictures ${missed.join(', ')}`
  c.fail(`"label" names no line for ${which} of the sticky note ${show(node.id)}, and ${PICTURES_STAY}: keep for each a line of its own that reads ![what it shows](picture ${missed[0]}).`)
}

/** A sticky note that has pictures stays one that reads as Markdown, which alone keeps them, through whatever an operation changed of it. */
function keepPicturesAtHome(c: Context, node: NodeItem): void {
  const there = picturesThere(node.pictures)
  if (there === 0 || readsAsMarkdown(node)) return
  c.fail(`the sticky note ${show(node.id)} has ${there === 1 ? '1 picture' : `${there} pictures`}, which only a sticky note that reads as Markdown keeps, and ${PICTURES_STAY}: leave "kind", "concept" and "labelAs" as they are.`)
}

function nameShape(node: NodeItem): string {
  return node.label.trim() ? `${quoted(node.label)} (${node.id})` : `${node.id} (a ${node.kind} with no label)`
}

function nameLayer(layer: Layer): string {
  return `${show(layer.name)} (${layer.id})`
}

/** Words that the drawing holds where a sentence says them with no marks of its own: their one line, with every mark that `show` writes out written out. */
const plainly = (text: string): string => showLines(oneLine(text))

/** The same words for a sentence that sets them between curly marks: a curly mark among them is said as the single one, so that they cannot close the quotation. */
const insideCurly = (text: string): string => insideCurlyMarks(plainly(text))

/** The same words between their curly marks. */
const curly = (text: string): string => `“${insideCurly(text)}”`

/** Names in a sentence, `limit` at the most and the rest counted. `of` is how many there are, where only the first names were made. */
function listed(names: readonly string[], limit = MOST_IDS_SHOWN, of = names.length): string {
  const shown = names.slice(0, limit).join(', ')
  return of > limit ? `${shown} and ${of - limit} more` : shown
}

/** Shapes named in a sentence, `limit` at the most and the rest counted: a name is made only for a shape that is named. */
const listedShapes = (nodes: readonly NodeItem[], limit = MOST_IDS_SHOWN): string => listed(nodes.slice(0, limit).map(nameShape), limit, nodes.length)

function rootScope(doc: ArchDocument): Scope {
  return { content: doc, diagramId: null, where: 'the diagram' }
}

function subScope(sub: SubDiagram): Scope {
  return { content: sub, diagramId: sub.id, where: `sub-diagram ${show(sub.name)} (${sub.id})` }
}

function allScopes(doc: ArchDocument): Scope[] {
  return [rootScope(doc), ...Object.values(doc.diagrams ?? {}).map(subScope)]
}

/** What a refusal adds where the name of a diagram is that of a shape: the diagrams that such shapes open, or how to make one. */
function diagramOfAShape(c: Context, reference: string, field: string): string {
  const called = allScopes(c.doc).flatMap(({ content }) => matchShapes(content, reference))
  const opened = called.filter((node) => node.explodesTo && c.doc.diagrams?.[node.explodesTo])
  const named = (node: NodeItem): string => (node.label.trim() ? quoted(node.label) : node.id)
  if (opened.length > 0) return opened.slice(0, 3).map((node) => ` ${named(node)} opens into ${node.explodesTo}: send "${field}": "${node.explodesTo}".`).join('')
  return called.length > 0 ? ` ${named(called[0])} has no diagram inside: make one with createSubDiagram.` : ''
}

function findSubDiagram(c: Context, reference: string, field: string): SubDiagram {
  const subs = Object.values(c.doc.diagrams ?? {})
  const byId = subs.find((s) => s.id === reference)
  if (byId) return byId
  const named = subs.filter((s) => normal(s.name) === normal(reference))
  if (named.length === 1) return named[0]
  if (named.length > 1) {
    return c.fail(`"${field}" ${show(reference)} matches ${named.length} sub-diagrams (${named.map((s) => s.id).join(', ')}). Use the id.`)
  }
  if (subs.length === 0) {
    return c.fail(`"${field}" ${show(reference)}: this document has no sub-diagrams yet. Make one with { "op": "createSubDiagram", "shape": … }.${diagramOfAShape(c, reference, field)}`)
  }
  return c.fail(
    `"${field}" ${show(reference)} is not a sub-diagram of this document.` +
      `${diagramOfAShape(c, reference, field) || didYouMean(reference, subs.flatMap((s) => [s.id, s.name]))} Sub-diagrams: ${listed(subs.map((s) => `${show(s.name)} (${s.id})`))}.`,
  )
}

function scopeOf(c: Context, f: Fields): Scope {
  const reference = f.text('diagram')
  if (reference === undefined || reference === 'root') return rootScope(c.doc)
  return subScope(findSubDiagram(c, reference, 'diagram'))
}

/** The shapes of a diagram that an id-or-label reference could mean, as `matchShapes` answers. */
function shapesCalled(c: Context, content: DiagramContent, reference: string): NodeItem[] {
  if (Object.hasOwn(content.nodes, reference)) return [content.nodes[reference]]
  let listed = c.byName.get(content)
  if (listed === undefined) {
    const shapes = Object.values(content.nodes)
    c.walking.work += listedWork(shapes)
    c.askTheCount()
    listed = shapesByName(shapes)
    c.byName.set(content, listed)
  }
  return listed.called(reference).map(({ id }) => content.nodes[id])
}

/** After an operation: `byName` holds only what the shapes are called now. */
function labelsAfter({ byName }: Context, name: OpName, content: DiagramContent, { id, ids = [] }: OpResult): void {
  if (byName.size === 0 || LEAVES_LABELS.has(name)) return
  const ofDiagram = byName.get(content)
  if (name === 'addShape' && id !== undefined) return ofDiagram?.add(content.nodes[id])
  if (name === 'updateShape') return [...ids, ...(id === undefined ? [] : [id])].forEach((each) => ofDiagram?.renamed(content.nodes[each]))
  byName.clear()
}

/** What to do about a name that several things of a diagram bear, now and the next time. */
const USE_THE_ID = 'Use the id, or give each an "id" of its own when you add it.'

function resolveShape(c: Context, scope: Scope, reference: unknown, field: string): NodeItem {
  if (typeof reference !== 'string' || reference.trim() === '') {
    return c.fail(`"${field}" must be the id or the label of a shape, not ${show(reference)}.`)
  }
  const found = shapesCalled(c, scope.content, reference)
  if (found.length === 1) return found[0]
  if (found.length > 1) {
    return c.several(
      `"${field}" ${show(reference)} is ambiguous: ${found.length} shapes in ${scope.where} have that label ` +
        `(${listed(found.map((n) => `${n.id} on layer ${show(layerName(scope.content, n.layerId))}`))}). ${USE_THE_ID}`,
    )
  }
  const nodes = Object.values(scope.content.nodes)
  let message = `"${field}" ${show(reference)} is not the id or the label of a shape in ${scope.where}.`
  // A label that was lengthened or shortened since ("Orchestrator" is now "Orchestrator (always on)") is the usual
  // cause: shapes whose label holds what was written, or is held by it, come before anything spelt alike. A text
  // longer than a label may be is no label that was lengthened: it is not measured against the labels it holds.
  const wanted = normal(reference)
  const partial = (wanted.length >= 3 && reference.length <= LIMITS.label ? nodes.filter((n) => normal(n.label) !== '' && (normal(n.label).includes(wanted) || wanted.includes(normal(n.label)))) : []).sort(
    (a, b) => distance(reference, a.label) - distance(reference, b.label),
  )
  if (partial.length > 0) message += ` Did you mean ${listed(partial.map(nameShape), 3).replace(/, (?=[^,]*$)/, ' or ')}?`
  else message += didYouMean(reference, nodes.flatMap((n) => (n.label.trim() ? [oneLine(n.label), n.id] : [n.id])))
  const others = allScopes(c.doc).filter((other) => other.diagramId !== scope.diagramId && matchShapes(other.content, reference).length === 1)
  const [elsewhere] = others
  if (others.length > 1 && !c.elsewhere) {
    message += ` ${others.length} diagrams have a shape like that: ${listed(others.map((other) => (other.diagramId ? `${other.where} ("diagram": "${other.diagramId}")` : 'the root diagram (no "diagram")')))}. Say in the op which one you mean.`
  } else if (elsewhere && c.elsewhere) {
    message += c.elsewhere(elsewhere)
  } else if (elsewhere) {
    message += elsewhere.diagramId
      ? ` A shape like that exists in ${elsewhere.where}: add "diagram": "${elsewhere.diagramId}" to the op.`
      : ' A shape like that exists in the root diagram: remove "diagram" from the op.'
  } else if (nodes.length === 0) {
    message += ` There are no shapes in ${scope.where} yet.`
  } else {
    message += ` Shapes there: ${listed(nodes.map(nameShape))}.`
  }
  return c.fail(message)
}

function layerName(content: DiagramContent, layerId: ID): string {
  return content.layers.find((l) => l.id === layerId)?.name ?? layerId
}

function resolveLayer(c: Context, scope: Scope, reference: unknown, field: string): Layer {
  if (typeof reference !== 'string' || reference.trim() === '') {
    return c.fail(`"${field}" must be the id or the name of a layer, not ${show(reference)}.`)
  }
  const layers = scope.content.layers
  const byId = layers.find((l) => l.id === reference)
  if (byId) return byId
  const exact = layers.filter((l) => l.name === reference)
  const found = exact.length > 0 ? exact : layers.filter((l) => normal(l.name) === normal(reference))
  if (found.length === 1) return found[0]
  if (found.length > 1) {
    return c.fail(`"${field}" ${show(reference)} is ambiguous: ${found.length} layers have that name (${found.map((l) => l.id).join(', ')}). ${USE_THE_ID}`)
  }
  return c.fail(
    `"${field}" ${show(reference)} is not the id or the name of a layer in ${scope.where}.` +
      `${didYouMean(reference, layers.flatMap((l) => [l.name, l.id]))} Layers there, top first: ${listed([...layers].reverse().map(nameLayer))}. ` +
      (normal(reference) === normal(FIRST_LAYER_NAME) ? 'The empty first layer of a diagram goes by itself when a batch gives the diagram layers of its own. ' : '') +
      'Add one with { "op": "addLayer", "name": … }.',
  )
}

/** A thing of a diagram of the working copy, told from what wears its id in another. */
const spotIn = (c: Context, content: DiagramContent, id: ID): Spot => spotOf(content === c.doc ? null : (content as SubDiagram).id, id)

/** The layer that a new thing stands on where an operation names none: the ground layer of the diagram. */
function groundLayerOf(content: DiagramContent): Layer {
  return content.layers.find((layer) => layer.id === content.groundLayerId) ?? content.layers[0]
}

/**
 * The layer that a legend stands on where it is told none: the ground layer. While that is the first layer as it
 * was made, with nothing on it, the legend stands with the shapes, on the lowest layer that holds something. A
 * legend of colours does so wherever the ground layer holds nothing.
 */
function legendLayerOf(c: Context, content: DiagramContent, ofColours: boolean): Layer {
  const ground = groundLayerOf(content)
  if (ofColours) return thingsOnLayers(content.nodes)[ground.id] ? ground : (lowestLayerInUse(content) ?? ground)
  if (c.layersUpdated.has(spotIn(c, content, ground.id)) || !looksLikeFirstLayer(ground)) return ground
  return lowestLayerInUse(content) ?? ground
}

/** The shapes named by `shape` or `shapes` (one of the two), without repeats. */
function shapesOf(c: Context, f: Fields, scope: Scope): NodeItem[] {
  const one = f.peek('shape')
  const many = f.peek('shapes')
  if ((one === undefined) === (many === undefined)) {
    return c.fail('give either "shape" (one id or label) or "shapes" (a list of them).')
  }
  if (one !== undefined) return [resolveShape(c, scope, one, 'shape')]
  if (!Array.isArray(many) || many.length === 0) return c.fail(`"shapes" must be a list of shape ids or labels, not ${show(many)}.`)
  return [...shapesListed(c, scope, many)]
}

/** The shapes that a list of ids and labels names, each once, in the order in which the list first names them. An entry that is no shape of the diagram is refused with its place in the list. */
function shapesListed(c: Context, scope: Scope, written: readonly unknown[]): Set<NodeItem> {
  return new Set(Array.from(written, (reference, i) => resolveShape(c, scope, reference, `shapes[${i}]`)))
}

function nameConnector(content: DiagramContent, edge: EdgeItem): string {
  const from = content.nodes[edge.source.nodeId]
  const to = content.nodes[edge.target.nodeId]
  const ends = `${from ? nameShape(from) : edge.source.nodeId} → ${to ? nameShape(to) : edge.target.nodeId}`
  return edge.label.trim() ? `${edge.id} ${quoted(edge.label)} (${ends})` : `${edge.id} (${ends})`
}

function resolveConnector(c: Context, scope: Scope, reference: unknown, field: string): EdgeItem {
  const edges = Object.values(scope.content.edges)
  if (isRecord(reference)) {
    const ends = new Fields(reference, c.fail, `${field}.`)
    const from = resolveShape(c, scope, ends.peek('from'), `${field}.from`)
    const to = resolveShape(c, scope, ends.peek('to'), `${field}.to`)
    ends.finish()
    const found = edges.filter((e) => e.source.nodeId === from.id && e.target.nodeId === to.id)
    if (found.length === 1) return found[0]
    if (found.length > 1) {
      return c.several(`${found.length} connectors go from ${nameShape(from)} to ${nameShape(to)} (${found.map((e) => e.id).join(', ')}). ${USE_THE_ID}`)
    }
    const back = edges.filter((e) => e.source.nodeId === to.id && e.target.nodeId === from.id)
    const leaving = edges.filter((e) => e.source.nodeId === from.id)
    return c.fail(
      `no connector goes from ${nameShape(from)} to ${nameShape(to)}.` +
        (back.length > 0 ? ` There is one the other way round (${back[0].id}): swap "from" and "to", or use its id.` : '') +
        (leaving.length > 0
          ? ` Connectors that leave ${nameShape(from)}: ${listed(leaving.map((e) => nameConnector(scope.content, e)), 8)}.`
          : ` No connector leaves ${nameShape(from)}.`),
    )
  }
  if (typeof reference !== 'string' || reference.trim() === '') {
    return c.fail(`"${field}" must be a connector id, a connector label or { "from": …, "to": … }, not ${show(reference)}.`)
  }
  if (Object.hasOwn(scope.content.edges, reference)) return scope.content.edges[reference]
  const exact = edges.filter((e) => e.label === reference)
  const found = exact.length > 0 ? exact : edges.filter((e) => e.label.trim() !== '' && normal(e.label) === normal(reference))
  if (found.length === 1) return found[0]
  if (found.length > 1) {
    return c.several(`"${field}" ${show(reference)} is ambiguous: ${found.length} connectors have that label (${found.map((e) => e.id).join(', ')}). ${USE_THE_ID}`)
  }
  return c.fail(
    `"${field}" ${show(reference)} is not the id or the label of a connector in ${scope.where}.` +
      (edges.length === 0
        ? ' There are no connectors there yet.'
        : ` Connectors there: ${listed(edges.map((e) => nameConnector(scope.content, e)), 8)}. You can also write { "from": …, "to": … }.`),
  )
}

/**
 * Said after every refusal of an id in use. A batch keeps every id it has met until it has ended, so the id of
 * a thing that an earlier operation removed is refused in the same words as one that is still there: the
 * sentence is true of both, and a caller whose batch removed the thing reads here what to send instead.
 */
const REMOVED_ID_STAYS =
  'If an earlier operation of this batch removed it, it stays in use until the batch has ended: to change a shape\'s picture and keep the shape, use updateShape with "artSvg"; to put another thing under the id, send a second batch.'

/**
 * The id an op brought along, checked, or a fresh one. A shape, a connector, a layer or a loop may wear one that
 * another diagram has; a diagram, a group and a Sankey wear one that nothing else in the document does.
 *
 * @param also a second rule that an id of the caller must pass, refused in the same sentence
 */
function idFor(c: Context, f: Fields, scope: Scope, prefix: 'n' | 'e' | 'l' | 'h' | 'g' | 'u' | 'sk', also: (id: ID) => boolean = () => true): ID {
  const written = f.text('id')
  if (written === undefined) return c.ids.make(prefix)
  if (!isUsableId(written) || !also(written)) {
    return c.fail(`"id" ${show(written)} cannot be used: an id starts with a letter and holds only letters, digits, "_", "-", "." and ":" (64 at most).`)
  }
  const single = prefix === 'g' || prefix === 'u' || prefix === 'sk'
  if (single ? c.ids.has(written) : c.ids.hasIn(scope, c.doc, written)) return c.fail(`"id" ${show(written)} is already in use in this document. Leave "id" out to get a fresh one. ${REMOVED_ID_STAYS}`)
  if (single) c.ids.claim(written)
  else c.ids.claimIn(scope.diagramId, written)
  return written
}

/**
 * A diagram as the model may read it in the middle of a batch. The model remembers what it has read of a diagram
 * by its lists of shapes and connectors (`readingOf` in src/model/factory.ts), which the app replaces with every
 * edit, while a batch changes them in place. So what is read mid-batch is read of a copy of the two lists (the
 * shapes and connectors in them are the same objects), and the working copy's own lists are read for the first
 * time when the batch is over and nothing changes any more: nothing remembered goes stale, in this batch or for
 * whoever reads the document it returns.
 */
function asItStands<T extends DiagramContent>(content: T): T {
  return { ...content, nodes: { ...content.nodes }, edges: { ...content.edges } }
}

/** The whole document, every diagram of it, as the model may read it in the middle of a batch (`asItStands`). */
function documentAsItStands(doc: ArchDocument): ArchDocument {
  const copy = asItStands(doc)
  if (doc.diagrams) copy.diagrams = Object.fromEntries(Object.entries(doc.diagrams).map(([id, sub]) => [id, asItStands(sub)]))
  return copy
}

/** What the engine reads of the whole document in the middle of a batch. */
function factoryAsItStands(doc: ArchDocument): FactoryGraph {
  return readFactory(documentAsItStands(doc))
}

/* ------------------------------------------------------------ field groups */

/** The fields that the font of a shape is read from: a font that is none of the app's is refused with the way to one of somebody's own. */
const fontRoad = (f: Fields, fail: Fail): Fields => withRoad(f, 'font', [...SHAPE_FONTS, 'none'], FONT_IS_OF_A_BRAND, fail)

function readShapeStyle(f: Fields, fail: Fail, picture: PictureOnShapes): Partial<NodeStyle> {
  const style: Partial<NodeStyle> = {}
  const fill = f.color('fill', { names: PALETTE, gradient: gradientOfShapeForm(f.path('fill')) })
  if (fill !== undefined) style.fill = fill
  readFillRun(f, style, fail)
  const stroke = f.color('stroke', { names: LINE_COLORS, auto: true })
  if (stroke !== undefined) style.stroke = stroke
  const strokeWidth = f.number('strokeWidth', 0, 100)
  if (strokeWidth !== undefined) style.strokeWidth = strokeWidth
  // A solid outline is said by no word: "solid" takes the field away.
  const dash = f.oneOf('dash', DASHES)
  if (dash !== undefined) style.dash = dash === 'solid' ? undefined : dash
  readFrame(f, style)
  readTitleAs(f, style)
  const textColor = f.color('textColor', { names: LINE_COLORS, auto: true })
  if (textColor !== undefined) style.textColor = textColor
  // null gives a picture back the colours it was drawn in: the field is taken away.
  if (f.isNull('markColor')) style.markColor = undefined
  else {
    const markColor = f.color('markColor', { names: LINE_COLORS, auto: true })
    if (markColor !== undefined) style.markColor = markColor
  }
  const fontSize = f.number('fontSize', TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)
  if (fontSize !== undefined) style.fontSize = fontSize
  const bold = f.boolean('bold')
  if (bold !== undefined) style.bold = bold
  const italic = f.boolean('italic')
  if (italic !== undefined) style.italic = italic
  readFont(fontRoad(f, fail), style)
  readIconMode(f, style)
  const opacity = f.number('opacity', 0, 1)
  if (opacity !== undefined) style.opacity = opacity
  readZoneStrengths(f, style)
  readGlow(f, style)
  readRadius(f, style)
  readCorner(f, style)
  readLabelMode(f, style)
  readPrompt(f, style)
  readInks(f, style)
  picture.read(f)
  f.finish()
  return style
}

/**
 * The strengths of a zone as an operation writes them: a number inside the bounds is laid, a nought too, and null
 * takes the word off. Anything else is refused by one sentence that names the field and shows nothing of what
 * was sent.
 */
function readZoneStrengths(f: Fields, style: Partial<NodeStyle>): void {
  for (const { word } of ZONE_STRENGTHS_TAKEN) {
    if (f.isNull(word)) style[word] = undefined
    else {
      const strength = f.taken(word, zoneStrengthSent, `"${f.path(word)}" must be a number from ${ZONE_STRENGTH_BOUNDS.least} to ${ZONE_STRENGTH_BOUNDS.most}, or null to take it off.`)
      if (strength !== undefined) style[word] = strength
    }
  }
}

/**
 * A strength that this operation lays stands on a zone alone: on any other shape it would draw nothing, and the
 * operation is refused. `path`: the style as the operation names it. A null takes a word off whatever keeps it.
 */
function strengthsOnAZoneAlone(c: Context, node: NodeItem, style: Partial<NodeStyle> | undefined, path: string): void {
  if (style === undefined || node.kind === 'zone') return
  for (const { word, part } of ZONE_STRENGTHS_TAKEN) {
    if (style[word] !== undefined) {
      c.fail(`"${path}.${word}" is for a zone (a shape of kind "zone"): it says how strong the ${part} of a zone is drawn, and would draw nothing on another shape. Leave it out, or name zones alone; null takes it off any shape.`)
    }
  }
}

function readSize(f: Fields): Partial<Size3> {
  const size: Partial<Size3> = {}
  const width = f.number('width', 1, EXTENT)
  if (width !== undefined) size.width = width
  const depth = f.number('depth', 1, EXTENT)
  if (depth !== undefined) size.depth = depth
  const height = f.number('height', 0, EXTENT)
  if (height !== undefined) size.height = height
  f.finish()
  return size
}

const readShapeFlow = (of: Fields): Partial<NodeSim> | undefined => of.inside('flow', shapeFlowRead, 'of a shape is an object such as { "role": "source" }')

function shapeFlowRead(f: Fields): Partial<NodeSim> {
  const sim: Partial<NodeSim> = {}
  const role = f.oneOf('role', NODE_ROLES)
  if (role !== undefined) sim.role = role
  const rate = f.number('rate', 0, 1000)
  if (rate !== undefined) sim.rate = rate
  const delay = f.number('delay', 0, 3600)
  if (delay !== undefined) sim.delay = delay
  const routing = f.oneOf('routing', NODE_ROUTINGS)
  if (routing !== undefined) sim.routing = routing
  f.finish()
  return sim
}

function readConnectorStyle(f: Fields | undefined): Partial<EdgeStyle> | undefined {
  if (!f) return undefined
  const style: Partial<EdgeStyle> = {}
  const color = f.color('color', { names: LINE_COLORS, auto: true })
  if (color !== undefined) style.color = color
  const width = f.number('width', 0.1, 100)
  if (width !== undefined) style.width = width
  const dash = f.oneOf('dash', DASHES)
  if (dash !== undefined) style.dash = dash
  const arrowStart = f.oneOf('arrowStart', ARROW_HEADS)
  if (arrowStart !== undefined) style.arrowStart = arrowStart
  const arrowEnd = f.oneOf('arrowEnd', ARROW_HEADS)
  if (arrowEnd !== undefined) style.arrowEnd = arrowEnd
  const opacity = f.number('opacity', 0, 1)
  if (opacity !== undefined) style.opacity = opacity
  // null gives a connector back the size of its drawing: the field is taken away.
  if (f.isNull('fontSize')) style.fontSize = undefined
  else {
    const fontSize = f.number('fontSize', TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)
    if (fontSize !== undefined) style.fontSize = fontSize
  }
  // null gives the text or its plate back the usual colour: the field is taken away.
  for (const key of CONNECTOR_TEXT_COLOURS) {
    if (f.isNull(key)) style[key] = undefined
    else {
      const colour = f.hexColor(key)
      if (colour !== undefined) style[key] = colour
    }
  }
  readGlow(f, style)
  readMovement(f, style)
  // null draws the plate again: the word is taken away. So does a word about the colour of the plate that comes
  // without the word for no plate, as a pick of that colour in the app does.
  const noPlate = f.theWord('textPlate', NO_TEXT_PLATE, TEXT_PLATE_MUST_BE)
  if (noPlate !== undefined) style.textPlate = noPlate
  else if (f.isNull('textPlate') || 'textBackground' in style) style.textPlate = undefined
  // null gives the label the usual font back, as "none" does: the word is taken away.
  if (f.isNull('font')) style.font = undefined
  else readFont(f, style)
  f.finish()
  return style
}

/**
 * The data flow that an operation says of a connector: an object of its words, or true or false, which say
 * "enabled" alone.
 */
function readConnectorFlow(of: Fields): Partial<EdgeFlow> | undefined {
  const sent = of.peek('flow')
  if (typeof sent === 'boolean') {
    of.holds('flow', connectorFlowRead)
    return { enabled: sent }
  }
  return of.inside('flow', connectorFlowRead, 'of a connector is true, false or an object such as { "speed": 240 }')
}

function connectorFlowRead(f: Fields): Partial<EdgeFlow> {
  const flow: Partial<EdgeFlow> = {}
  const enabled = f.boolean('enabled')
  if (enabled !== undefined) flow.enabled = enabled
  const speed = f.number('speed', 1, EXTENT)
  if (speed !== undefined) flow.speed = speed
  const weight = f.number('weight', 0, WORLD)
  if (weight !== undefined) flow.weight = weight
  const color = f.color('color', { names: LINE_COLORS, auto: true })
  if (color !== undefined) flow.color = color
  const size = f.number('size', 0.1, 1000)
  if (size !== undefined) flow.size = size
  f.finish()
  return flow
}

/* ------------------------------------------------------- run properties */

/** A patch of run properties: a field that is in it as undefined goes back to its default. */
type FactoryPatch = Record<string, unknown>

/**
 * Reads the fields of a `factory` object one by one. A field written as null is put in the patch as undefined
 * ("back to the default") where that is allowed, and refused where it is not (a scenario's change says what is
 * different, so there is nothing to go back to).
 */
function factoryFields(c: Context, f: Fields, nulls: boolean, readers: Record<string, () => unknown>): FactoryPatch {
  const patch: FactoryPatch = {}
  for (const [key, read] of Object.entries(readers)) {
    if (f.isNull(key)) {
      if (!nulls) c.fail(`"${f.path(key)}" is null: a change says what is different, so give the value it has in the scenario.`)
      patch[key] = undefined
      continue
    }
    const value = read()
    if (value !== undefined) patch[key] = value
  }
  f.finish()
  return patch
}

/** A kind of work the document knows (its own or a built-in one), or '' for none. */
function readKind(c: Context, f: Fields, key: string): WorkKindId | undefined {
  const written = f.text(key, { max: 60 })
  if (written === undefined || written === '') return written
  const kinds = kindsOf(c.doc)
  const found = kinds.find((kind) => kind.id === written) ?? kinds.find((kind) => normal(kind.name) === normal(written))
  if (found) return found.id
  return c.fail(
    `"${f.path(key)}" ${show(written)} is not a kind of work.${didYouMean(written, kinds.map((kind) => kind.id))} ` +
      `Kinds: ${listed(kinds.map((kind) => kind.id), 30)}. Add one of your own with { "op": "setWorkKind", "id": … }.`,
  )
}

function readOutcomeName(c: Context, f: Fields, key: string): string | undefined {
  const written = f.text(key, { max: 60 })
  if (written === undefined || written === '') return written
  if (!isOutcomeName(written)) c.fail(`"${f.path(key)}" ${show(written)} cannot be an outcome's name: 1 to 24 letters, digits or spaces, starting with a letter ("failed", "timedOut").`)
  return written
}

function readOutcomes(c: Context, f: Fields): Record<string, number> | undefined {
  const map = f.object('outcomes')
  if (!map) return undefined
  const raw = map.source()
  const names = Object.keys(raw)
  if (names.length > MAX_OUTCOMES) c.fail(`"${f.path('outcomes')}" holds ${names.length} outcomes; a shape takes ${MAX_OUTCOMES} at most.`)
  const out: Record<string, number> = {}
  for (const name of names) {
    if (!isOutcomeName(name)) {
      c.fail(`"${f.path('outcomes')}": ${show(name)} cannot be an outcome's name: 1 to 24 letters, digits or spaces, starting with a letter ("passed", "timedOut").`)
    }
    const share = raw[name]
    if (typeof share !== 'number' || !Number.isFinite(share) || share < 0 || share > 1) {
      c.fail(`"${map.path(name)}" must be the share of visits that end that way, between 0 and 1 (0.92 for 92 in 100), not ${show(share)}.`)
    }
    out[name] = share as number
  }
  const sum = Object.values(out).reduce((total, share) => total + share, 0)
  if (names.length > 0 && Math.abs(sum - 1) > 0.001) {
    c.warn(`"${f.path('outcomes')}": the shares add up to ${Math.round(sum * 1000) / 1000}, not 1; they are taken in proportion.`)
  }
  return out
}

/** The facts of a shape as an op wrote them. `on` gives the shapes they are written on; left out for a shape that is new and for a scenario's change, where none is held yet. */
function readFacts(c: Context, f: Fields, on?: () => readonly NodeItem[]): Record<string, string> | undefined {
  const map = f.object('facts')
  if (!map) return undefined
  const raw = map.source()
  const keys = Object.keys(raw)
  if (keys.length > MAX_FACTS) c.fail(`"${f.path('facts')}" holds ${keys.length} facts; a shape takes ${MAX_FACTS} at most.`)
  const out: Record<string, string> = {}
  for (const key of keys) {
    if (!isFactName(key)) c.fail(`"${f.path('facts')}": ${show(key)} cannot be the name of a fact: one line of 1 to ${FACT_NAME_MAX} characters, like "model" or "owner"${key in Object.prototype || key === 'prototype' ? ' (and not a name every object has)' : ''}.`)
    const value = raw[key]
    const text = typeof value === 'number' || typeof value === 'boolean' ? String(value) : value
    if (typeof text !== 'string') return c.fail(`"${map.path(key)}" must be text, not ${show(value)}.`)
    if (text.length > FACT_MAX) c.fail(`"${map.path(key)}" is too long (${text.length} characters; the limit is ${FACT_MAX}).`)
    // A finding is marked as intended by one fact for its code, and the mark is the word "yes" (3.1): anything
    // else under such a name would be a mark that marks nothing.
    if (key.startsWith(INTENDED)) {
      if (key.length === INTENDED.length) c.fail(`"${f.path('facts')}": ${show(key)} names no finding: write the code of the finding after the dot, like "intended.badEndsHere": "yes".`)
      if (text !== 'yes') c.fail(`"${map.path(key)}" must be "yes": a fact named "intended.<code>" marks the finding of that code as intended, and "yes" is the mark. To take the mark away, give "facts" without it.`)
    }
    // The road by which the words of a card went into a fact, which no card shows. Said
    // where the fact is new on a shape or says other words: facts are written whole, so whoever adds one gives
    // the others back as they are held, the app's own "notes" among them, and those are nobody's new words.
    const kept = cleanText(text, 'label')
    const heldAsWritten = (): boolean => on?.().every((node) => node.factory?.facts?.[key] === kept) ?? false
    if (meantForACard(key) && !heldAsWritten()) c.warn(`"${map.path(key)}" is kept as a fact. ${EXPLANATION_IS_A_FIELD}`)
    out[key] = kept
  }
  return out
}

/**
 * When a shape works. 'closed' was written 'never' for a few hours of 23 November 2026: an operation that still
 * says so is read as 'closed', as a file is (docs/design/ai-factory-spec.md, 3.1 and 3.4).
 */
function readHours(f: Fields): NodeFactory['hours'] | undefined {
  if (f.peek('hours') === 'never') return 'closed'
  return f.oneOf('hours', ['always', 'office', 'closed'] as const)
}

/** The run properties of a shape as an op wrote them (`factory`), checked field by field. `on`: the shapes they are written on (`readFacts`). */
function readNodeFactory(c: Context, f: Fields, nulls = true, on?: () => readonly NodeItem[]): FactoryPatch {
  return factoryFields(c, f, nulls, {
    role: () => f.oneOf('role', STATION_ROLES),
    by: () => f.oneOf('by', DOERS),
    workers: () => f.integer('workers', 0, MAX_WORKERS),
    takes: () => f.number('takes', 0, YEAR),
    varies: () => f.number('varies', 0, 1),
    hours: () => readHours(f),
    holds: () => f.integer('holds', 0, MAX_WORK),
    patience: () => f.number('patience', 0, YEAR),
    gathers: () => f.integer('gathers', 0, MAX_WORK),
    joins: () => f.boolean('joins'),
    outcomes: () => readOutcomes(c, f),
    sends: () => f.oneOf('sends', ['one', 'all'] as const),
    laps: () => f.integer('laps', 0, MAX_TIMES),
    makes: () => readKind(c, f, 'makes'),
    every: () => f.number('every', 0, YEAR),
    cost: () => f.number('cost', 0, MAX_MONEY),
    costPerHour: () => f.number('costPerHour', 0, MAX_MONEY),
    tokens: () => f.number('tokens', 0, MAX_TOKENS),
    fails: () => f.number('fails', 0, 1),
    resumes: () => f.boolean('resumes'),
    flaws: () => f.number('flaws', 0, 1),
    catches: () => f.number('catches', 0, 1),
    budget: () => f.number('budget', 0, MAX_MONEY),
    facts: () => readFacts(c, f, on),
  })
}

/** The words on screen for the four things a connector can be are accepted for its role as well as the code names. */
const LINK_ROLE_WORDS: Record<string, LinkRole> = { 'hand-off': 'flow', handoff: 'flow', relation: 'link' }

/** What a `share` is, for a refusal: it is two things, by what the connector is in a run. */
const SHARE_MEANS =
  'On a call it is the share of visits that make the call, 0 to 1 (0.25: one visit in four). On a hand-off it is its weight among the hand-offs that take the same outcome, ' +
  `0 to ${MAX_WEIGHT} (1 and 3: a quarter of the work goes one way, three quarters the other).`

/**
 * A connector's `share` as an op wrote it. Beside the role "call" it is the share of visits that make the call,
 * 0 to 1; otherwise it is a weight among hand-offs, 0 to 100, as a file keeps it (and the
 * validator's rule: one set of properties is read together). `shareFits` then holds it against the connector.
 */
function readShare(c: Context, f: Fields, call: boolean): number | undefined {
  const most = call ? 1 : MAX_WEIGHT
  const written = f.peek('share')
  if (typeof written === 'number' && Number.isFinite(written) && (written < 0 || written > most)) {
    return c.fail(`"${f.path('share')}" must be between 0 and ${most}${call ? ' on a call' : ''}, not ${written}. ${SHARE_MEANS}`)
  }
  return f.number('share', 0, most)
}

/**
 * A share above 1 is a weight, and only a hand-off has one. On a connector that is a call, because that role is
 * stored on it or because the rules read it as one, such a share is refused: the file would keep it as written
 * and a run would not know what to make of it.
 */
function shareFits(c: Context, content: DiagramContent, edge: EdgeItem, share: unknown, role: unknown, field: string): void {
  if (typeof share !== 'number' || share <= 1) return
  const stored = role ?? edge.factory?.role
  if ((stored ?? defaultLinkRole(asItStands(content), edge)) !== 'call') return
  c.fail(`"${field}" must be between 0 and 1 on ${nameConnector(content, edge)}, which is ${stored === undefined ? 'read as a call' : 'a call'}, not ${share}. ${SHARE_MEANS}`)
}

/** What a connector is in a run as an op wrote it (`factory`), checked field by field. */
function readEdgeFactory(c: Context, f: Fields | undefined, nulls = true): FactoryPatch | undefined {
  if (!f) return undefined
  const role = (): LinkRole | undefined => {
    const written = f.peek('role')
    return typeof written === 'string' && Object.hasOwn(LINK_ROLE_WORDS, written.trim().toLowerCase()) ? LINK_ROLE_WORDS[written.trim().toLowerCase()] : f.oneOf('role', LINK_ROLES)
  }
  return factoryFields(c, f, nulls, {
    role,
    carries: () => readKind(c, f, 'carries'),
    on: () => readOutcomeName(c, f, 'on'),
    share: () => readShare(c, f, role() === 'call'),
    times: () => f.integer('times', 0, MAX_TIMES),
    parks: () => f.boolean('parks'),
    only: () => readKind(c, f, 'only'),
  })
}

/**
 * Run properties are stored only where they were set: a patch is merged field by field (`outcomes` and `facts`
 * replace the whole map), a field that is in the patch as undefined is removed, so it reads as its default
 * again, and a bag that ends up empty is not kept at all. The same rule the app's own store has.
 */
function mergeFactory(item: { factory?: object }, patch: FactoryPatch): void {
  const next: Record<string, unknown> = { ...item.factory }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  if (Object.keys(next).length > 0) item.factory = next
  else delete item.factory
}

/** `also`: what the field takes beside a point, for the refusal: ` or "auto"`. */
function readPoint(c: Context, value: unknown, name: string, farthest = WORLD, also = ''): Vec2 {
  if (!isRecord(value)) return c.fail(`"${name}" must be { "x": number, "z": number }${also}, not ${show(value)}.`)
  const { x, z } = pointRead(new Fields(value, c.fail, `${name}.`), farthest)
  if (x === undefined || z === undefined) return c.fail(`"${name}" needs both "x" and "z" (z runs down the page in the 2D view).`)
  return { x, z }
}

/** The two numbers of a point, either of which may be left out. */
function pointRead(f: Fields, farthest = WORLD): Partial<Vec2> {
  const x = f.number('x', -farthest, farthest)
  const z = f.number('z', -farthest, farthest)
  f.finish()
  return { x, z }
}

/** The value of a field that takes a point: it is read by `readPoint`, and a refusal knows it as the place of "x" and "z". */
function pointSent(f: Fields, key: string): unknown {
  f.holds(key, (point) => pointRead(point))
  return f.peek(key)
}

function readWaypoints(c: Context, f: Fields): Vec2[] | undefined {
  const value = f.peek('waypoints')
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return c.fail(`"waypoints" must be a list of { "x", "z" } points, not ${show(value)}.`)
  if (value.length > MAX_WAYPOINTS) return c.fail(`"waypoints" holds ${value.length} points; a connector takes ${MAX_WAYPOINTS} at most.`)
  return value.map((point, i) => readPoint(c, point, `waypoints[${i}]`))
}

function readTriple(c: Context, f: Fields, key: string): [number, number, number] | undefined {
  const value = f.peek(key)
  if (value === undefined) return undefined
  const form = `"${f.path(key)}" must be [x, y, z] (three numbers; y is up)`
  if (!Array.isArray(value)) return c.fail(`${form}, not ${show(value)}.`)
  if (value.length !== 3) return c.fail(`${form}: the list has ${value.length} ${value.length === 1 ? 'entry' : 'entries'}; three are needed.`)
  const usable = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= CAMERA
  if (!value.every(usable)) return c.fail(`${form}, each from ${-CAMERA} to ${CAMERA}: one of them is ${show(value.find((n) => !usable(n)))}.`)
  return [value[0], value[1], value[2]]
}

/** AWS's own rule for its icons ("DON'T: flip or rotate icons"): what an operation that asks to turn one is told. */
const NOT_TURNED = "AWS's icons are not turned."

/**
 * Holds a changed shape to that rule, once it is as the operation leaves it. A `rotation` other than 0 on a shape
 * drawn with AWS's own icon is refused (0 straightens one that was turned in an older file). A shape that was
 * turned and BECOMES such an icon stands upright afterwards, as it does after a change of shape theme, and the
 * answer says so.
 */
function keepUpright(c: Context, node: NodeItem, rotation: number | undefined, wasOfficial: boolean): void {
  if (!hasOfficialArt(node)) return
  if (rotation !== undefined && rotation !== 0) {
    c.fail(`${NOT_TURNED} ${nameShape(node)} is drawn with AWS's own icon: leave "rotation" out, or give 0 to straighten one that was turned.`)
  }
  if (rotation !== undefined) return
  const turned = arriveUpright(node, wasOfficial)
  if (turned !== undefined) standsUpright(c, node, turned)
}

/**
 * An answer stays short: each of the two sentences about AWS's icons is said of the first three shapes of a batch,
 * and after them ONE line counts the rest, however many operations they come from, so that a rule over a large
 * drawing or a batch that adds a hundred shapes does not answer a hundred lines. A batch has one list of
 * warnings: what was said in it so far is kept by that list (`line` is where its one line stands, `head` what
 * the operation that said it put in front). The sentence of a shape's own picture or parts that went (`ownBodyWent`)
 * and that of what went with a shape's old kind (`wentWithKind`) are kept short the same way.
 */
type SaidOfIcon = 'upright' | 'fill' | 'mark' | 'picture' | 'parts' | 'kind'
const SAID_OF_ICONS = new WeakMap<string[], Partial<Record<SaidOfIcon, { shapes: number; line: number; head: string }>>>()

function sayOfIcon(c: Context, which: SaidOfIcon, sentence: string, rest: (more: number) => string): void {
  const said = SAID_OF_ICONS.get(c.warnings) ?? {}
  SAID_OF_ICONS.set(c.warnings, said)
  const tally = (said[which] ??= { shapes: 0, line: -1, head: '' })
  tally.shapes += 1
  if (tally.shapes <= 3) {
    c.warn(sentence)
    return
  }
  const line = rest(tally.shapes - 3)
  if (tally.line < 0) {
    tally.line = c.warnings.length
    c.warn(line)
    tally.head = c.warnings[tally.line].slice(0, -line.length)
  } else c.warnings[tally.line] = tally.head + line
}

/** Says that a shape that was turned stands upright now that it is one of AWS's icons (`turned`: by how much it was). */
function standsUpright(c: Context, node: NodeItem, turned: number): void {
  sayOfIcon(c, 'upright', `${nameShape(node)} was turned by ${turned} degrees and stands upright now: ${NOT_TURNED}`, (more) => `and ${more} more ${more === 1 ? 'shape that was turned stands' : 'shapes that were turned stand'} upright now.`)
}

/**
 * AWS's other rule for its icons ("Use icons at their predefined size, color and format"): a fill that an operation
 * gives to a shape drawn with one is kept, since the shape theme Classic shows it, and paints nothing meanwhile.
 * The answer says what did not take effect, as `sayOfIcon` keeps it short.
 */
function keepColours(c: Context, node: NodeItem, style: Partial<NodeStyle> | undefined): void {
  // A shape with a mark colour or an icon mode is painted in its fill (src/model/shapeColours.ts, `drawnFill`): nothing to say.
  if (style?.fill === undefined || !hasOfficialArt(node) || node.style.markColor !== undefined || node.style.iconMode !== undefined) return
  sayOfIcon(
    c,
    'fill',
    `${nameShape(node)} is drawn with AWS's own icon, which keeps AWS's colours: the fill is kept and paints nothing (it shows in the shape theme "classic").`,
    (more) => `and on ${more} more ${more === 1 ? 'shape' : 'shapes'} that ${more === 1 ? 'is' : 'are'} drawn with AWS's icons the fill is kept and paints nothing.`,
  )
}

/** Says where a shape's words in the monospace font are wider than the shape, with the width that holds them. */
function sayColumns(c: Context, node: NodeItem): void {
  const width = columnsWidth(node)
  if (width !== null) sayFontWraps(c, node, nameShape(node), width)
}

/**
 * A written style as it is laid on a shape: a mark's colour goes through the ONE rule of a shape's colours
 * (`markPatch` of src/model/shapeColours.ts, which the toolbar's "Mark colour" asks too): the first mark colour of
 * a maker's picture is written with the background the picture is drawn in, unless the operation gives a fill of
 * its own; a shape with no mark keeps none, and the answer says so, as `sayOfIcon` keeps it short.
 */
function withMarkColour(c: Context, node: NodeItem, style: Partial<NodeStyle>): Partial<NodeStyle> {
  if (style.markColor === undefined) return style
  const patch = markPatch(node, style.markColor)
  if (patch !== null) return { ...patch, ...style }
  sayOfIcon(
    c,
    'mark',
    `${nameShape(node)} has no mark drawn on it (a mark is the sign of an icon tile, or a picture's own drawing): "style.markColor" was left out. "fill" colours the shape and "textColor" its name.`,
    (more) => `and on ${more} more ${more === 1 ? 'shape' : 'shapes'} with no mark "style.markColor" was left out.`,
  )
  const { markColor: _leftOut, ...rest } = style
  return rest
}

/* ------------------------------------------------------------- auto places */

/** The footprints of the shapes of a layer. */
const footprintsOn = (content: DiagramContent, layerId: ID): Rect2[] =>
  Object.values(content.nodes)
    .filter((n) => n.layerId === layerId)
    .map(footprintBounds)

/** The next free spot among the footprints of a layer for a shape: rows of five from the top-left of what is already there. */
function freeSpot(spots: SpotsOfALayer, node: NodeItem, grid: number, told: SpotsTold): Vec2 {
  const own = footprintBounds({ ...node, position: { x: 0, z: 0 } })
  return spots.next(own.maxX - own.minX, own.maxZ - own.minZ, grid, told)
}

/**
 * The count of the searches for a free spot of one operation: it tells the budget of the batch, and refuses the
 * operation the moment that budget is passed. `saidAlone` is the sentence of an operation that passes it as the
 * first of its batch that searches: no cut of the batch helps there.
 */
function spotBudget(c: Context, saidAlone: string): SpotsTold {
  return (units) => {
    c.searching.first ??= c.index
    c.searching.work += units
    if (c.searching.work > SPOT_WORK_AT_MOST) c.fail(c.searching.first === c.index ? saidAlone : TOO_MUCH_SEARCHING)
  }
}

/**
 * The footprints of a layer as the batch keeps them: read where it keeps none of that layer yet. Where another
 * operation came since they were kept, they are held against the shapes that stand, in one walk: they stay where
 * each footprint is what it was, and are made anew from that walk where one moved, grew, came or went.
 */
function spotsKept(c: Context, content: DiagramContent, layerId: ID, told: SpotsTold): SpotsOfALayer {
  const ofLayers = c.spots.get(content) ?? new Map<ID, SpotsOfALayer>()
  c.spots.set(content, ofLayers)
  const kept = ofLayers.get(layerId)
  if (kept && c.spotsSure.has(kept)) return kept
  const footprints = footprintsOn(content, layerId)
  const sure = kept?.keeps(footprints, told) ? kept : spotsOfALayer(footprints, told)
  ofLayers.set(layerId, sure)
  c.spotsSure.add(sure)
  return sure
}

/* ------------------------------------------------------------------- zones */

function resolveZone(c: Context, scope: Scope, reference: unknown, field: string): NodeItem {
  const zone = resolveShape(c, scope, reference, field)
  if (zone.kind !== 'zone') {
    const zones = Object.values(scope.content.nodes).filter((n) => n.kind === 'zone')
    c.fail(
      `"${field}" ${show(reference)} is a ${zone.kind}, not a zone. A zone is a shape of kind "zone" (or the concepts "boundary" and "sandbox").` +
        (zones.length > 0 ? ` Zones in ${scope.where}: ${listed(zones.map(nameShape))}.` : ` There are no zones in ${scope.where} yet: add one with { "op": "addShape", "kind": "zone", "label": … }.`),
    )
  }
  return zone
}

/** The zone a shape is inside (the smallest one around its centre), if any. */
function zoneOf(content: DiagramContent, node: NodeItem): NodeItem | undefined {
  return Object.values(content.nodes)
    .filter((zone) => zone.kind === 'zone' && zone !== node && zone.layerId === node.layerId && pointInFootprint(zone, node.position))
    .sort((a, b) => a.size.width * a.size.depth - b.size.width * b.size.depth)[0]
}

/** The frame that a zone needs to hold a rectangle with its room around it, on the grid: an edge moves out only where the rectangle needs it. */
function roomAround(frame: Rect2, held: Rect2, grid: number): Rect2 {
  return {
    minX: Math.min(frame.minX, Math.floor((held.minX - ZONE_PADDING) / grid) * grid),
    maxX: Math.max(frame.maxX, ceilTo(held.maxX + ZONE_PADDING, grid)),
    minZ: Math.min(frame.minZ, Math.floor((held.minZ - ZONE_PADDING - ZONE_TITLE) / grid) * grid),
    maxZ: Math.max(frame.maxZ, ceilTo(held.maxZ + ZONE_PADDING, grid)),
  }
}

/** Ends a sentence that refuses to put a shape in a zone: the drawing stays as it was. */
const NOTHING_IS_CHANGED = 'so nothing is changed.'

const outsideAPlace = (at: Vec2): boolean => Math.abs(at.x) > WORLD || Math.abs(at.z) > WORLD

/**
 * Refuses to put a shape in the zone `named` where a zone would get a frame that a drawing file cannot hold: a
 * side longer than a side may be, or a middle further out than a place may be. One sentence says which, and names the zone.
 */
function frameAFileHolds(c: Context, named: NodeItem, zone: NodeItem, frame: Rect2): void {
  const which = zone === named ? 'it' : nameShape(zone)
  if (frame.maxX - frame.minX > EXTENT || frame.maxZ - frame.minZ > EXTENT) c.fail(`"in" ${nameShape(named)}: ${which} would have to grow larger than a side may be (${EXTENT}), ${NOTHING_IS_CHANGED}`)
  if (outsideAPlace({ x: (frame.minX + frame.maxX) / 2, z: (frame.minZ + frame.maxZ) / 2 })) c.fail(`"in" ${nameShape(named)}: ${which} would have to grow to a place outside what a position may be (${-WORLD} to ${WORLD}), ${NOTHING_IS_CHANGED}`)
}

/** Refuses to put a shape in the zone `named` (null: to take it out of its zone) where these moves would set a shape or a bend point at a place that a drawing file cannot hold. `making` says what the moves are for, `travelling` the bend points that travel where the connectors were walked already. */
function movesAFileHolds(c: Context, content: DiagramContent, named: NodeItem | null, moves: ReadonlyMap<ID, Vec2>, making: string, travelling?: ReturnType<typeof bendsUnder>): void {
  if (moves.size === 0) return
  const outside = setOutside(content, moves, travelling)
  if (outside) c.fail(`"in" ${named ? nameShape(named) : 'null'}: ${making} would set ${outside} outside what a position may be (${-WORLD} to ${WORLD}), ${NOTHING_IS_CHANGED}`)
}

/** Whether a zone stands upright to an operation that puts a shape in it: not turned, or turned all the way round. */
const zoneUpright = (zone: NodeItem): boolean => zone.rotation % 360 === 0

/** The frame of a zone that stands upright, to the digit of one that is not turned. */
const uprightFrame = (zone: NodeItem): Rect2 => footprintBounds(zone.rotation === 0 ? zone : { ...zone, rotation: 0 })

/** What putting shapes in a zone changed that the operation did not name: the zones around that grew and the shapes that gave way, by id. */
interface MadeRoom {
  grew: Set<ID>
  gave: Set<ID>
}

const noRoomMade = (): MadeRoom => ({ grew: new Set(), gave: new Set() })

/** The one line of an answer that says so, by counts and with no name; null where nothing grew and nothing gave way. */
function madeRoomSaid({ grew, gave }: MadeRoom): string | null {
  const said = [
    ...(grew.size > 0 ? [`${counted(grew.size)} ${grew.size === 1 ? 'zone' : 'zones'} around the zone grew`] : []),
    ...(gave.size > 0 ? [`${counted(gave.size)} ${gave.size === 1 ? 'shape' : 'shapes'} moved out of the way`] : []),
  ]
  return said.length > 0 ? `Made room: ${said.join(' and ')}.` : null
}

const sameFrame = (a: Rect2, b: Rect2): boolean => a.minX === b.minX && a.maxX === b.maxX && a.minZ === b.minZ && a.maxZ === b.maxZ

const lieOnEachOther = (a: Rect2, b: Rect2): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ

/** The connectors of a diagram that have bend points, by the shape that each leaves: one walk of the connectors, told to the budget before it begins. */
function bentBySource(edges: DiagramContent['edges'], told: Count): Map<ID, EdgeItem[]> {
  told(CONNECTOR_WALK_WORK * Object.keys(edges).length)
  const bent = new Map<ID, EdgeItem[]>()
  for (const id in edges) {
    const edge = edges[id]
    if (!edge.waypoints?.length) continue
    const leaving = bent.get(edge.source.nodeId)
    if (leaving) leaving.push(edge)
    else bent.set(edge.source.nodeId, [edge])
  }
  return bent
}

/** The bend points that travel under these moves, asked of the kept connectors that leave a shape that moves alone: each connector is told to the budget before it is asked, and its bend points that travel before they are moved. */
function bendsOfMoved(bent: ReadonlyMap<ID, readonly EdgeItem[]>, moves: ReadonlyMap<ID, Vec2>, told: Count): ReturnType<typeof bendsUnder> {
  const travelling: ReturnType<typeof bendsUnder> = []
  for (const id of moves.keys()) {
    const leaving = bent.get(id)
    if (!leaving) continue
    told(CONNECTOR_WALK_WORK * leaving.length)
    for (const edge of leaving) {
      const travel = bendsThatTravel(edge, moves)
      if (!travel) continue
      told(BEND_MOVED_WORK * travel.points.length)
      travelling.push(travel)
    }
  }
  return travelling
}

/** The connectors with bend points at a shape that moves, from one walk of the connectors: the bend points that travel under these moves, and the connectors that keep theirs. Nothing where no shape moves. */
function bendsAtMoved(edges: DiagramContent['edges'], moves: ReadonlyMap<ID, Vec2>): { travelling: ReturnType<typeof bendsUnder>; kept: EdgeItem[] } {
  const travelling: ReturnType<typeof bendsUnder> = []
  const kept: EdgeItem[] = []
  if (moves.size === 0) return { travelling, kept }
  for (const id in edges) {
    const edge = edges[id]
    if (!edge.waypoints?.length || !(moves.has(edge.source.nodeId) || moves.has(edge.target.nodeId))) continue
    const travel = bendsThatTravel(edge, moves)
    if (travel) travelling.push(travel)
    else kept.push(edge)
  }
  return { travelling, kept }
}

function setFrame(zone: NodeItem, frame: Rect2): void {
  zone.position = { x: (frame.minX + frame.maxX) / 2 + 0, z: (frame.minZ + frame.maxZ) / 2 + 0 }
  zone.size = { ...zone.size, width: frame.maxX - frame.minX, depth: frame.maxZ - frame.minZ }
}

/**
 * The zones around a zone, the nearest first: each is the smallest larger zone of the layer that holds the middle
 * of the one before, the answer of `zoneFinder`. The larger zones are walked once by rising area, those of one
 * area as they come in the drawing, each held against one middle: so many frames are read as there are larger
 * zones, however deep the zone stands. Refused where the shape that is being placed is one of them, and where
 * the zone stands deeper than a layout arranges.
 */
function zonesAround(c: Context, content: DiagramContent, zone: NodeItem, placed: NodeItem): NodeItem[] {
  const area = (one: NodeItem): number => one.size.width * one.size.depth
  const larger = Object.values(content.nodes)
    .filter((one) => one.kind === 'zone' && one.layerId === zone.layerId && area(one) > area(zone) && Number.isFinite(area(one)))
    .sort((a, b) => area(a) - area(b))
  const around: NodeItem[] = []
  let inner = zone
  for (const next of larger) {
    if (!(area(next) > area(inner)) || !pointInFootprint(next, inner.position)) continue
    if (next === placed) c.fail(`"in" ${nameShape(zone)} stands inside ${nameShape(placed)}: a zone cannot be put into a zone that it holds. Take it out first with "in": null.`)
    around.push(next)
    if (around.length >= ZONES_DEEP_AT_MOST) c.fail(`"in" ${nameShape(zone)}: ${new ZonesTooDeep().message} Take zones out of one another first.`)
    inner = next
  }
  return around
}

/**
 * After a zone that stands in other zones grew: each zone around it in turn, the nearest first, once. What stands
 * beside the zone that grew, in the same zone, and began at or beyond an edge that moved goes as far as that edge
 * went, with all that stands in it (the moves of `alignShapes`). Then the zone around moves out the edges that
 * were pushed, and is the zone that grew for the next one. It ends at the first zone that moves no edge, at a
 * turned zone and at a zone that may not change (locked, or on a locked or hidden layer), and tells the budget of arranging of the batch (`told`) what it holds against what. One warning names a
 * zone that reaches out of such a zone, once a batch for the two, and the shapes that may not move on which a zone now lies. Where a zone
 * around would get a frame, or a shape beside a place, that a drawing file cannot hold, the operation is refused.
 * The zone that grew first and what it `holds` go along with no zone that gives way, though the zone now reaches
 * over the edge of one: a shape that was put in the zone lies in it when the operation is over. A shape that gave
 * way gives way once: where its move took it onto a zone that gives way after it, that zone does not carry it.
 * @returns the zones around that grew, and the shapes named in a warning as lying under a zone
 */
function growAround(c: Context, content: DiagramContent, grown: { zone: NodeItem; from: Rect2; to: Rect2; holds: ReadonlySet<ID> }, around: readonly NodeItem[], beside: ReadonlyMap<ID, NodeItem[]>, grid: number, told: Count, room: MadeRoom): { grew: ZoneGrown[]; laidOn: NodeItem[] } {
  const wrong: string[] = []
  const grew: ZoneGrown[] = []
  const laidOn: NodeItem[] = []
  const named = grown.zone
  let bent: Map<ID, EdgeItem[]> | undefined
  // What goes along with no zone that gives way: what the zone named holds, and each shape once it gave way itself.
  const wentAlready = new Set(grown.holds)
  let { zone: inner, from, to } = grown
  for (const outer of around) {
    const stays =
      !zoneUpright(outer)
        ? 'a turned zone, which does not grow: make it larger or turn it back.'
        : isNodeEditable(content, outer)
          ? null
          : 'a zone that may not change (locked, or on a locked or hidden layer), which does not grow: make it larger or unlock it first.'
    if (stays) {
      const corners = [to.minX, to.maxX].flatMap((x) => [to.minZ, to.maxZ].map((z) => ({ x, z })))
      const pair = `${spotIn(c, content, inner.id)} ${outer.id}`
      if (!corners.every((corner) => pointInFootprint(outer, corner)) && !c.reachesOutSaid.has(pair)) {
        c.reachesOutSaid.add(pair)
        wrong.push(`${nameShape(inner)} grew and now reaches out of ${nameShape(outer)}, ${stays}`)
      }
      break
    }
    const by = { x: [to.minX - from.minX, to.maxX - from.maxX], z: [to.minZ - from.minZ, to.maxZ - from.maxZ] }
    const positions: Record<ID, Vec2> = {}
    for (const other of beside.get(outer.id) ?? []) {
      if (other === inner) continue
      const stood = footprintBounds(other)
      const x = (stood.maxX <= from.minX ? by.x[0] : 0) + (stood.minX >= from.maxX ? by.x[1] : 0)
      const z = (stood.maxZ <= from.minZ ? by.z[0] : 0) + (stood.minZ >= from.maxZ ? by.z[1] : 0)
      if (x !== 0 || z !== 0) positions[other.id] = { x: other.position.x + x, z: other.position.z + z }
    }
    let gives = false
    for (const _id in positions) {
      gives = true
      break
    }
    const moves = gives ? planMoves(content, positions, (units) => told(GIVE_WAY_WEIGHT * units), wentAlready) : new Map<ID, Vec2>()
    told(MOVED_SHAPE_WORK * moves.size)
    // The connectors are walked at the first zone that gives way, for all of them: what travels is asked whether a file holds it, then moved.
    const travelling = moves.size > 0 ? bendsOfMoved((bent ??= bentBySource(content.edges, told)), moves, told) : []
    movesAFileHolds(c, content, named, moves, `making room around ${nameShape(inner)}`, travelling)
    applyMoves(content, moves, travelling)
    for (const id of moves.keys()) {
      room.gave.add(id)
      wentAlready.add(id)
    }
    const reach = { ...to }
    const stayed: NodeItem[] = []
    for (const id of Object.keys(positions)) {
      const now = footprintBounds(content.nodes[id])
      const went = moves.get(id)
      if (!went) {
        if (lieOnEachOther(now, to)) stayed.push(content.nodes[id])
        continue
      }
      if (went.x < 0) reach.minX = Math.min(reach.minX, now.minX)
      if (went.x > 0) reach.maxX = Math.max(reach.maxX, now.maxX)
      if (went.z < 0) reach.minZ = Math.min(reach.minZ, now.minZ)
      if (went.z > 0) reach.maxZ = Math.max(reach.maxZ, now.maxZ)
    }
    laidOn.push(...stayed)
    if (stayed.length > 0) wrong.push(`${nameShape(inner)} grew and now lies on ${listed(stayed.map(nameShape))}, which may not move (locked, or on a locked or hidden layer).`)
    const frame = uprightFrame(outer)
    const need = roomAround(frame, reach, grid)
    // Only the edges that were pushed: an edge that a person drew close to a shape stays where it is.
    const next: Rect2 = {
      minX: by.x[0] < 0 ? need.minX : frame.minX,
      maxX: by.x[1] > 0 ? need.maxX : frame.maxX,
      minZ: by.z[0] < 0 ? need.minZ : frame.minZ,
      maxZ: by.z[1] > 0 ? need.maxZ : frame.maxZ,
    }
    if (sameFrame(next, frame)) break
    frameAFileHolds(c, named, outer, next)
    setFrame(outer, next)
    room.grew.add(outer.id)
    grew.push({ zone: outer, from: frame, to: next })
    inner = outer
    from = frame
    to = next
  }
  if (wrong.length > 0) c.warn(wrong.join(' '))
  return { grew, laidOn }
}

/**
 * The first spot of a turned zone that `free` takes for a shape that stands upright: the rows of an upright zone
 * (from the corner under the title, a margin between spots) laid in the axes of the zone itself, each spot one
 * at which the whole shape lies in the zone. Where the margin leaves the shape no room along an axis, the row or
 * the column is the middle of the zone: a zone that holds the shape at all has a spot. A place is written to
 * three decimals, as a drag writes it. Null where no spot is free.
 */
function spotInTurned(zone: NodeItem, shape: { width: number; depth: number }, free: (p: Vec2) => boolean): Vec2 | null {
  const [cos, sin] = [Math.abs(Math.cos(zone.rotation * DEG2RAD)), Math.abs(Math.sin(zone.rotation * DEG2RAD))]
  // How far the shape reaches from its middle along each axis of the zone, and how far its middle may stand from the middle of the zone.
  const reach = { x: (cos * shape.width + sin * shape.depth) / 2, z: (sin * shape.width + cos * shape.depth) / 2 }
  const room = { x: zone.size.width / 2 - reach.x, z: zone.size.depth / 2 - reach.z }
  const first = { x: Math.min(ZONE_PADDING - room.x, 0), z: Math.min(ZONE_PADDING + ZONE_TITLE - room.z, 0) }
  for (let z = first.z; z <= room.z; z += 2 * reach.z + ZONE_PADDING) {
    for (let x = first.x; x <= room.x; x += 2 * reach.x + ZONE_PADDING) {
      const by = rotateLocal(zone, x, z)
      const p = { x: tidy(zone.position.x + by.x), z: tidy(zone.position.z + by.z) }
      if (free(p)) return p
    }
  }
  return null
}

/** What goes with a zone that an operation puts elsewhere: the zone and all that stands in it. Each zone of it tells the budget the shapes of the diagram. */
const standingIn = (content: DiagramContent, zone: NodeItem, budget: Count): ReadonlyMap<ID, Vec2> => planMoves(content, { [zone.id]: { x: zone.position.x + 1, z: zone.position.z } }, budget)

/** Moves what stands in a zone that was put elsewhere as far as the zone went. `into`: the zone it was put in, null where it was taken out of one. */
function takeAlong(c: Context, content: DiagramContent, into: NodeItem | null, node: NodeItem, stood: Vec2, carried: ReadonlyMap<ID, Vec2>, budget: Count): void {
  if (carried.size < 2) return
  const to = node.position
  node.position = stood
  budget(MOVED_SHAPE_WORK * carried.size)
  const moves = new Map([...carried.keys()].map((id) => [id, { x: to.x - stood.x, z: to.z - stood.z }]))
  const travelling = bendsUnder(content.edges, moves)
  movesAFileHolds(c, content, into, moves, 'taking along what stands in the shape', travelling)
  applyMoves(content, moves, travelling)
  node.position = to
}

/** Takes a shape out of the zone it stands in, to the next free spot of its layer. What stands in a zone goes along with it. */
function takeOutOfZone(c: Context, content: DiagramContent, node: NodeItem, grid: number, searched: ReturnType<typeof spotBudget>): void {
  const budget = lineUpBudget(c)
  const stood = { ...node.position }
  const carried = node.kind === 'zone' ? standingIn(content, node, budget) : new Map<ID, Vec2>()
  // Off to one side first, so that the search for a free spot does not count the shape's own place as taken.
  node.position = { x: WORLD, z: WORLD }
  node.position = freeSpot(spotsOfALayer(footprintsOn(content, node.layerId), searched), node, grid, searched)
  takeAlong(c, content, null, node, stood, carried, budget)
}

/**
 * Puts a shape inside a zone: on the zone's layer, at the place given or else in the next free spot inside it
 * (rows from the top-left, under the title, clear of the shapes and the smaller zones that stand there), and
 * widens the zone when the shape does not fit. Where the zone stands in a zone, the zones around it grow with it
 * and what stands beside it inside them gives way (`growAround`): there, what stands wholly beyond an edge of the
 * zone holds no spot. A zone that is put in a zone takes along what stands in it, as a drag does. Being inside is
 * geometry, the rule the app uses when a zone is dragged and the layout uses to keep a zone's shapes together.
 * No size and no place is written that a drawing file cannot hold: the operation is refused instead. The search
 * for a free spot ends: it tells the budget of arranging of the batch each spot that it tries, its rows end where
 * the zone could not grow to them, and a size or a place that is no number is refused before it. `room` takes
 * the zones around that grew and the shapes that gave way, for the answer of the operation. What a zone grew over
 * that no operation put there is noted for the end of the batch.
 */
function placeInZone(c: Context, content: DiagramContent, zone: NodeItem, node: NodeItem, at: Vec2 | null, grid: number, room: MadeRoom): void {
  node.layerId = zone.layerId
  const upright = zoneUpright(zone)
  const frame = upright ? uprightFrame(zone) : footprintBounds(zone)
  if (![frame.minX, frame.maxX, frame.minZ, frame.maxZ].every(Number.isFinite)) c.fail(`"in" ${nameShape(zone)}: a size or a place of it is not a number, ${NOTHING_IS_CHANGED}`)
  const budget = lineUpBudget(c)
  // Who stands in whom is made anew where it is asked, so a zone that this batch added is found. It tells the
  // budget of arranging what it holds against what from the moment the zones around begin to grow.
  let told: Count | undefined
  const finder = (): ((asked: NodeItem) => NodeItem | null) => zoneFinder(content, (units) => told?.(units))
  // A zone of the drawing that is put in a zone may hold the zone named, and takes along what stands in it: for it
  // the zones around and who stands in whom are read at once, before anything moves. For any other shape they are
  // read only where the zone named must grow: where nothing grows, nothing around is walked.
  const zoneOfDrawing = node.kind === 'zone' && content.nodes[node.id] === node
  let around = zoneOfDrawing ? zonesAround(c, content, zone, node) : undefined
  let standsIn = zoneOfDrawing ? finder() : undefined
  const carried = zoneOfDrawing ? standingIn(content, node, budget) : new Map<ID, Vec2>()
  const stood = { ...node.position }
  const own = footprintBounds({ ...node, position: { x: 0, z: 0 } })
  const width = own.maxX - own.minX
  const depth = own.maxZ - own.minZ
  if (!Number.isFinite(width) || !Number.isFinite(depth)) c.fail(`"in" ${nameShape(zone)}: a size of the shape is not a number, ${NOTHING_IS_CHANGED}`)
  const noSpot = (): string => `"in" ${nameShape(zone)}: the next free spot in it lies outside what a position may be (${-WORLD} to ${WORLD}), ${NOTHING_IS_CHANGED}`
  // A turned zone does not grow: a shape lies in it only where its whole frame does, to a millionth.
  const turned = `"in" ${nameShape(zone)}: the zone is turned and does not grow`
  const half = { x: width / 2 - 1e-6, z: depth / 2 - 1e-6 }
  const liesInZone = (p: Vec2): boolean => upright || [-half.x, half.x].every((x) => [-half.z, half.z].every((z) => pointInFootprint(zone, { x: p.x + x, z: p.z + z })))
  if (at) {
    if (!liesInZone(at)) c.fail(`${turned}, and at that position the shape would not lie in it: give a position inside it, make the zone larger or turn it back, ${NOTHING_IS_CHANGED}`)
    node.position = at
  } else {
    // What a spot is held against: the shapes of the layer, but for the larger zones that hold the middle of the
    // zone named. Where there is such a zone the zone named stands in a zone, and only what lies on it counts.
    const area = zone.size.width * zone.size.depth
    let inAZone = around !== undefined && around.length > 0
    const stand: Rect2[] = []
    for (const n of Object.values(content.nodes)) {
      if (n === node || n === zone || carried.has(n.id) || n.layerId !== zone.layerId) continue
      if (n.kind === 'zone' && n.size.width * n.size.depth > area && pointInFootprint(n, zone.position)) inAZone = true
      else stand.push(footprintBounds(n))
    }
    const taken = inAZone ? stand.filter((stands) => lieOnEachOther(stands, frame)) : stand
    const margin = 20
    const clear = (p: Vec2): boolean => {
      const r: Rect2 = { minX: p.x - width / 2, maxX: p.x + width / 2, minZ: p.z - depth / 2, maxZ: p.z + depth / 2 }
      return !taken.some((t) => r.minX < t.maxX + margin && r.maxX + margin > t.minX && r.minZ < t.maxZ + margin && r.maxZ + margin > t.minZ)
    }
    const stepX = ceilTo(width + ZONE_PADDING, grid)
    const stepZ = ceilTo(depth + ZONE_PADDING, grid)
    const origin = { x: ceilTo(frame.minX + ZONE_PADDING + width / 2, grid), z: ceilTo(frame.minZ + ZONE_PADDING + ZONE_TITLE + depth / 2, grid) }
    const columns = Math.max(1, Math.floor((frame.maxX - frame.minX - ZONE_PADDING) / stepX))
    const tried = lineUpBudget(c, () => `"in" ${nameShape(zone)}: looking for a free spot in it asks for more arranging than one batch may do. Give the shape a "position".`)
    if (upright) {
      search: for (let row = 0; ; row++) {
        const z = origin.z + row * stepZ
        // A row holds no spot where the zone could not grow to it.
        frameAFileHolds(c, zone, zone, { ...frame, maxZ: Math.max(frame.maxZ, ceilTo(z + depth / 2 + ZONE_PADDING, grid)) })
        if (z > WORLD) c.fail(noSpot())
        for (let column = 0; column < columns; column++) {
          tried(1)
          const p = { x: origin.x + column * stepX, z }
          if (!clear(p)) continue
          node.position = p
          break search
        }
      }
    } else {
      const free = (p: Vec2): boolean => (tried(1), clear(p) && liesInZone(p))
      // Where the rows of its own axes hold no spot: the rows of the frame around it, on the grid, as far as they lie in that frame.
      const spotOfFrame = (): Vec2 | null => {
        for (let row = 0; ; row++) {
          const z = origin.z + row * stepZ
          if (z + depth / 2 > frame.maxZ + 1e-6) return null
          for (let column = 0; column < columns; column++) {
            const p = { x: origin.x + column * stepX, z }
            if (free(p)) return p
          }
        }
      }
      const spot = spotInTurned(zone, { width, depth }, free) ?? spotOfFrame()
      if (!spot) c.fail(`${turned}, and no free spot of its rows holds the shape whole: give the shape a "position" inside it, make the zone larger or turn it back, ${NOTHING_IS_CHANGED}`)
      node.position = spot
    }
  }
  if (outsideAPlace(node.position)) c.fail(noSpot())
  takeAlong(c, content, zone, node, stood, carried, budget)
  // Room for the shape, with the zone's margin around it. A turned zone is left alone: its outline is not a rectangle on the grid.
  if (!upright) return
  const need = roomAround(frame, { minX: node.position.x - width / 2, maxX: node.position.x + width / 2, minZ: node.position.z - depth / 2, maxZ: node.position.z + depth / 2 }, grid)
  if (sameFrame(need, frame)) return
  frameAFileHolds(c, zone, zone, need)
  around ??= zonesAround(c, content, zone, node)
  const grown: ZoneGrown = { zone, from: frame, to: need }
  const along = (id: ID): boolean => id === node.id || carried.has(id)
  if (around.length === 0) {
    setFrame(zone, need)
    noteGrownOver(c.grownOver, content, [grown], along)
    return
  }
  standsIn ??= finder()
  // Which shapes stand directly in each zone around: one walk, asked before an edge moves. The shape that is placed
  // is none of them, and a shape whose middle lies in the zone named stands in it or deeper: it is not asked. Nor
  // is the zone named or a zone around it: each grows in its turn and gives way to none.
  told = budget
  const nodes = Object.values(content.nodes)
  told(nodes.length)
  const beside = new Map<ID, NodeItem[]>(around.map((outer) => [outer.id, []]))
  const grows = new Set<NodeItem>([zone, ...around])
  // What the zone named holds before it grows, by the rule of what a zone carries: with the shape that is placed
  // and what that takes along, it stays with the zone named whatever gives way.
  const holds = new Set<ID>([zone.id, node.id, ...carried.keys()])
  const areaOfZone = zone.size.width * zone.size.depth
  for (const other of nodes) {
    if (other.layerId === zone.layerId && other.size.width * other.size.depth < areaOfZone && pointInFootprint(zone, other.position)) holds.add(other.id)
    if (other === node || grows.has(other) || carried.has(other.id) || (other.kind !== 'zone' && pointInFootprint(zone, other.position))) continue
    beside.get(standsIn(other)?.id ?? '')?.push(other)
  }
  setFrame(zone, need)
  const { grew, laidOn } = growAround(c, content, { ...grown, holds }, around, beside, grid, told, room)
  told(nodes.length * grew.length)
  const named = new Set(laidOn.map(({ id }) => id))
  noteGrownOver(c.grownOver, content, [grown, ...grew], (id) => along(id) || room.gave.has(id) || named.has(id))
}

/* --------------------------------------------------------------------- ops */

type Handler = (c: Context, f: Fields, scope: Scope) => OpResult

/**
 * The words by which an operation is asked for a shape's or a connector's explanation where it takes none (a
 * rule's "set", the run properties, another word for it): the refusal names the field and the operations that
 * take it, since its list of fields alone sent the words into a fact,
 * which no card shows, and nobody could tell what had been edited.
 */
const EXPLANATION_IS_A_FIELD = 'On a shape or a connector, the words its card shows are its "explanation": a field of updateShape (one shape, or several that then share it), updateConnector, addShape and connect, at the top of the operation; null takes it off. Facts and notes show on no card.'
/**
 * The words by which words about a shape are asked for, none of them a field of any operation but the first,
 * which is one where it is taken. Not "text", "caption", "title" or "about": those mean other things.
 */
const WORDS_FOR_AN_EXPLANATION = ['explanation', 'explainedBy', 'explain', 'description', 'desc', 'comment', 'comments', 'tooltip', 'note', 'notes', 'summary', 'details', 'info', 'annotation', 'remark', 'remarks', 'documentation']
/** The colour of a shape and that of a connector go by two names, and "color" is the one of them that is guessed for both. */
const COLOUR_BY_ITS_NAME = 'The colour of a shape is "fill", that of a connector "color".'
/** And "phases" is no field of any operation: the phases of a drawing are made one by one, by an operation of their own. Nor is "pictures". */
const ROADS: Roads = { ...Object.fromEntries(WORDS_FOR_AN_EXPLANATION.map((word) => [word, EXPLANATION_IS_A_FIELD])), phases: PHASES_BY_SET_PHASE, pictures: PICTURES_BY_ADDING, color: COLOUR_BY_ITS_NAME, 'parts.color': 'In a part it is "colour".' }
/** A connector has its "color", in its style: the refusal says that place. */
const { color: _ofAShape, ...LINE_ROADS } = ROADS
/** The font of a whole drawing is a word of a brand. */
const SETTINGS_ROADS: Roads = { ...ROADS, font: FONT_IS_OF_A_BRAND }
/** At the top of setScenario "notes" means a step's, which that operation takes one level down: the road is to the step, not to a shape's card. */
const SCENARIO_ROADS: Roads = {
  ...ROADS,
  notes: 'In a scenario, "notes" belong to a step, for whoever presents: give them in "steps", like "steps": [{ "say": "…", "notes": "…" }], or for one step in "setStep", like "setStep": { "step": "st4", "notes": "…" }. What the scenario is about is its "about".',
}
/** True for a fact's name that is one of those words: such a fact is kept, and whoever wrote it most likely meant the card. */
const meantForACard = (fact: string): boolean => WORDS_FOR_AN_EXPLANATION.some((word) => word.toLowerCase() === fact.trim().toLowerCase())

/** A shape or a connector that an operation explains: its id, the explanation it shows now, and its name for a sentence, made where it is said. */
interface Explained {
  id: ID
  shows: Explanation | undefined
  name: () => string
}

function explainedNow(c: Context, scope: Scope, nodes: readonly ID[], edges: readonly ID[]): Explained[] {
  const { content } = scope
  return [
    ...nodes.map((id) => ({ id, shows: explanationOf(c.doc, content.nodes[id].explainedBy), name: () => nameShape(content.nodes[id]) })),
    ...edges.map((id) => ({ id, shows: explanationOf(c.doc, content.edges[id].explainedBy), name: () => nameConnector(content, content.edges[id]) })),
  ]
}

/** A question about an explanation, asked once for each one however many shapes and connectors show it: "shapes": "all" may name thousands that share one. */
function oncePerExplanation(ask: (shown: Explanation) => boolean): (shown: Explanation) => boolean {
  const answers = new Map<ID, boolean>()
  return (shown) => {
    const known = answers.get(shown.id)
    if (known !== undefined) return known
    const answer = ask(shown)
    answers.set(shown.id, answer)
    return answer
  }
}

/** Said where a batch would leave or write more explanations than a drawing holds. */
const SHARE_ONE_EXPLANATION = 'Name the shapes that say the same in one updateShape ("shapes": [ … ]): they then share one explanation.'

/** As many shapes and connectors as a sentence about their explanations names; the rest is counted. */
const EXPLAINED_BY_NAME = 3

/** "2 shapes", "1 connector", "2 shapes and 1 connector". */
function shapesAndConnectors(shapes: number, connectors: number): string {
  const said = [...(shapes > 0 ? [shapes === 1 ? '1 shape' : `${shapes} shapes`] : []), ...(connectors > 0 ? [connectors === 1 ? '1 connector' : `${connectors} connectors`] : [])]
  return said.join(' and ')
}

/** What `heldByHandAlone` asks for, as the answers of the field "explanation" name it. */
const BY_HAND_ALONE = 'a link, a picture or a video'

/**
 * Reads the field "explanation" and returns what it does to shapes and connectors of the operation's diagram,
 * or null when it was not written: ONE explanation, shown by all of them, or with null none. What the reader
 * left out or read another way is a warning of the operation.
 *
 * An explanation that holds a link, a picture or a video is a person's own, and no operation can write those
 * back. So words are refused where they would replace one, also where this batch took it off first; null takes
 * one off and the answer says what went with it. Words in the place of other plain words are a warning with the
 * count, also where a null of this batch took those off first: the chat's line would say "Explained 2 shapes"
 * of a first explanation and of a replaced one alike.
 */
function readExplained(c: Context, f: Fields, scope: Scope): ((nodes: readonly ID[], edges: readonly ID[]) => void) | null {
  const field = `"${f.path('explanation')}"`
  // Counted before the words are read: reading them is the work, and a batch is held to what a drawing holds.
  if (f.peek('explanation') !== undefined) {
    c.written.explanations += 1
    if (c.written.explanations > LIMITS.explanations) c.fail(`${field}: this batch has written ${counted(LIMITS.explanations)} explanations already, as many as a drawing holds: it writes no more. ${SHARE_ONE_EXPLANATION}`)
  }
  const asked = explanationField(f, c.fail)
  if (asked === undefined) return null
  for (const note of asked?.notes ?? []) c.warn(`${field}: ${note}`)
  return (nodes, edges) => {
    const items = explainedNow(c, scope, nodes, edges)
    /** The items that showed, before this operation, an explanation of which `test` is true: what one shows now, or what this batch took off it. */
    const showed = (test: (shown: Explanation) => boolean): Explained[] =>
      items.filter((item) => {
        const before = item.shows ?? (asked === null ? undefined : c.unexplained.get(spotOf(scope.diagramId, item.id)))
        return before !== undefined && test(before)
      })
    const byHand = showed(oncePerExplanation((shown) => heldByHandAlone(shown.blocks)))
    const named = (): string => listed(byHand.slice(0, EXPLAINED_BY_NAME).map((item) => item.name()), EXPLAINED_BY_NAME, byHand.length)
    if (asked === null) {
      if (byHand.length > 0) c.warn(`${field}: took off an explanation that held ${BY_HAND_ALONE}, which an operation cannot write back: ${named()}.`)
      for (const item of items) {
        const spot = spotOf(scope.diagramId, item.id)
        if (item.shows !== undefined && !c.unexplained.has(spot)) c.unexplained.set(spot, item.shows)
      }
      explainItems(c.doc, scope.content, nodes, edges, null)
      return
    }
    if (byHand.length > 0) {
      c.fail(`${field} would replace an explanation that holds ${BY_HAND_ALONE}, which an operation cannot write: ${named()}. Leave ${byHand.length === 1 ? 'it' : 'them'} out of this operation: a person changes such an explanation by hand, with "${EXPLAIN_TITLES.edit}".`)
    }
    const written = { id: c.ids.make('x'), blocks: asked.blocks }
    // Words that stand on under what is written beside them are not replaced.
    const kept = (shown: Explanation): boolean => sameWords(shown, { ...written, blocks: written.blocks.slice(0, shown.blocks.length) })
    const replaced = new Set(showed(oncePerExplanation((shown) => !kept(shown))).map((item) => item.id))
    explainItems(c.doc, scope.content, nodes, edges, written)
    if (replaced.size === 0) return
    const what = shapesAndConnectors(nodes.filter((id) => replaced.has(id)).length, edges.filter((id) => replaced.has(id)).length)
    c.warn(`${field}: replaced the explanation of ${what}: ${replaced.size === 1 ? 'it no longer shows the words it' : 'they no longer show the words they'} showed before.`)
  }
}

function uniqueLayerName(c: Context, scope: Scope, name: string, except?: Layer): void {
  const clash = scope.content.layers.find((l) => l !== except && normal(l.name) === normal(name))
  if (clash) c.fail(`a layer named ${show(clash.name)} already exists (${clash.id}). Layer names are unique, so that ops can refer to a layer by name.`)
}

/** The name of a layer that is added with none of its own: "Layer" and the first number that no layer of the stack has. */
function nextLayerName(layers: readonly Layer[]): string {
  for (let n = layers.length + 1; ; n++) {
    const name = `Layer ${n}`
    if (!layers.some((l) => normal(l.name) === normal(name))) return name
  }
}

/** "sheetTint" as it is written, null as 0; undefined where the field is absent. */
function sheetTintAsked(f: Fields): number | undefined {
  return f.isNull('sheetTint') ? SHEET_TINT_BOUNDS.least : f.number('sheetTint', SHEET_TINT_BOUNDS.least, SHEET_TINT_BOUNDS.most)
}

/** Lets the sheet of a layer wear that much more of its colour, and says so where that sheet has no surface to show it on. */
function wearTint(c: Context, layer: Layer, tint: number | undefined): void {
  if (tint === undefined) return
  keepSheetTint(layer, tint)
  const mark = sheetMark(layer)
  if (sheetTintOf(layer) === 0 || (mark !== null && !layer.outlineOnly)) return
  c.warn(`"sheetTint" shows on a solid sheet alone, and the sheet of layer ${show(layer.name)} is ${mark ?? 'see-through'}: updateLayer with "solid" makes it solid.`)
}

const addLayer: Handler = (c, f, scope) => {
  const layers = scope.content.layers
  const written = f.text('name', { max: NAME_MAX, empty: false, kept: 'name' })
  const where = f.oneOf('where', ['above', 'below'] as const) ?? 'above'
  const relativeTo = f.peek('relativeTo')
  const color = f.color('color', { names: PALETTE })
  const visible = f.boolean('visible')
  const locked = f.boolean('locked')
  const sheetTint = sheetTintAsked(f)
  if (layers.length >= MAX_LAYERS) c.fail(`a diagram holds ${MAX_LAYERS} layers at most.`)
  const name = written?.replace(/\s+/g, ' ').trim() ?? nextLayerName(layers)
  if (written !== undefined) uniqueLayerName(c, scope, name)
  const anchor = relativeTo === undefined ? (where === 'above' ? layers.length - 1 : 0) : layers.indexOf(resolveLayer(c, scope, relativeTo, 'relativeTo'))
  const id = idFor(c, f, scope, 'l')
  f.finish()
  const layer = layerIntoBrand(createLayer(name, layers.length, id), c.doc.settings)
  if (color !== undefined) layer.color = color
  if (visible !== undefined) layer.visible = visible
  if (locked !== undefined) layer.locked = locked
  wearTint(c, layer, sheetTint)
  addLayerAt(layers, where === 'above' ? anchor + 1 : anchor, layer)
  c.layersAdded.set(spotOf(scope.diagramId, id), c.index)
  return { op: 'addLayer', id }
}

const updateLayer: Handler = (c, f, scope) => {
  const layers = scope.content.layers
  const layer = resolveLayer(c, scope, f.peek('layer'), 'layer')
  const name = f.text('name', { max: NAME_MAX, empty: false, kept: 'name' })?.replace(/\s+/g, ' ').trim()
  const color = f.color('color', { names: PALETTE })
  const visible = f.boolean('visible')
  const locked = f.boolean('locked')
  const index = f.integer('index', 0, layers.length - 1)
  const ground = f.boolean('ground')
  const solid = f.number('solid', 0, 1)
  const outlineOnly = f.boolean('outlineOnly')
  const by = f.inside('moveBy', (step) => pointRead(step, LAYER_STEP_AT_MOST))
  const sheetShapeOff = f.isNull('sheetShape')
  const sheetShape = f.oneOf('sheetShape', SHEET_SHAPES)
  const sheetOff = f.isNull('sheet')
  const sheet = f.inside('sheet', (box) => sheetAsked(c, box))
  const sheetGlow = f.isNull('sheetGlow') ? 0 : f.number('sheetGlow', GLOW_BOUNDS.least, GLOW_BOUNDS.most)
  const sheetTint = sheetTintAsked(f)
  f.finish()
  if (sheetGlow !== undefined && sheetGlowTooFaint(sheetGlow)) c.fail(`"sheetGlow" is too faint to show: a glowing edge shows from over ${HALO_GONE}. Send a larger number, or 0 to take it off.`)
  if (by && by.x === undefined && by.z === undefined) c.fail(`"moveBy" needs "x" or "z": how far the layer goes across its plane, in units of the drawing, like ${MOVE_BY_EXAMPLE}.`)
  if (ground === false) c.fail('"ground" can only be true: to move the ground, make another layer the ground layer.')
  if (outlineOnly && solid) c.fail('"outlineOnly" and "solid" cannot both be set: a sheet that is outline only has no surface, so it keeps no number. Send one of the two.')
  if (name !== undefined) {
    uniqueLayerName(c, scope, name, layer)
    layer.name = name
  }
  if (color !== undefined) layer.color = color
  const stood = { locked: layer.locked, visible: layer.visible }
  if (visible !== undefined) layer.visible = visible
  if (locked !== undefined) layer.locked = locked
  // A see-through sheet keeps no number (`Layer.solid`), so a layer made see-through again is as it was. A number
  // (a 0 too: the see-through sheet) takes the place of "outline only", and "outline only" the place of a number:
  // a layer keeps one of the two at the most (`keepSheet`). Told only that it is not outline only, it keeps its number.
  if (solid !== undefined || outlineOnly !== undefined) keepSheet(layer, outlineOnly ? { outlineOnly } : { solid: solid ?? layer.solid })
  if (index !== undefined) {
    moveLayerAt(layers, layers.indexOf(layer), index)
  }
  if (ground) scope.content.groundLayerId = layer.id
  c.layersUpdated.add(spotOf(scope.diagramId, layer.id))
  // A layer that is moved may be laid into the list anew: its sheet is written to the layer that the list holds.
  const inList = layers.find((one) => one.id === layer.id) ?? layer
  if (sheetShape !== undefined || sheetShapeOff) keepSheetShape(inList, sheetShape)
  if (sheet || sheetOff) sheetSized(c, scope.content, inList, sheet ?? null)
  if (sheetGlow !== undefined) keepSheetGlow(inList, sheetGlow)
  wearTint(c, inList, sheetTint)
  const result: OpResult = { op: 'updateLayer', id: layer.id }
  return by ? { ...result, ...layerMovedBy(c, scope.content, inList, { x: by.x ?? 0, z: by.z ?? 0 }, stood) } : result
}

/** The longest step of "moveBy" along one axis: from one end of the world to the other. */
const LAYER_STEP_AT_MOST = 2 * WORLD
const MOVE_BY_EXAMPLE = '{ "x": 40, "z": -20 }'

/**
 * Where no browser says how a sheet fits, each sheet fits the shapes of its own layer, as in a picture that the
 * server makes: a layer with no shape that keeps no box is moved by that sheet.
 */
const SHEETS_FIT_OWN_SHAPES = true

/** "sheet" as it is written: the four numbers of a box, each within what a file can say. Undefined where the field is absent. */
function sheetAsked(c: Context, sheet: Fields): SheetBox {
  const [x, z] = [sheet.number('x', -WORLD, WORLD), sheet.number('z', -WORLD, WORLD)]
  const [width, depth] = [sheet.number('width', 1, EXTENT), sheet.number('depth', 1, EXTENT)]
  sheet.finish()
  if (x === undefined || z === undefined || width === undefined || depth === undefined) {
    return c.fail(`"sheet" needs "x", "z", "width" and "depth" together, the middle of the sheet and its size, like ${SHEET_EXAMPLE}; null gives the sheet the size that is worked out from its shapes.`)
  }
  return { x, z, width, depth }
}

const SHEET_EXAMPLE = sheetBoxWritten({ x: 0, z: 0, width: 400, depth: 300 })

/** The sheet that the model draws for a layer that keeps that box, in the outline that the layer has. */
function sheetDrawnFor(c: Context, content: DiagramContent, layer: Layer, box: SheetBox): Rect2 {
  const kept = { ...layer }
  keepSheetBox(kept, box)
  return sheetDrawnOf(kept, box, { nodes: content.nodes, settings: c.doc.settings })
}

/** Whether the model draws the sheet of a layer that keeps that box as the box itself, to the last digit of its four sides. */
function sheetDrawnAsKept(c: Context, content: DiagramContent, layer: Layer, box: SheetBox): boolean {
  const [asked, drawn] = [sheetBoxRect(box), sheetDrawnFor(c, content, layer, box)]
  return drawn.minX === asked.minX && drawn.maxX === asked.maxX && drawn.minZ === asked.minZ && drawn.maxZ === asked.maxZ
}

/**
 * `updateLayer` with "sheet": the layer keeps that box of its sheet, or none (null). The sheet of a locked layer
 * is sized by no way, as under a hand. A box is taken where the model draws the sheet as the box itself: the
 * sheet then holds every shape of its layer with the margin of a kept sheet, inside the outline of the layer.
 * A box that the model would draw larger is refused with a box that holds those shapes and is taken.
 * Each box tells the budget of arranging of its batch what a move of the layer tells it (`LAYER_MOVE_READINGS`):
 * a box costs about what a move costs, so a batch of boxes is stopped where a batch of moves is.
 */
function sheetSized(c: Context, content: DiagramContent, layer: Layer, box: SheetBox | null): void {
  if (layer.locked) c.fail(`layer ${nameLayer(layer)} is locked, so "sheet" cannot size its sheet: unlock it in this operation or before it with { "op": "updateLayer", "layer": ${JSON.stringify(layer.id)}, "locked": false }.`)
  if (box) {
    tellSankeyWork(c, content, LAYER_MOVE_READINGS)
    if (!sheetDrawnAsKept(c, content, layer, box)) c.fail(sheetLeavesOut(c, content, layer))
  }
  keepSheetBox(layer, box)
}

/**
 * A box that holds the shapes of a layer and that `sheetSized` takes as it is written: the sheet that the model
 * draws around those shapes, or that sheet with one more margin on every side. A box is said by its middle and
 * its size, and so said the model's own sheet does not always reckon back to the lines of the grid that it lies
 * on (a grid of 13.37): a side that comes out a last digit inside its line is drawn a step further out. The
 * roomier box lies clear of every line that a shape holds. Undefined where no such box is one that a file can say.
 */
function sheetBoxTaken(c: Context, content: DiagramContent, layer: Layer): SheetBox | undefined {
  const shapes = footprintUnion(Object.values(content.nodes).filter((node) => node.layerId === layer.id))
  if (!shapes) return undefined
  // A box of no size in the middle of the shapes: the model grows it to a sheet that holds them.
  const own = rectSheetBox(sheetDrawnFor(c, content, layer, { x: (shapes.minX + shapes.maxX) / 2, z: (shapes.minZ + shapes.maxZ) / 2, width: 0, depth: 0 }))
  const margin = keptSheetMargin(c.doc.settings.gridSize)
  const roomier = { ...own, width: own.width + 2 * margin, depth: own.depth + 2 * margin }
  const kept = (box: SheetBox): boolean => box.width <= EXTENT && box.depth <= EXTENT && Math.abs(box.x) <= WORLD && Math.abs(box.z) <= WORLD
  return [own, roomier].find((box) => kept(box) && sheetDrawnAsKept(c, content, layer, box))
}

/** The refusal of a box that leaves a shape of the layer out: a box that holds them and is taken, or that no box which a file can say does. */
function sheetLeavesOut(c: Context, content: DiagramContent, layer: Layer): string {
  const outline = sheetShapeOf(layer)
  const leaves = `"sheet" would leave a shape of layer ${nameLayer(layer)} outside its sheet, or nearer to its rim than ${keptSheetMargin(c.doc.settings.gridSize)}`
  const taken = sheetBoxTaken(c, content, layer)
  if (!taken) {
    return `${leaves}: its shapes lie further apart, or further out, than a sheet can be kept (a side of ${EXTENT} at the most, its middle within ${WORLD}), so bring them closer together or leave the size to be worked out.`
  }
  return `${leaves}: a box that holds them all${outline === 'square' ? '' : ` in a ${outline} sheet`} and is taken when it is sent is ${sheetBoxWritten(taken)}.`
}

/**
 * `updateLayer` with "moveBy": the layer moved across its plane as a drag of its name moves it, by the model's
 * one move (`moveLayer`). What holds a layer under a hand holds it here, each said with the operation that
 * frees it, or with what to send where this operation itself holds the layer (`stood`: the layer before the
 * operation's other fields); and where a hand's drag stops at the end of the world, the operation is refused
 * whole, with how far the layer can go. Each move tells the budget of arranging of its batch before it reads
 * the diagram (`LAYER_MOVE_READINGS`).
 */
function layerMovedBy(c: Context, content: DiagramContent, layer: Layer, by: Vec2, stood: Pick<Layer, 'locked' | 'visible'>): Pick<OpResult, 'movedBy' | 'moved' | 'stayed' | 'say'> {
  tellSankeyWork(c, content, LAYER_MOVE_READINGS)
  const drawing = { layers: content.layers, nodes: content.nodes, edges: content.edges, settings: c.doc.settings }
  const way = (fields: string): string => `{ "op": "updateLayer", "layer": ${JSON.stringify(layer.id)}, ${fields} }`
  const heldHere = (field: string, verb: string): string => `this operation ${verb}s layer ${nameLayer(layer)}, so its "moveBy" cannot move it: send the move without "${field}", and ${verb} the layer in an operation after it.`
  const held = layerHeldBy(drawing, layer.id)
  if (held === 'locked') c.fail(stood.locked ? `layer ${nameLayer(layer)} is locked, so "moveBy" cannot move it: unlock it in this operation or before it with ${way('"locked": false')}.` : heldHere('locked', 'lock'))
  if (held === 'hidden') c.fail(stood.visible ? heldHere('visible', 'hide') : `layer ${nameLayer(layer)} is hidden, so "moveBy" cannot move it: show it in this operation or before it with ${way('"visible": true')}.`)
  if (held === 'shapesLocked') c.fail(`every shape of layer ${nameLayer(layer)} is locked, so "moveBy" has nothing to move: unlock one with { "op": "updateShape", "shape": "<its id>", "locked": false }.`)
  const [asked, reach] = [layerStep(by), layerMoveReach(drawing, layer.id, by, SHEETS_FIT_OWN_SHAPES)]
  if (reach.x !== asked.x || reach.z !== asked.z) {
    c.fail(`"moveBy" would take layer ${nameLayer(layer)} past the end of the world, where no place may be further than ${WORLD} from the middle: of that distance the layer can go ${reach.x} along x and ${reach.z} along z.`)
  }
  const { goes, stayed } = layerMoveSet(drawing, layer.id)
  const movedBy = { ...moveLayer(drawing, layer.id, by, SHEETS_FIT_OWN_SHAPES) }
  const locked = stayed > 0 ? { stayed } : {}
  if (movedBy.x === 0 && movedBy.z === 0) return { movedBy, moved: 0, ...locked, say: `Layer ${nameLayer(layer)} stays where it is: that distance is less than a thousandth of a unit.` }
  const laidAgain = sankeysNotWhole(c, content, goes)
  // The bars that are laid again do not go by `movedBy`: "moved" counts the shapes that did.
  const moved = goes.length - laidAgain.bars
  const went = `Moved layer ${nameLayer(layer)} by ${movedBy.x},${movedBy.z}`
  const withShapes = moved === 0 ? 'with none of its shapes' : `with ${counted(moved)} ${moved === 1 ? 'shape' : 'shapes'}`
  const said = [
    goes.length + stayed === 0 ? `${went}: it has no shape, so its sheet moved and keeps its place and size now.` : `${went} ${withShapes}.`,
    ...(stayed > 0 ? [`${stayedSays(stayed)}.`] : []),
    ...(laidAgain.ids.length > 0 ? [barsLaidAgain(laidAgain.ids)] : []),
  ]
  return { movedBy, moved, ...locked, say: said.join(' ') }
}

/**
 * What one "moveBy", and one box of "sheet", tells the budget of arranging of its batch, in readings of the
 * shapes and the connectors of its diagram (`tellSankeyWork`): a move reads them all several times, whichever
 * layer it moves. On the largest drawing that a file holds (20,000 shapes and 40,000 connectors) a batch is
 * carried out for 33 moves and refused at the 34th; 10,000 moves on a drawing of 200 shapes and connectors are
 * carried out.
 */
const LAYER_MOVE_READINGS = 5

/** The most Sankeys that the answer of a move names one by one. */
const SANKEYS_NAMED_AT_MOST = 3

/** One sentence for the Sankeys whose bars a move did not carry: the first few by their ids, then how many more. */
function barsLaidAgain(ids: readonly ID[]): string {
  const [has, its, says] = ids.length === 1 ? ['has', 'its', 'its layout says'] : ['have', 'their', 'their layouts say']
  return `${showSome(ids, sankeyNamed, SANKEYS_NAMED_AT_MOST)} ${has} bars that did not move with the layer, so ${its} bars were laid again as ${says}.`
}

/**
 * The Sankeys with a bar among the shapes that a move takes and a bar that it leaves, and how many of the
 * shapes that the move takes are their bars: such a Sankey is not carried, and the end of the batch lays its
 * bars again.
 */
function sankeysNotWhole(c: Context, content: DiagramContent, goes: readonly ID[]): { ids: ID[]; bars: number } {
  if (sankeysHeld(content) === 0) return { ids: [], bars: 0 }
  const moved = new Set(goes)
  const touched = new Set(barsAmong(c, content, goes.map((id) => content.nodes[id])).map((bar) => bar.sankey))
  const sankeyOf = c.barsSought.get(content)?.sankeyOf ?? new Map<ID, ID>()
  const split = new Set<ID>()
  for (const [bar, sankey] of sankeyOf) if (touched.has(sankey) && !moved.has(bar)) split.add(sankey)
  return { ids: [...split], bars: goes.filter((id) => split.has(sankeyOf.get(id) ?? '')).length }
}

/** The document's own AI factory part, whole, made the first time something is put in it. */
function ownFactory(c: Context): FactoryDoc {
  if (!c.doc.factory) c.doc.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  const own = c.doc.factory
  if (!Array.isArray(own.scenarios)) own.scenarios = []
  if (!Array.isArray(own.kinds)) own.kinds = []
  if (!Array.isArray(own.kept)) own.kept = []
  if (!isRecord(own.office)) own.office = { ...DEFAULT_FACTORY_DOC.office }
  for (const scenario of own.scenarios) {
    if (!Array.isArray(scenario.starts)) scenario.starts = []
    if (!Array.isArray(scenario.steps)) scenario.steps = []
    if (!Array.isArray(scenario.changes)) scenario.changes = []
    if (!Array.isArray(scenario.expects)) scenario.expects = []
  }
  return own
}

/**
 * Scenarios point at the drawing, so what an operation removes from it goes out of them in the same batch, as
 * in the app: hops, starts, changes and expectations that named it go; a step that loses its last hop keeps its
 * caption. A document that has no scenarios is left as it is.
 */
function forgetInScenarios(c: Context, diagram: ID | null, nodes: Iterable<ID>, edges: Iterable<ID>): void {
  const scenarios = c.doc.factory?.scenarios
  if (!Array.isArray(scenarios) || scenarios.length === 0) return
  c.doc.factory = withoutRefs(ownFactory(c), { nodes: new Set(nodes), edges: new Set(edges), diagram })
}

/** Takes shapes out of their diagram with what cannot stand without them: their connectors and their loops, which it answers (the loops only where one went). */
function dropShapes(c: Context, scope: Scope, ids: ReadonlySet<ID>): Pick<OpResult, 'removedConnectors' | 'removedLoops'> {
  const { content } = scope
  const removedConnectors: ID[] = []
  const removedLoops = homeLoopsOf(content)
    .filter((loop) => ids.has(loop.home) || ids.has(loop.end))
    .map((loop) => loop.id)
  dropHomeLoops(content, removedLoops)
  for (const id of ids) delete content.nodes[id]
  for (const edge of Object.values(content.edges)) {
    if (!ids.has(edge.source.nodeId) && !ids.has(edge.target.nodeId)) continue
    delete content.edges[edge.id]
    removedConnectors.push(edge.id)
  }
  forgetInScenarios(c, scope.diagramId, ids, removedConnectors)
  return removedLoops.length > 0 ? { removedConnectors, removedLoops } : { removedConnectors }
}

const removeLayer: Handler = (c, f, scope) => {
  const layers = scope.content.layers
  const layer = resolveLayer(c, scope, f.peek('layer'), 'layer')
  f.finish()
  if (layers.length <= 1) c.fail(`${nameLayer(layer)} is the only layer of ${scope.where}, and a diagram needs one. Remove its shapes instead.`)
  const removedShapes = Object.values(scope.content.nodes)
    .filter((n) => n.layerId === layer.id)
    .map((n) => n.id)
  const went = dropShapes(c, scope, new Set(removedShapes))
  const index = layers.indexOf(layer)
  takeLayerAt(layers, index)
  if (scope.content.groundLayerId === layer.id) scope.content.groundLayerId = layers[Math.min(index, layers.length - 1)].id
  return { op: 'removeLayer', id: layer.id, removedShapes, ...went, ...letGoOfWays(c.doc) }
}

const MERGE_LAYERS_EXAMPLE = '{ "op": "mergeLayers", "layers": ["Services", "Data"], "into": "Services" }'

/**
 * Merges layers as the layers pane does: `planLayerMerge` and `applyLayerMerge` of the model are the one
 * implementation, the store's `mergeLayers` and this operation its two callers. Which layers are meant, and
 * that they are layers of this diagram, is settled here, so that a refusal says what is there. The layer that
 * stays lets go first of the box that a split wrote on it (`letGoOfSplitBox`), as it does in the store: where it
 * keeps a box, the merge tells the budget of arranging of its batch what a split tells it, for the sheet that
 * is reckoned.
 */
const mergeLayers: Handler = (c, f, scope) => {
  const written = f.peek('layers')
  if (!Array.isArray(written)) return c.fail(`"layers" is required: the layers to merge, two or more of them by id or name, like ${MERGE_LAYERS_EXAMPLE}.`)
  const picked: Layer[] = []
  written.forEach((reference, i) => {
    const layer = resolveLayer(c, scope, reference, `layers[${i}]`)
    if (!picked.includes(layer)) picked.push(layer)
  })
  const intoReference = f.peek('into')
  const into = intoReference === undefined ? undefined : resolveLayer(c, scope, intoReference, 'into')
  f.finish()
  const there = `Layers of ${scope.where}, top first: ${listed([...scope.content.layers].reverse().map(nameLayer))}.`
  if (picked.length < 2) {
    return c.fail(`"layers" names ${picked.length === 1 ? `one layer, ${nameLayer(picked[0])}` : 'no layer'}: merging takes two or more different layers, like ${MERGE_LAYERS_EXAMPLE}. ${there}`)
  }
  if (into && !picked.includes(into)) {
    c.fail(`"into" ${show(intoReference)} is ${nameLayer(into)}, which is not one of the layers to merge (${listed(picked.map(nameLayer))}): the layer that stays is one of them. Add it to "layers", or leave "into" out and the topmost of them stays.`)
  }
  const merge = planLayerMerge(scope.content.layers, picked.map((layer) => layer.id), into?.id)
  if (!merge) return c.fail(`these layers cannot be merged: fewer than two of them are layers of ${scope.where}. ${there}`)
  const gone = new Set(merge.gone)
  const moved = Object.values(scope.content.nodes)
    .filter((node) => gone.has(node.layerId))
    .map((node) => node.id)
  const kept = scope.content.layers.find((layer) => layer.id === merge.keep)
  if (kept && sheetBoxKept(kept)) tellSankeyWork(c, scope.content, LAYER_MOVE_READINGS)
  letGoOfSplitBox({ layers: scope.content.layers, nodes: scope.content.nodes, settings: c.doc.settings }, merge.keep, merge.gone)
  applyLayerMerge(scope.content, merge)
  return {
    op: 'mergeLayers',
    id: merge.keep,
    ids: moved,
    removedLayers: merge.gone,
    say: `Merged ${merge.gone.length + 1} layers into ${kept ? nameLayer(kept) : merge.keep}: ${moved.length} ${moved.length === 1 ? 'shape' : 'shapes'} moved.`,
  }
}

/** What the operations on phases are handed (./phases.ts): the document, and the maker of a new phase's id (p1, p2 …). */
function phaseDoor(c: Context): PhaseDoor {
  return { doc: c.doc, fail: c.fail, warn: c.warn, newId: () => c.ids.make('p') }
}

/** The fields "phase" and "until" where an operation takes them: what lays them on shapes and connectors of its diagram as one plan, or null where neither was written. */
function readPhases(c: Context, f: Fields, scope: Scope): ((nodes: readonly ID[], edges: readonly ID[]) => void) | null {
  const marks = readPhaseMarks(f, phaseDoor(c))
  return marks && ((nodes, edges) => layPhaseMarks(phaseDoor(c), marks, { nodes, edges }, scope.diagramId))
}

/**
 * A label that is sent, as the shape keeps it: with the prompt that its style says before its first line
 * (../model/prompt). Nothing is cut: a label that the sign makes longer than a label may be is refused.
 */
function labelKept(c: Context, node: NodeItem, label: string): string {
  return withinLabel(c, withPrompt(label, node.style.prompt))
}

/** A label that is sent, with its prompt, where it is no longer than a label may be; a longer one is refused. */
function withinLabel(c: Context, kept: string): string {
  if (kept.length > LABEL_MAX) c.fail(`"label" is too long with the prompt that this shape keeps before its first line (${kept.length} characters; the limit is ${LABEL_MAX}). Send a shorter label, or one whose first line begins with the prompt.`)
  return kept
}

/**
 * The label of a shape as a prompt that an operation lays makes it, where it is no longer than a label may be.
 * A longer one is refused by the name of the shape: the operation may have sent no label, and may name many shapes.
 */
function withinLabelOf(c: Context, node: NodeItem, kept: string): string {
  if (kept.length > LABEL_MAX) c.fail(`the prompt makes the label of ${nameShape(node)} too long (${kept.length} characters; the limit is ${LABEL_MAX}). Shorten that label first, or send a shorter prompt.`)
  return kept
}

/**
 * The label of a shape whose prompt an operation has just changed from `was`: the old sign goes from the head of
 * its first line and the new one comes, and with no prompt left the line is without a sign (../model/prompt).
 * Nothing is cut, as for a label that is sent.
 */
function labelFollowsPrompt(c: Context, node: NodeItem, was: string | undefined): string {
  return withinLabelOf(c, node, promptSwapped(node.label, was, node.style.prompt))
}

/** The first shape of each label of a diagram, in the order of its shapes: the one that a new shape of that label is held against. */
function firstByLabel(content: DiagramContent): Map<string, NodeItem> {
  const first = new Map<string, NodeItem>()
  for (const node of Object.values(content.nodes)) {
    if (node.label.trim() === '') continue
    const plain = normal(node.label)
    if (!first.has(plain)) first.set(plain, node)
  }
  return first
}

/**
 * What the style of an operation keeps, says or refuses on one shape once its keys are laid, in the order of the
 * warnings: a new shape and a changed one ask it alike. `iconModeWas`: of a shape that stood already. The fill of
 * its layer (`layFillRun`) and its picture stay with the two: each lays them at another moment.
 */
function layStyleKept(c: Context, node: NodeItem, style: Partial<NodeStyle> | undefined, path: string, iconModeWas?: NodeStyle['iconMode']): void {
  keepColours(c, node, style)
  keepIconMode(c, node, style, iconModeWas)
  sayRadiusKept(c, node, style)
  sayCornerKept(c, node, style)
  layFrame(c, node, style)
  layTitleAs(c, node, style)
  strengthsOnAZoneAlone(c, node, style, path)
}

const addShape: Handler = (c, f, scope) => {
  const kind = f.oneOf('kind', SHAPE_KINDS)
  const conceptName = f.text('concept')
  const concept = conceptName === undefined ? undefined : findConcept(c.fail, conceptName)
  const label = f.text('label', { max: LABEL_MAX, kept: 'label' })
  const labelAs = readLabelAs(f)
  const addPictures = readAddPictures(c, f)
  const layerReference = f.peek('layer')
  const layer = layerReference === undefined ? groundLayerOf(scope.content) : resolveLayer(c, scope, layerReference, 'layer')
  const placing = pointSent(f, 'position')
  const position = placing === undefined || placing === 'auto' ? null : readPoint(c, placing, 'position', WORLD, ' or "auto"')
  const zoneReference = f.peek('in')
  const zone = zoneReference === undefined ? undefined : resolveZone(c, scope, zoneReference, 'in')
  if (zone && layerReference !== undefined && layer.id !== zone.layerId) {
    c.fail(`"in" ${show(zoneReference)} is on layer ${show(layerName(scope.content, zone.layerId))}, not on ${show(layer.name)}: a shape is inside a zone of its own layer. Leave "layer" out, or name that layer.`)
  }
  const size = f.inside('size', readSize)
  const picture = pictureOnShapes(c, true)
  const style = f.inside('style', (look) => readShapeStyle(look, c.fail, picture))
  const lift = f.number('lift', -EXTENT, EXTENT)
  const rotation = f.number('rotation', -WORLD, WORLD)
  const sim = readShapeFlow(f)
  const factory = f.inside('factory', (run) => readNodeFactory(c, run))
  const mark = f.inside('mark', (sign) => readMark(c, sign))
  const locked = f.boolean('locked')
  const state = readState(c, f, 'leave "state" out')
  const accountId = readAccountId(c, f, 'leave "accountId" out')
  const link = readSentLink(c, f)
  const points = readPoints(c, f, false)
  const explain = readExplained(c, f, scope)
  const image = f.text('image', { max: Number.MAX_SAFE_INTEGER })
  if (image !== undefined && !IMAGE_URL.test(image)) c.fail('"image" must be a picture as a base64 data URL ("data:image/png;base64,…").')
  const overFull = image === undefined ? null : brokenAddress(image)
  if (overFull) c.fail(notRead('"image"', overFull))
  const file = keptFile(c, f.peek('file'), { kind, image, artSvg: f.peek('artSvg'), parts: readSentParts(f), concept: conceptName })
  const sentSvg = readSentArtwork(f)
  const pictured = svgParts(c.svgWork, undefined, brandWorn(c))
  const parts = keptParts(c, f, readSentParts(f), { kind, concept: concept?.id, artSvg: sentSvg, image }, pictured)
  // Of a figure the concept says what it is and gives the name where nothing else does: its size and its colours are those of its parts.
  const meant = parts === undefined ? undefined : concept
  if (sentSvg !== undefined && kind !== undefined && kind !== 'art') c.fail(notAlsoKind(kind))
  const artSvg = sentSvg === undefined ? undefined : keptArtwork(c, sentSvg)
  // A shape of an installed pack comes with the picture of its pack, as a pick in the app makes it, where the operation sends no kind and no body of its own.
  const packArt = concept === undefined || kind !== undefined || artSvg !== undefined || parts !== undefined || file !== undefined || image !== undefined ? undefined : pictureForBatch(concept.id)
  if (artSvg === undefined && parts === undefined && file === undefined && kind === 'art') {
    c.fail('a shape of kind "art" needs its picture: give "artSvg" (SVG text), or use a concept, which the shape theme draws.')
  }
  const phases = readPhases(c, f, scope)
  const id = idFor(c, f, scope, 'n')
  f.finish()

  // A concept is drawn the way the document's shape theme draws it (a picture, or its basic shape in the classic theme).
  const node = createNode({ kind: artSvg !== undefined || parts !== undefined ? undefined : kind, concept: meant ? undefined : concept?.id, theme: shapeThemeOf(c.doc), drawing: c.doc.settings, layerId: layer.id, label: label ?? (parts?.name === undefined ? meant?.label : undefined), size: packArt === undefined ? size : (size ?? concept?.size), style: present(withoutMarkColour(style)), id, lift, rotation, sim: meant?.sim ? { ...meant.sim, ...sim } : sim, imageSrc: image, artSvg: artSvg ?? packArt, parts })
  if (meant) node.concept = meant.id
  // A prompt that the operation says: null takes the one of the entry off the new shape, and the label of the entry follows where none is sent.
  if (style !== undefined && 'prompt' in style) {
    const ofEntry = concept === undefined || meant ? undefined : createNode({ concept: concept.id, theme: shapeThemeOf(c.doc), layerId: layer.id }).style.prompt
    if (style.prompt === undefined) delete node.style.prompt
    if (label === undefined) node.label = labelFollowsPrompt(c, node, ofEntry)
  }
  // Inks that the operation takes off: the ones of the entry go from the new shape.
  if (style !== undefined && 'inks' in style && style.inks === undefined) delete node.style.inks
  // A label that is sent keeps the prompt of the new shape before its first line; the label of an entry is as its file says it.
  if (label !== undefined) node.label = labelKept(c, node, label)
  // The mark's colour is laid on the shape as it was made: whether it has a mark is the shape's to say.
  if (style?.markColor !== undefined) layStyle(node.style, withMarkColour(c, node, { markColor: style.markColor, ...(style.fill === undefined ? {} : { fill: style.fill }) }))
  // A new shape that is one of AWS's icons is never turned (0 is taken).
  if (rotation !== undefined && rotation !== 0 && hasOfficialArt(node)) {
    c.fail(`${NOT_TURNED} A shape of the concept "${node.concept}" is drawn with AWS's own icon in the shape theme "${shapeThemeOf(c.doc)}": leave "rotation" out, or give 0.`)
  }
  layFillRun(c, node, style, nameShape)
  layStyleKept(c, node, style, f.path('style'))
  picture.lay(node)
  sayColumns(c, node)
  takeFile(node, file, c.doc.files, size)
  layLabelAs(c, node, labelAs, 'this shape is not: leave "labelAs" out')
  const pictures = layAddedPictures(c, node, addPictures, 'this shape is not: leave "addPictures" out', labelAs === null)
  if (locked) node.locked = true
  layPoints(c, f, node, points, 'give another "kind"')
  if (state !== undefined) node.state = state
  if (accountId !== undefined) {
    if (!isAccountZone(node)) c.fail(`"${f.path('accountId')}" is the id of an account zone: give ${byAccountConcept(f)} with it, or leave "${f.path('accountId')}" out.`)
    node.accountId = accountId
  }
  layLink(c, node, link)
  noteDataFlow(c.warnings, sim)
  if (factory) mergeFactory(node, factory)
  if (mark) layMark(c, node, mark)
  const grid = Math.max(1, c.doc.settings.gridSize)
  const room = noRoomMade()
  if (zone) {
    placeInZone(c, scope.content, zone, node, position, grid, room)
    // Zones grow and shapes give way: a search that follows reads the footprints anew.
    c.spots.delete(scope.content)
  } else if (position) node.position = position
  else {
    const told = spotBudget(c, TOO_MUCH_SEARCHING_FOR_ONE)
    node.position = placeMoved(freeSpot(spotsKept(c, scope.content, node.layerId, told), node, grid, told), { x: 0, z: 0 }, WORLD)
  }
  if (position === null) c.placedForYou.add(spotOf(scope.diagramId, id))
  // Read once for a run of addShape; each new shape joins it below. An id starts with a letter, so a new shape stands after every shape that was there.
  const labelled = c.labelled.get(scope.content) ?? firstByLabel(scope.content)
  c.labelled.set(scope.content, labelled)
  const plain = normal(node.label)
  const twin = labelled.get(plain)
  if (twin) c.warn(`a shape labelled ${quoted(node.label)} already exists (${twin.id}), so the label no longer says which one: refer to these two by id (${twin.id}, ${id}).`)
  node.style = joinsLook(node, drawnWith(c, scope)).style
  scope.content.nodes[id] = node
  if (!twin && node.label.trim() !== '') labelled.set(plain, node)
  laidIntoLook(c.hand, scope.content, node, c.doc.settings)
  sayCameInLook(c, node, c.doc.settings.palette)
  explain?.([id], [])
  phases?.([id], [])
  if (zone) warnOutsideZone(c, zone, [node])
  // As it stands now: a look or a figure on its base may have sized the shape since it was placed.
  c.spots.get(scope.content)?.get(node.layerId)?.join(footprintBounds(node))
  const built = builtParts(node, pictured.came())
  // A concept alone made the shape a zone: the answer says so, and the field that draws a plain shape.
  const zoneByConcept = kind === undefined && image === undefined && concept !== undefined && isDrawnAsZone(concept) && node.kind === 'zone'
  const figure = built && (meant ? `${built.note} ${meaningSaid(scope.content, node)}` : built.note)
  const said = zoneByConcept ? DREW_A_ZONE : figure
  const behind = saidBehind(madeRoomSaid(room), picture.said(), pictures)
  return { op: 'addShape', id, position: { ...node.position }, ...(built && figure && { size: built.size, say: figure }), ...(zoneByConcept && { say: DREW_A_ZONE }), ...(behind && { say: said ? `${said}${zoneByConcept ? '.' : ''} ${behind}` : behind }) }
}


/** The name of the zone of a legend, and how its answer ends: a legend is ordinary shapes and follows nothing. */
const LEGEND_NAME = 'Legend'
const LEGEND_FOLLOWS_NOTHING = 'It follows no restyle and no change of look: send addLegend again, and a new legend replaces this one in its place.'

/** How the answer ends: the rows that were sent are not worked out again from the drawing. */
const legendFollows = (colours: boolean, things: boolean): string =>
  colours || things ? `It follows no later change: send addLegend with ${[colours && '"colours"', things && '"rows"'].filter(Boolean).join(' and ')} again, and the new legend takes the place of this one.` : LEGEND_FOLLOWS_NOTHING

/** A row that shows a thing of the diagram: its sample, and the line that says it to a reader who sees none. */
interface ThingShown {
  of: LegendThing
  words: string
  said: string
  /** A picture, or how a shape looks. */
  sample: string | ShapeLook
  room: Footprint
}

/** What an addLegend asks for, read before anything is laid. */
interface LegendAsked {
  /** The colours to list; null for a legend of the connectors alone. */
  colours: ColourMeaning[] | null
  /** The things to show; null where the operation says nothing of them, so that those of the legend that stands stay. */
  things: ThingShown[] | null
  /** The fills that the shapes beside a legend wear; read for a legend of colours alone. */
  fills: readonly FillInUse[]
  /** "connectors" of the operation. */
  connectors: boolean | undefined
  layer?: Layer
  at: Vec2 | null
}

/** A legend as it was laid in one diagram, for the sentence that says it. */
interface LegendLaid {
  ids: ID[]
  /** The things that it shows, each as a line says it. */
  things: string[]
  /** The styles of connector that it lists, each as a line says it, and how many it leaves out. */
  lines: string[]
  unlisted: number
  /** What the legend that stood before left, and what its removal took; `went` is null where none stood. */
  stood: ReturnType<typeof legendsStanding>
  went: OpResult | null
  /** How many colours the legend that stood said, where this one says none. */
  coloursGone: number
  /** True where it could not stand where the one before stood, since another shape stands there. */
  elsewhere: boolean
}

/** The shapes of a diagram that are part of no legend. */
function shapesBesideLegend(content: DiagramContent): NodeItem[] {
  const left = new Set(legendsStanding(content).shapes)
  return Object.values(content.nodes).filter((node) => !left.has(node.id))
}

/**
 * Lays a legend in one diagram: a zone, then for each row a picture and a text with its words, each made by
 * `addShape` as an operation would ask for it, at the places of ./legendLaid.ts. A legend that the operation laid
 * before is taken away first, by `removeShape`, and the new one stands in its place; a legend of colours that
 * would lie there on a shape that the old one left free stands under everything. The texts are told of no label
 * that stands twice: two styles that differ in colour or in width alone read the same words.
 */
function layLegend(c: Context, scope: Scope, { colours, things: sent, fills, connectors, layer: named, at: asked }: LegendAsked): LegendLaid {
  const stood = legendsStanding(scope.content)
  const coloursGone = colours ? 0 : coloursStanding(scope.content, c.doc.settings).length
  const things = sent ?? thingsOfLegend(scope.content)
  const before: NodeItem | undefined = stood.zones[0]
  const layer = named ?? scope.content.layers.find((one) => one.id === before?.layerId) ?? legendLayerOf(c, scope.content, colours !== null || things.length > 0)
  const frame = before && footprintBounds(before)
  const went = stood.shapes.length > 0 ? HANDLERS.removeShape(c, new Fields({ shapes: stood.shapes }, c.fail), scope) : null
  const inUse = lineLegendRows(asItStands(scope.content))
  const told = new Set(things.map(({ sample }) => sample))
  const letters = newShapeTextSize(LEGEND_TEXT_SIZE, c.doc.settings)
  // A style whose line stands in a row of its own, with words of whoever sent it, is not listed a second time.
  const { rows: lines, unlisted } = inUse.rows.length >= linesFrom(colours !== null, things, connectors) ? { ...inUse, rows: inUse.rows.filter(({ sample }) => !told.has(sample)) } : { rows: [], unlisted: 0 }
  if (!colours && things.length === 0 && lines.length === 0) c.fail(`${scope.where} has no connector for a legend to list (the bands of a Sankey are not listed). Draw one with connect, then send addLegend again.`)
  const rows = [
    ...(colours ?? []).map(({ colour, words }) => {
      // The sample is painted as the shapes of the colour are drawn, in the look of the drawing.
      const { fill, line } = fillNamed(fills, colour)?.seen ?? { fill: colour }
      return { words, sample: colourSample(colour, line), style: { fill }, sampleRoom: LEGEND_SAMPLE, room: legendWordsRoom(words, letters), of: 'colour' as const }
    }),
    ...things.map(({ of, words, sample, room }) => ({ words, sample, style: undefined, sampleRoom: room, room: legendWordsRoom(words, letters), of })),
    ...lines.map(({ words, sample }) => ({ words, sample, style: undefined, sampleRoom: LEGEND_SAMPLE, room: colours || things.length > 0 ? legendWordsRoom(words, letters) : legendTextRoom(words.length, letters), of: 'sample' as const })),
  ]
  const shapes = 1 + 2 * rows.length
  const inAll = heldInAll(c.doc).shapes + shapes
  if (inAll > LIMITS.nodes) c.fail(`a legend of ${counted(rows.length)} ${rows.length === 1 ? 'row' : 'rows'} is ${shapes} shapes: that would make ${counted(inAll)} shapes in the document, and a document keeps ${counted(LIMITS.nodes)} at the most. Remove shapes first.`)
  const texts = rows.map((row) => row.room)
  const places = legendPlaces(rows.map(({ sampleRoom, room }) => ({ sample: sampleRoom, text: room })))
  let corner = asked ?? (frame ? { x: frame.minX, z: frame.minZ } : freeCorner(scope.content))
  const lies = { minX: corner.x, minZ: corner.z, maxX: corner.x + places.zone.width, maxZ: corner.z + places.zone.depth }
  // What lay on the legend that stood lies there by a person's hand.
  const elsewhere =
    (colours !== null || things.length > 0) &&
    !asked &&
    frame !== undefined &&
    Object.values(scope.content.nodes)
      .map(footprintBounds)
      .some((other) => rectsIntersect(other, lies) && !rectsIntersect(other, frame))
  if (elsewhere) corner = freeCorner(scope.content)
  if (corner.x + places.zone.width > WORLD || corner.z + places.zone.depth > WORLD) {
    const place = `x ${corner.x}, z ${corner.z}`
    const past = `reach past where a shape may stand (${-WORLD} to ${WORLD})`
    // A field is named only where it was sent: a legend that stands near the edge is no fault of the caller.
    c.fail(
      asked
        ? `"at" ${place}: the legend would ${past}. Give a point further up and to the left.`
        : `the legend would stand at ${place}${frame && !elsewhere ? ', where the corner of the legend that stands is,' : ''} and ${past}. Send addLegend again with a point further up and to the left.`,
    )
  }
  // The first number after the legends that stand whose ids nothing wears: an id that this batch took away stays in use until the batch has ended.
  const idsOf = (number: number): { zone: ID; rows: { sample: ID; text: ID }[] } => ({ zone: legendZoneId(number), rows: rows.map(({ of }, row) => legendRowIds(legendZoneId(number), row, of)) })
  const taken = ({ zone, rows: ofRows }: ReturnType<typeof idsOf>): boolean => c.ids.has(zone) || ofRows.some(({ sample, text }) => c.ids.has(sample) || c.ids.has(text))
  let number = stood.highest + 1
  while (taken(idsOf(number))) number++
  const wears = idsOf(number)
  const at = (place: Vec2): Vec2 => ({ x: corner.x + place.x, z: corner.z + place.z })
  const made = (context: Context, fields: Record<string, unknown>): ID => addShape(context, new Fields({ ...fields, layer: layer.id }, c.fail), scope).id as ID
  const ids = [made(c, { id: wears.zone, kind: 'zone', label: LEGEND_NAME, size: places.zone, position: at({ x: places.zone.width / 2, z: places.zone.depth / 2 }) })]
  // A table of labels of its own, with nothing in it: what a row shows and says is held against no other shape.
  const alone = (): Context => ({ ...c, labelled: new Map([[scope.content, new Map<string, NodeItem>()]]) })
  rows.forEach((row, index) => {
    const { sample } = wears.rows[index]
    const drawn = typeof row.sample === 'string' ? { artSvg: row.sample } : { kind: 'box', size: row.sampleRoom }
    ids.push(made(alone(), { id: sample, ...drawn, ...(row.style && { style: row.style }), position: at(places.rows[index].sample) }))
    // The small picture of a shape wears its look, as the drawing has it, and nothing of what the shape means.
    if (typeof row.sample !== 'string') Object.assign(scope.content.nodes[sample], row.sample, { label: '' })
    // Flat, whichever way the names of the drawing face: turned to the camera, the words would leave the line of their sample.
    ids.push(made(alone(), { id: wears.rows[index].text, kind: 'text', label: row.words, size: texts[index], style: { fontSize: letters, bold: false, labelMode: 'flat' }, position: at(places.rows[index].text) }))
  })
  // The texts joined no table: an addShape that follows reads the labels of the diagram anew, and its footprints.
  c.labelled.delete(scope.content)
  c.spots.delete(scope.content)
  return { ids, things: things.map((row) => row.said), lines: lines.map((row) => row.said), unlisted, stood, went, coloursGone, elsewhere }
}

/** The things that the legend that stands shows, to be shown again. */
function thingsOfLegend(content: DiagramContent): ThingShown[] {
  return legendThingsStanding(content).map(({ of, sample, words }) => {
    const { maxX, minX, maxZ, minZ } = footprintBounds(sample)
    return { of, words, said: `${show(words)}, as before`, sample: of !== 'shape' && sample.artSvg !== undefined ? sample.artSvg : lookOf(sample), room: { width: maxX - minX, depth: maxZ - minZ } }
  })
}

/** The things that an operation names, each found in the diagram, with its sample. */
function thingsNamed(c: Context, scope: Scope, asked: readonly ThingAsked[]): ThingShown[] {
  return asked.map(({ of, named, path, words }) => {
    if (of === 'connector') {
      const edge = resolveConnector(c, scope, named, path)
      const [line] = lineLegendRows({ ...asItStands(scope.content), edges: { [edge.id]: edge } }).rows
      if (!line) return c.fail(`"${path}" ${nameConnector(scope.content, edge)} is a band of a Sankey, which has no line to show.`)
      return { of, words, said: `${show(words)}, the line of ${nameConnector(scope.content, edge)}`, sample: line.sample, room: LEGEND_SAMPLE }
    }
    const shape = resolveShape(c, scope, named, path)
    if (of === 'badge') {
      const badge = badgeSample(shape) ?? c.fail(`"${path}" ${nameShape(shape)} wears no badge: a shape wears one for its state (updateShape with "state": "planned") and one where it opens a diagram.`)
      return { of, words, said: `${show(words)}, ${badge.said}`, sample: badge.sample, room: LEGEND_BADGE }
    }
    const { maxX, minX, maxZ, minZ } = footprintBounds(shape)
    const small = shapeSample(shape, { width: maxX - minX, depth: maxZ - minZ }) ?? c.fail(`"${path}" ${nameShape(shape)} is a ${shape.kind}, which has no picture without its words. What its colour means goes into "colours".`)
    return { of, words, said: `${show(words)}, a small ${nameShape(shape)}`, sample: small.look, room: small.room }
  })
}

/** What a legend that was laid in the place of another says of that one; empty where none stood. */
function legendReplaced({ stood, went, coloursGone, elsewhere }: LegendLaid): string {
  if (!went) return ''
  const withThem = went.removedConnectors?.length ? `, and with them ${counted(went.removedConnectors.length)} ${went.removedConnectors.length === 1 ? 'connector that ended' : 'connectors that ended'} at one of them` : ''
  const stays = stood.changed === 0 ? '' : `; ${counted(stood.changed)} ${stood.changed === 1 ? 'shape of that one was changed since it was laid and stays where it is' : 'shapes of that one were changed since they were laid and stay where they are'}`
  const gone = coloursGone === 0 ? '' : ` That one said what ${coloursGone === 1 ? 'a colour means' : `${coloursGone} colours mean`}: send "colours" to list them again.`
  const away = elsewhere ? ' It stands under everything the diagram holds: a shape stands where it would have grown.' : ''
  return ` It replaces the legend that stood: ${stood.changed === 0 ? 'the ' : ''}${counted(stood.shapes.length)} shapes of that one are removed${withThem}${stays}.${gone}${away}`
}

/** The lines of a legend, each with its number. */
const numbered = (lines: readonly string[]): string => lines.map((line, at) => `(${at + 1}) ${line}`).join('; ')

/** A legend of the colours and of single things with the words sent, of the connector styles of the diagram, or of all of them. */
const addLegend: Handler = (c, f, scope) => {
  const everywhere = f.boolean('everywhere') === true
  if (everywhere && scope.diagramId !== null) c.fail('"everywhere" already means every diagram of the document: leave "diagram" out.')
  for (const field of ['layer', 'at'] as const) if (everywhere && f.peek(field) !== undefined) c.fail(`"${field}" names a place in one diagram, so it cannot be used with "everywhere": leave it out, or name the diagram with "diagram" instead.`)
  const layerReference = f.peek('layer')
  const layer = layerReference === undefined ? undefined : resolveLayer(c, scope, layerReference, 'layer')
  const placing = pointSent(f, 'at')
  const at = placing === undefined ? null : readPoint(c, placing, 'at')
  const colours = readColourMeanings(f, c.fail)
  const things = readThings(f, c.fail)
  const connectors = f.boolean('connectors')
  f.finish()
  if (everywhere && things) c.fail('"rows" names things of one diagram, so it cannot be used with "everywhere": send a legend with "rows" for each diagram.')
  if (!colours && !things?.length && connectors === false) c.fail('"connectors": false leaves a legend with nothing to list. Say what the colours mean with "colours", like { "colours": { "#2f7d5b": "We bake it" } }.')
  const asked = { colours, connectors, layer, at }
  if (everywhere) return legendEverywhere(c, { ...asked, things: null })
  const beside = shapesBesideLegend(scope.content)
  if (colours && beside.length === 0) c.fail(`${scope.where} holds no shape whose colour a legend could say. Send addLegend after its shapes.`)
  const fills = colours ? fillsInUse(beside, c.doc.settings) : []
  const laid = layLegend(c, scope, { ...asked, things: things && thingsNamed(c, scope, things), fills })
  const { lines, unlisted } = laid
  const styles = `${counted(lines.length)} ${lines.length === 1 ? 'style of connector' : 'styles of connector'}`
  const shown = `${counted(laid.things.length)} ${laid.things.length === 1 ? 'thing' : 'things'}: ${numbered(laid.things)}`
  const listed = colours || laid.things.length > 0
    ? `A legend of ${colours ? coloursListed(colours, fills) : shown}.${colours && laid.things.length > 0 ? ` Below, ${shown}.` : ''}${lines.length > 0 ? ` Below, ${styles}: ${numbered(lines)}.` : ''}`
    : `A legend of ${counted(lines.length)} ${lines.length === 1 ? 'row' : 'rows'}: ${numbered(lines)}.`
  const more = unlisted > 0 ? ` ${counted(unlisted)} more ${unlisted === 1 ? 'style is' : 'styles are'} not listed.` : ''
  return { ...legendAnswer([laid]), say: `${listed}${more}${legendReplaced(laid)} ${legendFollows(colours !== null, laid.things.length > 0)}` }
}

/** The colours of a legend as its answer lists them, each with how many shapes wear it. */
const coloursListed = (colours: readonly ColourMeaning[], fills: readonly FillInUse[]): string =>
  `${counted(colours.length)} ${colours.length === 1 ? 'colour' : 'colours'}: ${numbered(colours.map((row) => colourSaid(row, fillNamed(fills, row.colour)?.count ?? 0)))}`

/** What an answer names of the legends that were laid: the first zone, every shape of them, and what went with those that they replaced. */
function legendAnswer(laid: readonly LegendLaid[]): OpResult {
  const ids = laid.flatMap((one) => one.ids)
  const removedConnectors = laid.flatMap((one) => one.went?.removedConnectors ?? [])
  const removedLoops = laid.flatMap((one) => one.went?.removedLoops ?? [])
  return {
    op: 'addLegend',
    id: ids[0],
    ids,
    ...(laid.some((one) => one.went) && {
      removedShapes: laid.flatMap((one) => (one.went ? one.stood.shapes : [])),
      ...(removedConnectors.length > 0 && { removedConnectors }),
      ...(removedLoops.length > 0 && { removedLoops }),
    }),
  }
}

/** The most diagrams that the answer of a legend in every diagram names. */
const LEGEND_DIAGRAMS_NAMED = 12

/**
 * One legend in every diagram that has something for it to list: the same colours in each, below them the
 * connector styles of that diagram. The colours are counted over the whole document.
 */
function legendEverywhere(c: Context, asked: Omit<LegendAsked, 'fills'>): OpResult {
  const { colours } = asked
  const scopes = allScopes(c.doc)
  // The table of the kinds told the things of the main diagram; those of the others are told here, before they are read.
  for (const { content } of scopes.slice(1)) c.walking.work += LEGEND_THING_WORK * (Object.keys(content.nodes).length + Object.keys(content.edges).length)
  c.askTheCount()
  const takes = scopes.filter(({ content }) => (colours ? shapesBesideLegend(content).length > 0 : lineLegendRows(asItStands(content)).rows.length > 0))
  if (takes.length === 0) c.fail(colours ? 'no diagram of the document holds a shape whose colour a legend could say. Send addLegend after the shapes.' : 'no diagram of the document has a connector for a legend to list (the bands of a Sankey are not listed). Draw one with connect, then send addLegend again.')
  const fills = colours ? fillsInUse(takes.flatMap(({ content }) => shapesBesideLegend(content)), c.doc.settings) : []
  const laid = takes.map((scope) => layLegend({ ...c, fail: (message) => c.fail(`${scope.where}: ${message}`) }, scope, { ...asked, fills }))
  const named = laid.slice(0, LEGEND_DIAGRAMS_NAMED).map(({ ids }, at) => `${takes[at].where} (${ids[0]})`)
  const others = laid.length - named.length
  const where = `${named.join(', ')}${others > 0 ? ` and ${counted(others)} more` : ''}`
  const listed = colours ? `A legend of ${coloursListed(colours, fills)}. It stands in ${where}.` : `A legend of the connector styles stands in ${where}.`
  const without = scopes.length - takes.length
  const none = without === 0 ? '' : ` ${counted(without)} ${without === 1 ? 'diagram has' : 'diagrams have'} none: ${colours ? 'no shape stands there' : 'no connector is there to list'}.`
  const withLines = laid.filter((one) => one.lines.length > 0).length
  const below = colours && withLines > 0 ? ` The styles of the connectors stand below the colours in ${counted(withLines)} ${withLines === 1 ? 'diagram' : 'diagrams'}.` : ''
  const replaced = laid.filter((one) => one.went).length
  const instead = replaced === 0 ? '' : ` ${counted(replaced)} of them ${replaced === 1 ? 'takes' : 'take'} the place of a legend that stood.`
  return { ...legendAnswer(laid), say: `${listed}${none}${below}${instead} ${legendFollows(colours !== null, false)}` }
}

/** The fewest styles of connector that a legend lists: below colours or things two, since one style tells nothing apart, and none where a row shows a line of its own, unless "connectors" says otherwise. */
function linesFrom(ofColours: boolean, things: readonly ThingShown[], connectors: boolean | undefined): number {
  if (connectors !== undefined) return connectors ? 1 : Infinity
  if (things.some(({ of }) => of === 'connector')) return Infinity
  return ofColours || things.length > 0 ? 2 : 1
}

/** Refuses a glyph this build cannot draw, with the nearest one that it can. */
function knownGlyph(c: Context, path: string, glyph: string | undefined): void {
  if (glyph !== undefined && !hasGlyph(glyph)) c.fail(`"${path}" ${show(glyph)} is not a glyph.${didYouMean(glyph, glyphIds())} Glyphs are icon names such as "file-text", "git-pull-request", "sparkles", "wrench".`)
}

/** Reads what an op says of a shape's mark: the parts to set; null for its glyph or its form takes that part off again. */
function readMark(c: Context, f: Fields): MarkChange {
  const change: MarkChange = {}
  // Said, and not passed over: a patch that takes nothing off must not be answered as done.
  if (f.isNull('color')) c.fail(`"${f.path('color')}" is null: a mark always has a colour. To take the mark away, give null for "mark".`)
  const color = f.color('color', { names: PALETTE })
  if (color !== undefined) change.color = color
  if (f.isNull('glyph')) change.glyph = null
  else {
    const glyph = f.text('glyph', { max: 80, empty: false })
    knownGlyph(c, f.path('glyph'), glyph)
    if (glyph !== undefined) change.glyph = glyph
  }
  if (f.isNull('form')) change.form = null
  else {
    const form = f.oneOf('form', MARK_FORMS)
    if (form !== undefined) change.form = form
  }
  f.finish()
  return change
}

/** The sentences that stand behind what an operation says first, in their order: each is whole, and one that is absent leaves no gap. */
function saidBehind(...sentences: Array<string | null | undefined>): string {
  return sentences.filter((sentence) => sentence).join(' ')
}

/** Lays a written style on the style that stands: a value is set, a field written as `undefined` is taken away. */
function layStyle<S extends object>(style: S, written: Partial<S>): void {
  Object.assign(style, written)
  for (const key of Object.keys(written) as Array<keyof S>) if (written[key] === undefined) delete style[key]
}

/** A written style without its mark colour: what a new shape is made with, before the mark's colour is laid on it. */
function withoutMarkColour(style: Partial<NodeStyle> | undefined): Partial<NodeStyle> | undefined {
  if (style === undefined) return undefined
  const { markColor: _laidAfter, ...rest } = style
  return rest
}

/** Lays what an op says of a mark on a shape. One that has no mark needs the colour: a mark is never without one. */
function layMark(c: Context, node: NodeItem, change: MarkChange): void {
  if (!changeMark(node, change)) c.fail(`"mark" says no "color", and ${nameShape(node)} has no mark yet: a mark always has a colour. Give one, as in "mark": { "color": "#cc79a7" }.`)
}

/**
 * The fields of an update in which null is a deed: it takes that thing off the shape or the connector, and what
 * was there is gone. In every other field null says "left alone", which is what an agent's tools send for what
 * they do not change. "explanation" is not listed: what its null does is said of it alone, wherever it is
 * written. For whoever says in a line what an update did (server/agent/activity.ts).
 */
export const NULL_TAKES_OFF: Readonly<Record<'updateShape' | 'updateConnector', readonly string[]>> = {
  updateShape: ['concept', 'factory', 'mark', 'state', 'accountId', 'linkedDiagram', 'startPoint', 'endPoint', 'labelAs', 'in', 'phase', 'until'],
  updateConnector: ['fromOffset', 'toOffset', 'factory', 'fromInside', 'toInside', 'labelAlong', 'means', 'waypoints', 'value', 'back', 'bow', 'phase', 'until'],
}

/** The fields that change the look or the place of any number of shapes at once (updateShape, updateWhere). */
const SHAPE_CHANGE_FIELDS = 'kind, concept, size, style, lift, rotation, flow, factory, mark, locked, state, accountId, layer, startPoint, endPoint, phase, until'

/** What the operations of a batch said of a state or an account id that they keep as another text, each with its operation's index: a batch has one list of warnings. */
const SAID_OF_KEPT = new WeakMap<string[], Set<string>>()

/** True the first time an operation says these words of a text that it keeps as another, and never again in its batch. */
function firstSaidOfKept(c: Context, said: string): boolean {
  const before = SAID_OF_KEPT.get(c.warnings) ?? new Set<string>()
  SAID_OF_KEPT.set(c.warnings, before)
  const mine = `${c.index} ${said}`
  if (before.has(mine)) return false
  before.add(mine)
  return true
}

/** What an operation says of the start point and the end point of a shape: true or false is written as it is sent, null takes the word off. */
type PointsSent = Partial<Record<PointKey, boolean | null>>

/**
 * The two words as they were sent, or undefined where the operation says neither. `takesOff`: null takes a word
 * off (an update); without it null says nothing (a new shape).
 */
function readPoints(c: Context, f: Fields, takesOff: boolean): PointsSent | undefined {
  const sent: PointsSent = {}
  for (const { key } of POINT_WORDS) {
    if (takesOff && f.isNull(key)) sent[key] = null
    const value = f.peek(key)
    if (value === undefined) continue
    if (typeof value !== 'boolean') return c.fail(`"${f.path(key)}" must be true or false${takesOff ? ', or null to take the word off' : ''}, not ${show(value)}.`)
    sent[key] = value
  }
  return Object.keys(sent).length === 0 ? undefined : sent
}

/** For the texts and notes that an operation on several shapes leaves without the words: the first by its name. */
const pointsLeftSays =
  (words: string, first: string) =>
  (shapes: number): string => {
    const [are, them] = words.includes(' and ') ? ['are', 'them'] : ['is', 'it']
    return `${words} ${are} not for a text or a note: ${shapes === 1 ? `${first} is` : `${shapes} of these shapes are`} left without ${them}${shapes === 1 ? '' : `, ${first} first`}.`
  }

/**
 * Lays the two words on a shape as they were sent: no reading of the drawing is asked. A text and a note take
 * neither: where the operation names such a shape alone it is refused (`alone` ends the cure), among several the
 * shape is left and the answer counts it in one line. A word is taken off any shape.
 */
function layPoints(c: Context, f: Fields, node: NodeItem, sent: PointsSent | undefined, alone: string | null): void {
  if (sent === undefined) return
  const takes = takesPoint(node)
  const left = takes ? [] : POINT_WORDS.filter(({ key }) => typeof sent[key] === 'boolean')
  const words = left.map(({ key }) => `"${f.path(key)}"`).join(' and ')
  if (left.length > 0 && alone !== null) c.fail(`${words} ${left.length === 1 ? 'is' : 'are'} not for a text or a note, and ${nameShape(node)} is a ${node.kind}: leave ${words} out, or ${alone}.`)
  for (const { key } of POINT_WORDS) {
    const value = sent[key]
    if (value === null) delete node[key]
    else if (value !== undefined && takes) node[key] = value
  }
  if (left.length > 0) sayCounted(c, `points left: ${words}`, node.id, pointsLeftSays(words, nameShape(node)))
}

/**
 * The state of a shape as it was sent, kept as a drawing's file keeps it: one line, with no space around it.
 * Where that is another text than the one sent, the space around it apart, the operation says so, once for all
 * the diagrams that it works on. `orElse` ends the refusal of an empty one.
 */
function readState(c: Context, f: Fields, orElse: string): string | undefined {
  const sent = f.text('state', { max: STATE_MAX_LENGTH, asWritten: true })
  if (sent === undefined) return undefined
  const state = stateOf(sent)
  if (state === undefined) return c.fail(`"${f.path('state')}" must not be empty: give a short word such as "${READY_STATES[0]}", or ${orElse}.`)
  if (state !== sent.trim()) {
    const said = `"${f.path('state')}" is kept as ${show(state)}: a state is one line of text, so a line break or a tab in it becomes a blank and a control character is taken out.`
    if (firstSaidOfKept(c, said)) c.warn(said)
  }
  return state
}

/**
 * The account id of a zone as it was sent, kept as a drawing's file keeps it: one line, with no space around it.
 * Text alone: the digits of a number are not read, since an id may begin with 0. Where what is kept is another
 * text than the one sent, the space around it apart, the operation says so once. `orElse` ends the refusal of
 * an empty one.
 */
function readAccountId(c: Context, f: Fields, orElse: string): string | undefined {
  const field = f.path('accountId')
  if (typeof f.peek('accountId') === 'number') return c.fail(`"${field}" must be text in quotes, as in "123456789012": a number loses a zero at its start.`)
  const sent = f.text('accountId', { max: ACCOUNT_ID_MAX_LENGTH, asWritten: true })
  if (sent === undefined) return undefined
  const id = accountIdOf(sent)
  if (id === undefined) return c.fail(`"${field}" must not be empty: give the id of the account, such as "123456789012", or ${orElse}.`)
  if (id !== sent.trim()) {
    const said = `"${field}" is kept as ${show(id)}: an account id is one line of text, so a line break or a tab in it becomes a blank and a control character or a mark of direction is taken out.`
    if (firstSaidOfKept(c, said)) c.warn(said)
  }
  return id
}

/** How a shape becomes an account zone, for the cure of a refusal: the field of the concept with the concepts that make one. */
function byAccountConcept(f: Fields): string {
  return `"${f.path('concept')}": ${accountZoneConcepts().map((id) => `"${id}"`).join(' or ')}`
}

/**
 * Reads those fields and returns what they do to one shape, or null when none of them was given. `on` gives the
 * shapes it is for; `keeps`: the bodies of their own that shapes keep while they take a concept; `alone`: the
 * operation names one shape by itself.
 */
function readShapeChange(c: Context, f: Fields, scope: Scope, on: () => readonly NodeItem[], picture: PictureOnShapes, keeps: Keeps, alone = false): ((node: NodeItem) => void) | null {
  const kind = f.oneOf('kind', SHAPE_KINDS)
  const clearConcept = f.isNull('concept')
  const conceptName = f.text('concept')
  const concept = conceptName === undefined ? undefined : findConcept(c.fail, conceptName)
  const size = f.inside('size', readSize)
  const style = f.inside('style', (look) => readShapeStyle(look, c.fail, picture))
  const lift = f.number('lift', -EXTENT, EXTENT)
  const rotation = f.number('rotation', -WORLD, WORLD)
  const sim = readShapeFlow(f)
  const clearFactory = f.isNull('factory')
  const factory = f.inside('factory', (run) => readNodeFactory(c, run, true, on))
  const clearMark = f.isNull('mark')
  const mark = f.inside('mark', (sign) => readMark(c, sign))
  const locked = f.boolean('locked')
  const clearState = f.isNull('state')
  const state = readState(c, f, 'null to take the state off')
  const clearAccountId = f.isNull('accountId')
  const accountId = readAccountId(c, f, 'null to take the id off')
  const points = readPoints(c, f, true)
  const layerReference = f.peek('layer')
  const layer = layerReference === undefined ? undefined : resolveLayer(c, scope, layerReference, 'layer')
  if (kind === 'art') c.fail('a shape becomes artwork through its concept (the shape theme draws it), not through "kind": give "concept" instead.')
  // What of this change can make a zone of a shape, for the words of a refusal: the kind where it says so, else the concept.
  const zoneBy = kind === 'zone' ? `"${f.path('kind')}" "zone"` : `"${f.path('concept')}" ${show(conceptName)}`
  const given = [kind, concept, size, style, lift, rotation, sim, factory, mark, locked, state, accountId, points, layer].some((value) => value !== undefined) || clearConcept || clearFactory || clearMark || clearState || clearAccountId
  // What a shape that is no account zone is told of an id: with it, how many more of the operation's shapes are none.
  const noAccountZone = (node: NodeItem): string => {
    const more = on().filter((each) => each !== node && !isAccountZone(each)).length
    const none = more === 0 ? `${nameShape(node)} is none: make it one` : `${nameShape(node)} and ${more} more of these shapes are none: make them account zones`
    return `"${f.path('accountId')}" is the id of an account zone, and ${none} with ${byAccountConcept(f)}, in this operation or an earlier one.`
  }
  if (!given) return null
  return (node) => {
    const wasOfficial = hasOfficialArt(node)
    const { artSvg: pictureWas, parts: partsWere } = node
    const hadIconMode = node.style.iconMode
    const wasZone = node.kind === 'zone'
    // In a look a shape becomes another sort as it was drawn and is laid into the look again: "As drawn" then gives what the same change makes with no look.
    // So does a shape that names the ready-made shape already and is of another kind: a database that was made a zone and is made a database again.
    // A shape that keeps its body is told what it is, and is drawn as it was.
    const staysAsDrawn = concept !== undefined && ((keeps.parts && bodyParts(node) !== null) || (keeps.artSvg && node.artSvg !== undefined))
    const sort = !staysAsDrawn && ((concept !== undefined && (concept.id !== node.concept || conceptLook(concept, shapeThemeOf(c.doc)).kind !== node.kind)) || (clearConcept && node.concept !== undefined) || (kind !== undefined && kind !== node.kind))
    if (sort) node.style = shapeOutOfLook(node, c.doc.settings).style
    const labelWas = node.label
    const promptBefore = node.style.prompt
    if (concept && staysAsDrawn) {
      const zone = noFigureOf(concept.id, bodyParts(node) ? 'parts' : 'artSvg')
      if (zone) c.fail(zone)
      takeMeaning(node, concept)
    } else if (concept) becomeConcept(shapeThemeOf(c.doc), node, concept)
    else if (clearConcept) {
      // The prompt that the file of the ready-made shape laid goes with it; the label keeps its words.
      promptLeavesWithConcept(node)
      delete node.concept
    }
    // A shape that becomes one with a prompt got its sign there: a label that the sign makes too long is refused here, not cut.
    if (concept && node.style.prompt !== undefined && node.style.prompt !== promptBefore && node.label !== labelWas) withinLabelOf(c, node, promptSwapped(labelWas, promptBefore, node.style.prompt))
    if (concept) ownBodyWent(c, node, { artSvg: pictureWas, parts: partsWere })
    if (kind !== undefined && kind !== node.kind) changeKind(shapeThemeOf(c.doc), node, kind)
    if (!wasZone && node.kind === 'zone') noZoneRoundALoop(c, scope, node, zoneBy)
    if (size) Object.assign(node.size, size)
    // A shape that this operation takes out of the look is as drawn here: no fill of it is the look's.
    layFillRun(c, node, style, nameShape, sort ? undefined : c.doc.settings)
    const promptWas = node.style.prompt
    if (style) layStyle(node.style, withMarkColour(c, node, style))
    picture.lay(node)
    // Where the style of this operation changes the prompt, the label follows: the old sign goes from its first line and the new one comes.
    if (node.style.prompt !== promptWas) node.label = labelFollowsPrompt(c, node, promptWas)
    if (lift !== undefined) node.lift = lift
    keepUpright(c, node, rotation, wasOfficial)
    layStyleKept(c, node, style, f.path('style'), hadIconMode)
    // The style of this operation is on the shape as drawn when it goes into the look again: it is the hand's, and what the batch writes after it is too.
    if (sort) {
      node.style = shapeIntoLook(node, c.doc.settings).style
      laidIntoLook(c.hand, scope.content, node, c.doc.settings)
    }
    if (rotation !== undefined) node.rotation = rotation
    if (sim) node.sim = { ...node.sim, ...sim }
    noteDataFlow(c.warnings, sim)
    if (clearFactory) delete node.factory
    else if (factory) mergeFactory(node, factory)
    if (clearMark) delete node.mark
    else if (mark) layMark(c, node, mark)
    if (locked === true) node.locked = true
    else if (locked === false) delete node.locked
    layPoints(c, f, node, points, alone ? 'name a shape that is neither' : null)
    if (clearState) delete node.state
    else if (state !== undefined) node.state = state
    if (clearAccountId) delete node.accountId
    else if (accountId !== undefined) {
      if (!isAccountZone(node)) c.fail(noAccountZone(node))
      node.accountId = accountId
    }
    if (layer) node.layerId = layer.id
    // Last: what this very operation takes off the shape itself is not said to have gone with its kind.
    if (sort) wentWithKind(c, node)
  }
}

/**
 * A shape that became another sort does not keep what only its old sort has (`dropWhatItsKindHad`): the id of an
 * account zone, the word of a sticky note. The answer says so in one clause each, kept short as `sayOfIcon`
 * keeps a sentence.
 */
function wentWithKind(c: Context, node: NodeItem): void {
  const went = dropWhatItsKindHad(node)
  if (went === null) return
  const said = [
    ...(went.accountId === undefined ? [] : [`The account id ${show(went.accountId)} of ${nameShape(node)} is not kept: only an account zone has one.`]),
    ...(went.labelAs === undefined ? [] : [`"labelAs" of ${nameShape(node)} is not kept: only a sticky note has one.`]),
  ]
  sayOfIcon(c, 'kind', said.join(' '), (more) => `and ${more} more ${more === 1 ? 'shape lost what only its' : 'shapes lost what only their'} old kind has the same way.`)
}

/** The bodies of their own that an operation leaves on its shapes while it says with "concept" what they are. */
interface Keeps {
  parts: boolean
  artSvg: boolean
}

/** Reads the word `KEEP` where a body is sent: it goes with a concept, and with no kind, which is another body. */
function readKeeps(c: Context, f: Fields): Keeps {
  // Any other value is read where a body is sent, or refused as a field that is not taken.
  const says = (body: 'parts' | 'artSvg'): boolean => f.source()[body] === KEEP && f.peek(body) === KEEP
  const keeps = { parts: says('parts'), artSvg: says('artSvg') }
  const field = keeps.parts ? 'parts' : keeps.artSvg ? 'artSvg' : null
  if (field === null) return keeps
  const sent = `"${f.path(field)}": "${KEEP}"`
  if (f.peek('kind') !== undefined) c.fail(`${sent} leaves the shape its own body, and "${f.path('kind')}" gives it another: leave one of the two out.`)
  if (typeof f.peek('concept') !== 'string') c.fail(`${sent} goes with a new "concept", which says what the shape is: send both, or leave "${f.path(field)}" out.`)
  return keeps
}

/** True for a shape that is drawn by a figure or a picture of its own. */
const hasOwnBody = (node: NodeItem): boolean => bodyParts(node) !== null || node.artSvg !== undefined

/** What a shape with a body of its own is since an operation said its concept, and whether it takes part in a run. */
function meaningSaid(content: DiagramContent, node: NodeItem): string {
  const takesPart = resolveNodeFactory(asItStands(content), node).role !== 'none'
  return `It is ${/^[aeiou]/.test(node.concept ?? '') ? 'an' : 'a'} "${node.concept}": it takes ${takesPart ? 'part in a run as one' : 'no part in a run'}.`
}

/**
 * Watches shapes that an operation is about to change, and answers a function for when it has: the connectors at
 * those that took no part in a run and take part now are laid as what they are (`relookAtShapes`), and it says
 * which. For a person who works in Basic nothing follows, and nothing is said.
 */
function partGained(c: Context, scope: Scope, nodes: readonly NodeItem[]): () => string {
  if (c.interface !== 'factory') return () => ''
  // What says whether a shape takes part is written in its place by the change: what it was is kept beside it.
  const out = new Map(nodes.filter(staysOut).map((node) => [node.id, { ...node, ...(node.factory && { factory: { ...node.factory } }) }]))
  return () => {
    const { content } = scope
    const gained = [...out.keys()].filter((id) => !staysOut(content.nodes[id]))
    if (gained.length === 0) return ''
    const after = asItStands(content)
    const before = { ...after, nodes: { ...after.nodes, ...Object.fromEntries(out) } }
    const found = relookAtShapes(before, after, new Set(gained))
    layLooks(content, found.looks)
    return meaningGainedSays(gained.map((id) => content.nodes[id]), found)
  }
}

/** A picture and another kind in one operation contradict each other. */
const notAlsoKind = (kind: unknown): string => `"artSvg" makes the shape artwork (kind "art"), so it cannot also be a ${kind}: leave "kind" out.`

/** So do a new picture and a concept: the concept's drawing would take the picture's place, and the answer would say nothing of it. */
const NOT_ALSO_CONCEPT =
  '"artSvg" gives the shape a picture of its own, and "concept" has it drawn as the concept: one operation takes one of the two. Send two operations, "concept" first where the picture is to stay.'

/**
 * Says that a shape's own picture, or its parts, went when the shape took a concept, which is drawn in their
 * place (`was`: what the shape had before): kept short as `sayOfIcon` keeps a sentence.
 */
function ownBodyWent(c: Context, node: NodeItem, was: Pick<NodeItem, 'artSvg' | 'parts'>): void {
  const say = (which: 'picture' | 'parts', what: string): void => {
    const keeps = which === 'parts' ? ' To keep them, send "parts": "keep" beside "concept".' : ' To keep it, send "artSvg": "keep" beside "concept".'
    // How to keep the body is said once in a batch.
    const how = c.warnings.some((line) => line.endsWith(keeps)) ? '' : keeps
    sayOfIcon(
      c,
      which,
      `${show(node.id)} is drawn as its concept now: its ${what} went with this operation.${how}`,
      (more) => `and ${more} more ${more === 1 ? 'shape lost its' : 'shapes lost their'} ${what} the same way.`,
    )
  }
  if (was.artSvg !== undefined && node.artSvg === undefined) say('picture', 'own picture')
  if (was.parts !== undefined && node.parts === undefined) say('parts', 'parts')
}

/** The brand that the drawing wears, and where its pictures are: for a picture that an operation asks of it. */
const brandWorn = (c: Context) => (): BrandWorn => ({ kept: c.doc.settings.brand, laid: c.brandHere.laid, door: c.brands, work: c.brandHere.read.work })

/** A sent picture, or one that is asked of the brand of the drawing ("brand:logo"), as the document keeps it: judged in one place (`sentArtwork.ts`), refused or warned of in the operation's own answer. */
function keptArtwork(c: Context, sent: string): string {
  const ofBrand = brandPicture(sent, brandWorn(c))
  if (ofBrand && 'refusal' in ofBrand) return c.fail(ofBrand.refusal)
  const judged = judgeSentArtwork(ofBrand?.svg ?? sent, c.svgWork)
  if ('refusal' in judged) return c.fail(judged.refusal)
  for (const line of judged.warnings) c.warn(line)
  return judged.artSvg
}

/** Sent parts as the document keeps them: judged in one place (`sentParts.ts`), refused or warned of in the operation's own answer. `svg` takes the pictures among them. Undefined where none came. */
function keptParts(c: Context, f: Fields, sent: unknown, beside: SentBeside, svg: SvgParts, shapes?: readonly NodeItem[]): ShapeParts | undefined {
  if (sent === undefined) return undefined
  const judged = sentParts(sent, beside, shapes, svg, (field) => f.road(`parts.${field}`))
  if (!judged.ok) return c.fail(judged.refusal)
  svg.said.forEach(c.warn)
  return judged.parts
}

/**
 * The picture `updateShape` was sent, as the document keeps it, once the operation may take one: it names ONE
 * shape, that shape is artwork, and neither another kind nor a concept is asked for in the same operation
 * (`"concept": null` names none: the shape lets its concept go and keeps the picture).
 */
function newPictureFor(c: Context, f: Fields, nodes: readonly NodeItem[], sent: string): string {
  if (nodes.length !== 1) c.fail(`"artSvg" belongs to one shape, and this operation names ${nodes.length}: change it one shape at a time.`)
  const [node] = nodes
  if (node.kind !== 'art') {
    c.fail(`"artSvg" changes the picture of a shape that is artwork, and ${show(node.id)} is ${/^[aeiou]/.test(node.kind) ? 'an' : 'a'} ${node.kind}. For a new picture shape: addShape with "artSvg".`)
  }
  if (f.peek('kind') !== undefined) c.fail(notAlsoKind(f.peek('kind')))
  if (typeof f.peek('concept') === 'string') c.fail(NOT_ALSO_CONCEPT)
  return keptArtwork(c, sent)
}

/**
 * Gives a shape that is artwork a new picture of its own. It stays the shape it was (its concept too, and so
 * its part in a run); where it still has the size and the body colour its old drawing gave it, it takes the
 * new picture's, and what was set by hand stays. The picture is its body now: the parts it was built from go,
 * and it no longer names the stored 3D model it stood by, as a picture goes where parts come (`takeParts`),
 * since either would be drawn in the picture's place. The answer says so: the parts went; the model's file is
 * still an entry of the drawing's table of files, which nothing shows now.
 */
function repaint(c: Context, node: NodeItem, artSvg: string): void {
  const asMade = (own: string | undefined): NodeItem => createNode({ layerId: node.layerId, concept: node.concept, art: node.art, theme: shapeThemeOf(c.doc), artSvg: own })
  const before = asMade(node.artSvg)
  const after = asMade(artSvg)
  if (node.size.width === before.size.width && node.size.depth === before.size.depth && node.size.height === before.size.height) node.size = after.size
  if (node.style.fill === before.style.fill) node.style.fill = after.style.fill
  const gaveWay = [
    ...(node.parts === undefined ? [] : ['its parts went with this operation']),
    ...(node.file === undefined ? [] : ['it no longer shows its 3D model, whose file stays in the drawing\'s files, unused']),
  ]
  if (gaveWay.length > 0) c.warn(`${show(node.id)} is drawn by its new picture now, and a shape has one body: ${gaveWay.join(' and ')}.`)
  node.artSvg = artSvg
  delete node.art
  wearFigure(node, undefined)
  delete node.file
}

/** The shapes that an `updateShape` names, and whether it names every one of the diagram. */
function shapesToUpdate(c: Context, f: Fields, scope: Scope): { every: boolean; nodes: NodeItem[] } {
  const every = f.peek('shapes') === 'all'
  const nodes = every ? Object.values(scope.content.nodes) : shapesOf(c, f, scope)
  if (every && f.peek('shape') !== undefined) c.fail('give either "shape" or "shapes", not both.')
  return { every, nodes }
}

/** The label that an `updateShape` sends, cleaned as a file's reader cleans one. */
const readLabel = (f: Fields): string | undefined => f.text('label', { max: LABEL_MAX, kept: 'label' })

/** The place that an `updateShape` sends: either of its two numbers, or both. */
function readPlace(f: Fields): Partial<Vec2> {
  return f.inside('position', (point) => pointRead(point), 'must be { "x": number, "z": number } (either or both)') ?? {}
}

/** A name and a place are of one shape: several that are sent one are refused. */
function ofOneShape(c: Context, nodes: readonly NodeItem[], label: string | undefined, { x, z }: Partial<Vec2>): void {
  if (nodes.length > 1 && (label !== undefined || x !== undefined || z !== undefined)) {
    c.fail(`"label" and "position" belong to one shape, and this operation names ${nodes.length}: change those one shape at a time.`)
  }
}

/** Tells the batch the shapes that an operation is about to write by what it sends, and refuses the operation where the batch may do no more. */
function tellWritten(c: Context, shapes: readonly NodeItem[], sent: Fields): void {
  const says = (...fields: string[]): boolean => fields.some((field) => sent.wrote(field))
  c.walking.work += writtenWork(shapes, { remade: says('concept', 'kind'), phased: says('phase', 'until') })
  c.askTheCount()
}

const updateShape: Handler = (c, f, scope) => {
  const { every, nodes } = shapesToUpdate(c, f, scope)
  const label = readLabel(f)
  const labelAs = readLabelAs(f)
  const addPictures = readAddPictures(c, f)
  const link = readSentLink(c, f)
  const keeps = readKeeps(c, f)
  const sentSvg = keeps.artSvg ? undefined : readSentArtwork(f)
  const sentFigure = keeps.parts ? undefined : readSentParts(f)
  const sized = f.peek('size') !== undefined
  const { x, z } = readPlace(f)
  const picture = pictureOnShapes(c, !every)
  const change = readShapeChange(c, f, scope, () => nodes, picture, sentFigure === undefined ? keeps : { ...keeps, parts: true }, !every && nodes.length === 1)
  const explain = readExplained(c, f, scope)
  const phases = readPhases(c, f, scope)
  const layerReference = f.peek('layer')
  const layer = layerReference === undefined ? undefined : resolveLayer(c, scope, layerReference, 'layer')
  const leaveZone = f.isNull('in')
  const zoneReference = f.peek('in')
  const zone = zoneReference === undefined ? undefined : resolveZone(c, scope, zoneReference, 'in')
  f.finish()
  ofOneShape(c, nodes, label, { x, z })
  if (addPictures !== undefined && nodes.length > 1) c.fail(`"addPictures" belongs to one sticky note, and this operation names ${nodes.length} shapes: send it for one at a time.`)
  if (zone && layer && layer.id !== zone.layerId) {
    c.fail(`"in" ${show(zoneReference)} is on layer ${show(layerName(scope.content, zone.layerId))}, not on ${show(layer.name)}: a shape is inside a zone of its own layer. Leave "layer" out.`)
  }
  if (zone && nodes.includes(zone)) c.fail(`"in" ${show(zoneReference)} is the shape itself: a zone cannot be put inside itself.`)
  const artSvg = sentSvg === undefined ? undefined : newPictureFor(c, f, nodes, sentSvg)
  const pictured = svgParts(c.svgWork, nodes.length === 1 ? nodes[0].artSvg : undefined, brandWorn(c))
  const parts = keptParts(c, f, sentFigure, { kind: f.peek('kind'), concept: typeof f.peek('concept') === 'string' ? findConcept(c.fail, String(f.peek('concept'))).id : undefined, artSvg: sentSvg }, pictured, nodes)

  if (nodes.length > 1) tellWritten(c, nodes, f)
  const gains = partGained(c, scope, nodes)
  const grid = Math.max(1, c.doc.settings.gridSize)
  const room = noRoomMade()
  const searched = spotBudget(c, TOO_MUCH_SEARCHING_TO_LEAVE)
  let pictures: string | undefined
  const addressesGone: NodeItem[] = []
  for (const node of nodes) {
    const labelBefore = node.label
    // A label that is sent is laid as it came before the change, and after it with the prompt that the shape then says.
    if (label !== undefined) node.label = change ? label : labelKept(c, node, label)
    // Before the rest of the change: a "size" written in the same operation wins over the picture's.
    if (artSvg !== undefined) repaint(c, node, artSvg)
    const lay = parts !== undefined && !sized && pictured.came() !== undefined && liesFlat(node)
    if (parts !== undefined) {
      const kindWas = node.kind
      takeParts(node, parts, shapeThemeOf(c.doc))
      if (node.kind !== kindWas) wentWithKind(c, node)
    }
    change?.(node)
    if (label !== undefined && change) node.label = labelKept(c, node, label)
    // After the change: a shape that becomes a Diagram shape or a sticky note in this operation may take the link or the word with it.
    if (layLink(c, node, link, nameShape(node))) addressesGone.push(node)
    layLabelAs(c, node, labelAs, `${nameShape(node)} is not: leave "labelAs" out, or name sticky notes alone`)
    if (change || labelAs !== undefined) keepPicturesAtHome(c, node)
    if (label !== undefined) keepPicturesNamed(c, node, labelBefore)
    // After both: they are asked of the pictures that the note had.
    pictures = layAddedPictures(c, node, addPictures, `${nameShape(node)} is not: leave "addPictures" out, or name a sticky note`, labelAs === null)
    if (label !== undefined || change) sayColumns(c, node)
    // A figure stands on its base: reckoned again where its parts or its size came.
    if (lay) giveHeight(node)
    if (parts !== undefined || sized) standOnBase(node)
    // A shape that goes into a zone is placed there from where it stands, so that what stands in it goes along.
    if (x !== undefined && !zone) node.position.x = x
    if (z !== undefined && !zone) node.position.z = z
    if (x !== undefined || z !== undefined) warnMovedBefore(c, node)
    if (x !== undefined || z !== undefined || zone || leaveZone) putByHand(c.grownOver, scope.content, [node])
    if (zone) placeInZone(c, scope.content, zone, node, x !== undefined && z !== undefined ? { x, z } : null, grid, room)
    else if (leaveZone && zoneOf(scope.content, node)) takeOutOfZone(c, scope.content, node, grid, searched)
  }
  warnAddressesGone(c, addressesGone)
  explain?.(nodes.map((node) => node.id), [])
  phases?.(nodes.map((node) => node.id), [])
  if (zone) warnOutsideZone(c, zone, nodes)
  const built = nodes.length === 1 && (parts !== undefined || sized) ? builtParts(nodes[0], pictured.came()) : null
  const meaning = nodes.length === 1 && !every && typeof f.peek('concept') === 'string' && hasOwnBody(nodes[0]) ? meaningSaid(scope.content, nodes[0]) : undefined
  const behind = saidBehind(meaning, gains(), madeRoomSaid(room), picture.said(), pictures)
  return nodes.length === 1 && !every
    ? { op: 'updateShape', id: nodes[0].id, ...(built && { size: built.size, say: built.note }), ...(behind && { say: built?.note ? `${built.note} ${behind}` : behind }) }
    : { op: 'updateShape', ids: nodes.map((n) => n.id), ...(behind && { say: behind }) }
}

/**
 * A place that an operation gives a shape is the place of its diagram. Where the shape says another place from a
 * later phase on, that phase and those after it draw it there still: the answer says which phases the move is of.
 */
function warnMovedBefore(c: Context, node: NodeItem): void {
  const says = movedBeforeSays(c, node)
  if (says) c.warn(says)
}

/** What `warnMovedBefore` says of a moved shape; null where the shape says no other place from a later phase on. */
function movedBeforeSays(c: Context, node: NodeItem): string | null {
  const from = placeSaidFrom(c.doc, node, phasesOf(c.doc).at(-1)?.id ?? null)
  return from ? `${show(node.id)} stands in another place from ${quoted(from.name)} on: this move is of the phases before it.` : null
}

/**
 * A shape that an operation puts in a zone is laid in the zone of its diagram. Where a later phase draws the zone
 * elsewhere or in another size, the shape may lie outside it there: the answer says from which phase on, for the
 * first shapes one by one and then by a count.
 */
function warnOutsideZone(c: Context, zone: NodeItem, shapes: readonly NodeItem[]): void {
  const outside = liesOutsideFrom(c.doc, zone, shapes)
  for (const found of outside.slice(0, MOVED_BEFORE_SHOWN)) c.warn(outsideZoneSays(zone, found))
  const more = outside.length - MOVED_BEFORE_SHOWN
  if (more > 0) c.warn(`${counted(more)} more ${more === 1 ? 'shape lies' : 'shapes lie'} outside ${show(zone.id)} from a later phase on.`)
}

/**
 * What `warnOutsideZone` says of one shape: the zone, the first phase in which the shape lies outside it and where
 * to look. What to send is said only where sending it lays the shape in the zone there.
 */
function outsideZoneSays(zone: NodeItem, { shape, phase, placeReaches }: LiesOutside): string {
  const id = show(shape.id)
  const send = placeReaches ? `; give ${id} a "position" without "in" to stand in it there` : ''
  return `${show(zone.id)} stands elsewhere or is another size from ${quoted(phase.name)} on, and ${id} lies outside it there: the outline says where it stands${send}.`
}

/* ------------------------------------------------------- changes by rule */

/** For a rule that works in ONE diagram: a layer, a zone or a shape it names that is not there is a mistake, refused as any reference to one is. */
function strictIn(c: Context, scope: Scope, path: string): StrictLookups {
  return {
    layer: (reference, field) => resolveLayer(c, scope, reference, `${path}${field}`),
    zone: (reference, field) => resolveZone(c, scope, reference, `${path}${field}`),
    shape: (reference, field) => resolveShape(c, scope, reference, `${path}${field}`),
  }
}

/** Said of an operation that names a diagram and asks for every one. */
const EVERYWHERE_NAMES_NONE = '"everywhere" already means every diagram of the document: leave "diagram" out.'

const UPDATE_WHERE_EXAMPLE = '{ "op": "updateWhere", "shapes": { "concept": "database" }, "set": { "style": { "fill": "teal" } } }'
/** A rule is often sent as "where", which updateWhere does not take: the refusal says which of its fields take the rule and the change. */
const UPDATE_WHERE_ROADS: Roads = {
  ...ROADS,
  group: 'A section of the catalogue is "family" in a rule for shapes.',
  where: `Choose what to change with "shapes" (a rule for shapes) or "connectors" (a rule for connectors), in every diagram at once with "everywhere": true, and put the change in "set", like ${UPDATE_WHERE_EXAMPLE}.`,
}

const updateWhere: Handler = (c, f, scope) => {
  const shapes = f.object('shapes')
  const connectors = f.object('connectors')
  const set = f.object('set')
  const everywhere = f.boolean('everywhere') === true
  // A field of the rule or of the change that stands beside them is told its place, by what each of the two reads.
  if (connectors) {
    f.holds('connectors', (rule) => readConnectorFilter(rule, c.fail, 'connectors.'))
    f.holds('set', (change) => (readPhaseMarks(change, phaseDoor(c)), readConnectorChange(c, change)))
  } else {
    f.holds('shapes', (rule) => readShapeFilter(rule, c.fail, 'shapes.'))
    f.holds('set', (change) => (readPhaseMarks(change, phaseDoor(c)), readShapeChange(c, change, scope, () => [], pictureOnShapes(c, false), readKeeps(c, change))))
  }
  f.finish()
  if ((shapes === undefined) === (connectors === undefined)) {
    c.fail(`give either "shapes" (a rule for shapes) or "connectors" (a rule for connectors), like ${UPDATE_WHERE_EXAMPLE}. An empty rule, {}, matches all of them.`)
  }
  if (!set) return c.fail(`"set" is required: what to change on everything that matches, like ${UPDATE_WHERE_EXAMPLE}.`)
  if (everywhere && scope.diagramId !== null) c.fail(EVERYWHERE_NAMES_NONE)
  const scopes = everywhere ? allScopes(c.doc) : [scope]
  const ids: ID[] = []
  let pictureSaid: string | undefined
  const gained: string[] = []
  // Told at the door of the walk: each thing of each diagram that the rule is held against.
  for (const each of scopes) c.walking.work += RULE_THING_WORK * Object.keys(shapes ? each.content.nodes : each.content.edges).length
  // And at that door too, asked before the walk: the letters of the labels that the rule reads.
  const tellLetters = (lettersIn: (content: DiagramContent) => number): void => {
    const work = scopes.reduce((all, each) => all + ruleLettersWork(lettersIn(each.content)), 0)
    if (work === 0) return
    c.walking.work += work
    c.askTheCount()
  }

  if (shapes) {
    const rule = readShapeFilter(shapes, c.fail, 'shapes.')
    tellLetters((content) => lettersOfShapeRule(content, rule))
    // One count for the rule's patterns, whatever the diagrams asked: past its budget the operation is refused whole.
    const patterns = new PatternWork(c.fail, 'shapes.')
    // One asker for the rule, whatever the diagrams asked: the picture of its style is judged once.
    const picture = pictureOnShapes(c, false)
    if (everywhere && set.wrote('layer')) c.fail('"set.layer" names a layer of one diagram, so it cannot be used with "everywhere": name the diagram with "diagram" instead.')
    for (const each of scopes) {
      // The change is read once per diagram: a layer name in "set" is looked up where the shapes are.
      const fields = new Fields(set.source(), c.fail, 'set.', ROADS)
      let matches: NodeItem[] | undefined
      const matched = (): NodeItem[] => (matches ??= Object.values(each.content.nodes).filter(shapeTest(each.content, rule, everywhere ? undefined : strictIn(c, each, 'shapes.'), patterns)))
      const keeps = readKeeps(c, fields)
      const change = readShapeChange(c, fields, each, matched, picture, keeps)
      const phases = readPhases(c, fields, each)
      fields.finish()
      if (!change && !phases) return c.fail(`"set" changes nothing. For shapes it takes: ${SHAPE_CHANGE_FIELDS}. Beside a concept, "parts": "keep" keeps a shape as it was drawn.`)
      tellWritten(c, matched(), fields)
      const gains = change ? partGained(c, each, matched()) : () => ''
      for (const node of matched()) {
        if (change) {
          change(node)
          keepPicturesAtHome(c, node)
          sayColumns(c, node)
        }
        ids.push(node.id)
      }
      phases?.(matched().map((node) => node.id), [])
      gained.push(gains())
    }
    pictureSaid = saidBehind(...gained, picture.said()) || undefined
  } else if (connectors) {
    const rule = readConnectorFilter(connectors, c.fail, 'connectors.')
    tellLetters((content) => lettersOfConnectorRule(content, rule))
    const patterns = new PatternWork(c.fail, 'connectors.')
    // Where one connector goes in or comes out is said of that connector, never by a rule.
    const way = ['fromInside', 'toInside'].find((field) => Object.hasOwn(set.source(), field))
    if (way) c.fail(`"set.${way}" says the shape inside that one connector ${way === 'toInside' ? 'goes in at' : 'comes out of'}, so a rule cannot set it: use { "op": "updateConnector", "connector": …, "${way}": … } for each connector.`)
    const change = readConnectorChange(c, set)
    const marks = readPhaseMarks(set, phaseDoor(c))
    set.finish()
    if (!change && !marks) return c.fail(`"set" changes nothing. For connectors it takes: ${CONNECTOR_CHANGE_FIELDS}.`)
    // For each connector that gives heads back: how many of them somebody had chosen.
    const chose: number[] = []
    // The bands of a Sankey among the matches of every diagram: each keeps the font that it had, but for one that bore
    // a font where the change takes the font back. Both are counted, each in one line of the batch.
    for (const each of scopes) {
      const matches = Object.values(each.content.edges).filter(connectorTest(each.content, rule, everywhere ? undefined : strictIn(c, each, 'connectors.'), patterns))
      const bands = change?.font ? bandsAmong(c, each.content, matches) : undefined
      for (const edge of matches) {
        const givesBack = bands?.has(edge) === true && change?.fontOff === true && edge.style.font !== undefined
        if (givesBack) sayFontOffBand(c, each.diagramId, edge.id)
        else if (bands?.has(edge)) sayFontLeftOnBand(c, each.diagramId, edge.id)
        change?.lay(edge, each.content, bands?.has(edge) === true && !givesBack)
        ids.push(edge.id)
      }
      if (change && change.headsBack.length > 0) {
        for (const edge of matches) chose.push(chosenAmong(edge, change.headsBack).length)
        giveHeadsBack(c, each.content, matches, change.headsBack)
      }
      if (marks) layPhaseMarks(phaseDoor(c), marks, { nodes: [], edges: matches.map((edge) => edge.id) }, each.diagramId)
    }
    if (change && change.headsBack.length > 0 && ids.length > 0) return { op: 'updateWhere', ids, matched: ids.length, say: headsBackOfEachSays(change.headsBack, chose) }
  }
  if (ids.length === 0) {
    c.warn(`the rule matched nothing${everywhere ? ' in any diagram of the document' : ` in ${scope.where}`}, so nothing was changed. Read the outline for the concepts, kinds, layers and labels that are there.`)
  }
  return { op: 'updateWhere', ids, matched: ids.length, ...(pictureSaid && { say: pictureSaid }) }
}

const removeShape: Handler = (c, f, scope) => {
  const nodes = shapesOf(c, f, scope)
  f.finish()
  const ids = nodes.map((n) => n.id)
  return { op: 'removeShape', ids, ...dropShapes(c, scope, new Set(ids)), ...letGoOfWays(c.doc) }
}

/** Shapes that stand in named zones, each with the named zone that it was reached through. */
type InZones = ReadonlyMap<NodeItem, NodeItem>

const IN_NO_ZONE: InZones = new Map()

/**
 * What stands in the zones among the shapes named, to any depth, by the model's rule of what a zone holds
 * (`zoneContents`): each shape once and none that is named itself. `comes` says whether a shape goes along: one
 * that does not is `left`, and a zone that is left brings nothing. `room` is asked for each zone the moment it
 * joins the zones to ask, before any is asked: where it says no the walk ends with no answer.
 */
function standingInZones(content: DiagramContent, named: readonly NodeItem[], room: () => boolean, comes: (node: NodeItem) => boolean = () => true): { came: InZones; left: InZones } | null {
  const came = new Map<NodeItem, NodeItem>()
  const left = new Map<NodeItem, NodeItem>()
  const seen = new Set(named)
  const zones: Array<{ zone: NodeItem; through: NodeItem }> = []
  const joins = (zone: NodeItem, through: NodeItem): boolean => room() && zones.push({ zone, through }) > 0
  for (const node of named) if (node.kind === 'zone' && !joins(node, node)) return null
  for (let at = 0; at < zones.length; at++) {
    const { zone, through } = zones[at]
    for (const inside of zoneContents(content, zone)) {
      if (seen.has(inside)) continue
      seen.add(inside)
      if (!comes(inside)) left.set(inside, through)
      else {
        came.set(inside, through)
        if (inside.kind === 'zone' && !joins(inside, through)) return null
      }
    }
  }
  return { came, left }
}

/** Said by an operation alone in its batch that takes zones with what stands in them past the budget of arranging of a batch. */
export const TOO_MANY_ZONES_TAKEN = 'this one operation takes more zones with the shapes inside them than one batch may do. Name fewer zones, or leave "contents" out. Nothing is changed.'

/** What a batch spends at the most on counting, for its answers, the shapes that stand in a named zone and are not taken: a zone asked tells the shapes of its diagram. */
const ZONE_COUNT_WORK_AT_MOST = 2_000_000

/**
 * What goes with the named zones under "contents": each zone to ask tells the budget of arranging of the batch
 * the shapes of its diagram, as a zone that moves tells it (`planMoves`), and the operation is refused where
 * that budget is passed.
 */
function takenWithZones(c: Context, content: DiagramContent, named: readonly NodeItem[], comes?: (node: NodeItem) => boolean): { came: InZones; left: InZones } {
  const all = Object.keys(content.nodes).length
  const told = lineUpBudget(c, () => TOO_MANY_ZONES_TAKEN)
  const tell = (): boolean => {
    told(all)
    return true
  }
  return standingInZones(content, named, tell, comes) ?? { came: IN_NO_ZONE, left: IN_NO_ZONE }
}

/**
 * What stands in the named zones and is not taken, for the sentence of an answer. The count has a bound of its
 * own for a batch and refuses nothing: past it the answer says no count. Where no zone is named there is nothing
 * to count, and the shapes of the diagram are not counted either.
 */
function notTakenWithZones(c: Context, content: DiagramContent, named: readonly NodeItem[]): InZones {
  if (!named.some((node) => node.kind === 'zone')) return IN_NO_ZONE
  const all = Object.keys(content.nodes).length
  return standingInZones(content, named, () => (c.zonesCounted.work += all) <= ZONE_COUNT_WORK_AT_MOST)?.came ?? IN_NO_ZONE
}

/** The named zones that the shapes of such a table were reached through, as a sentence names them. */
function zonesOf(table: InZones): string {
  const zones = [...new Set(table.values())]
  return zones.length === 1 ? `zone ${nameShape(zones[0])}` : `the zones ${listedShapes(zones, 3)}`
}

const shapeCount = (count: number): string => `${count} ${count === 1 ? 'shape' : 'shapes'}`

/** What an answer says of the shapes that stand in named zones and were not taken, with the word that takes them. */
const notTakenSays = (left: InZones, were: string, to: string): string =>
  `${shapeCount(left.size)} ${left.size === 1 ? 'stands' : 'stand'} in ${zonesOf(left)} and ${were}: send "contents": true with this operation to ${to} ${left.size === 1 ? 'it' : 'them'} along.`

/** What an answer of moveToLayer says of the shapes that stand in a moved zone and may not move, with the way to move them. */
function heldInZonesSays(left: InZones): string {
  const one = left.size === 1
  const them = one ? 'it' : 'them'
  return `${shapeCount(left.size)} that ${one ? 'stands' : 'stand'} in ${zonesOf(left)} stayed, since ${one ? 'it' : 'they'} may not move (locked, or on a locked or hidden layer): ${listedShapes([...left.keys()])}. Name ${them} in "shapes" to move ${them} too.`
}

/**
 * What stands in a named zone is asked of the diagram: a shape that stands in the zone only as a later phase
 * draws it is neither taken nor counted. Where a later phase draws a named zone elsewhere or in another size the
 * answer says so, for the first such zone by its id and for the rest by a count.
 */
function warnOfLaterRiders(c: Context, named: readonly NodeItem[], were: 'taken' | 'counted'): void {
  const elsewhere = named.filter(isZone).flatMap((zone) => {
    const phase = elsewhereFrom(c.doc, zone)
    return phase ? [{ zone, phase }] : []
  })
  if (elsewhere.length === 0) return
  const [{ zone, phase }] = elsewhere
  const more = elsewhere.length - 1
  const others = more > 0 ? `, and ${counted(more)} more named ${more === 1 ? 'zone does' : 'zones do'} from a later phase on` : ''
  c.warn(`${show(zone.id)} stands elsewhere or is another size from ${quoted(phase.name)} on${others}: what stands in ${more > 0 ? 'them' : 'it'} only from then on was not ${were}.`)
}

const moveToLayer: Handler = (c, f, scope) => {
  const named = shapesOf(c, f, scope)
  const layer = resolveLayer(c, scope, f.peek('layer'), 'layer')
  const contents = f.boolean('contents') === true
  f.finish()
  // Asked before anything moves, of the zones that go: the model finds what stands in a zone on the zone's own layer.
  const going = named.filter((node) => node.layerId !== layer.id)
  const { came, left } = contents ? takenWithZones(c, scope.content, going, (node) => isNodeEditable(scope.content, node)) : { came: IN_NO_ZONE, left: notTakenWithZones(c, scope.content, going) }
  const nodes = [...named, ...came.keys()]
  warnOfLaterRiders(c, going, contents ? 'taken' : 'counted')
  for (const node of nodes) node.layerId = layer.id
  const said = [
    ...(came.size > 0 ? [`${shapeCount(came.size)} came with ${zonesOf(came)}.`] : []),
    ...(left.size === 0 ? [] : [contents ? heldInZonesSays(left) : notTakenSays(left, `stayed on ${left.size === 1 ? 'its' : 'their'} layer`, 'move')]),
  ]
  return { op: 'moveToLayer', ids: nodes.map((n) => n.id), id: layer.id, ...(said.length > 0 ? { say: said.join(' ') } : {}) }
}

/**
 * Splits a layer as "Split layer" of the layers pane does: `planLayerSplit` and `applyLayerSplit` of the model
 * are the one implementation, the store's `splitLayer` and this operation its two callers. What the plan refuses
 * is settled here before it, so that a refusal names what is there and the operation that helps; the one thing
 * left for the plan to refuse is a split that would take every shape of the layer. A named shape of another
 * layer, which a hand's split leaves untouched, is refused: an operation is not guessed at. Each split tells the
 * budget of arranging of its batch what a move of the layer tells it (`LAYER_MOVE_READINGS`): it walks the shapes
 * of its diagram and reckons the sheets, so a batch of splits is stopped where a batch of moves is.
 */
const splitLayer: Handler = (c, f, scope) => {
  const { content } = scope
  const layer = resolveLayer(c, scope, f.peek('layer'), 'layer')
  const asked = f.peek('shapes')
  const list = asked === undefined ? [] : Array.isArray(asked) && asked.length > 0 ? asked : c.fail(`"shapes" must be a list of one or more shape ids or labels, not ${Array.isArray(asked) ? 'an empty list' : show(asked)}: leave it out for an empty layer beside the layer.`)
  const written = f.text('name', { max: NAME_MAX, empty: false, kept: 'name' })?.replace(/\s+/g, ' ').trim()
  if (layer.locked) c.fail(`layer ${nameLayer(layer)} is locked, so splitLayer cannot split it: unlock it before with { "op": "updateLayer", "layer": ${JSON.stringify(layer.id)}, "locked": false }.`)
  if (content.layers.length >= MAX_LAYERS) c.fail(`a diagram holds ${MAX_LAYERS} layers at most, and a split adds one: merge two of them with mergeLayers or remove one with removeLayer first.`)
  tellSankeyWork(c, content, LAYER_MOVE_READINGS)
  const named = [...shapesListed(c, scope, list)]
  const elsewhere = named.find((node) => node.layerId !== layer.id)
  if (elsewhere) {
    const stands = content.layers.find((other) => other.id === elsewhere.layerId)
    c.fail(`"shapes" names ${nameShape(elsewhere)}, which stands on layer ${stands ? nameLayer(stands) : elsewhere.layerId} and not on ${nameLayer(layer)}, the layer to split: leave it out, or bring it there first with { "op": "moveToLayer", "shapes": [${JSON.stringify(elsewhere.id)}], "layer": ${JSON.stringify(layer.id)} }.`)
  }
  if (written !== undefined) uniqueLayerName(c, scope, written)
  const id = idFor(c, f, scope, 'l')
  f.finish()
  const split = planLayerSplit(content, layer.id, named.map((node) => node.id))
  if ('refusal' in split) {
    return c.fail(`"shapes" names every shape of layer ${nameLayer(layer)}, and a split leaves one on it at the least: name fewer, leave "shapes" out for an empty layer beside it, or move the layer whole with { "op": "updateLayer", "layer": ${JSON.stringify(layer.id)}, "moveBy": { "x": … } }.`)
  }
  // The plan holds two names apart to the letter, an operation finds a layer by its name whatever its capitals.
  const alike = written === undefined ? content.layers.find((other) => normal(other.name) === normal(split.name)) : undefined
  if (alike) c.fail(`the new layer would be called ${show(split.name)}, and layer ${nameLayer(alike)} bears that name but for its capitals: say what to call it with "name".`)
  applyLayerSplit({ layers: content.layers, nodes: content.nodes, settings: c.doc.settings }, { ...split, name: written ?? split.name }, id)
  const half = content.layers[content.layers.indexOf(layer) + 1]
  const went = split.goes.length
  const said = [
    went === 0 ? `the new layer ${nameLayer(half)} stands beside it and is empty` : `${counted(went)} ${went === 1 ? 'shape' : 'shapes'} went to the new layer ${nameLayer(half)} beside it`,
    ...(split.locked > 0 ? [stayedSays(split.locked)] : []),
  ]
  return { op: 'splitLayer', id, ids: split.goes, ...(split.locked > 0 ? { stayed: split.locked } : {}), say: `Split layer ${nameLayer(layer)}: ${said.join(', and ')}.` }
}

function isCompass(side: AnchorSide | undefined): boolean {
  return side === 'n' || side === 's' || side === 'e' || side === 'w'
}

function offsetNeedsSide(offset: string, side: string, current: AnchorSide): string {
  return `"${offset}" says where along a side the connector attaches, so it needs "${side}" to be n, s, e or w (it is "${current}"). Give "${side}" as well, or leave "${offset}" out.`
}

/** Why a place along the line is refused for a connector with no label: the app moves no text that is not there. */
function alongNeedsLabel(which: string): string {
  return `"labelAlong" says where a connector's label stands along its line, and ${which} has no label. Give "label" as well, or leave "labelAlong" out.`
}

/** A place along the line as it is stored: five decimals, as the app writes the place of a label a person dragged. */
function tidyAlong(along: number): number {
  return Math.round(along * 1e5) / 1e5
}

/** The label's place for the answer of an operation that wrote it: put it there, or turned it round with the connector. */
function alongWritten(edge: EdgeItem, wrote: boolean): { labelAlong?: number } {
  return wrote && edge.labelAlong !== undefined ? { labelAlong: edge.labelAlong } : {}
}

/**
 * What an operation says a connector means: a word of the model's one table, to the letter; null where the field
 * is null, nothing where it is not written. `takesOff`: null takes the word off in this operation, so an empty or
 * a blank text is refused with that way.
 */
function readMeans(c: Context, f: Fields, takesOff: boolean): LineMeaning | null | undefined {
  if (f.isNull('means')) return null
  const sent = f.peek('means')
  if (takesOff && typeof sent === 'string' && sent.trim() === '') {
    return c.fail(`${show(f.path('means'))} must be one of ${LINE_MEANINGS.map((word) => `"${word}"`).join(', ')}, not ${show(sent)}: send null to take off what the connector means.`)
  }
  return f.oneOf('means', LINE_MEANINGS)
}

/** The fields that change any number of connectors at once (updateConnector, updateWhere). */
const CONNECTOR_CHANGE_FIELDS = 'label, means, routing, fromSide, toSide, fromOffset, toOffset, style, flow, factory, phase, until'

/** Reads those fields and returns what they do to one connector of a diagram, or null when none of them was given. */
/**
 * What a change says of a connector: `lay` writes its fields, and `headsBack` names the arrowheads that it gives
 * back to the app (`giveHeadsBack`, after the fields are laid on every connector of the change).
 */
interface ConnectorChange {
  /** Lays the change on a connector; one whose `fontStays` takes every word of it but the font. */
  lay: (edge: EdgeItem, content: DiagramContent, fontStays?: boolean) => void
  headsBack: readonly HeadField[]
  /** True where the change says a font, to set or to take back. */
  font: boolean
  /** True where the font that the change says is "none" or null: the usual font back. */
  fontOff: boolean
}

/**
 * Those of the connectors of one diagram that are bands of a Sankey and so take no font. A diagram that holds
 * no Sankey has none and is not read; elsewhere the diagram is read once for all of them, and the reading is
 * told to the budget of arranging of the batch.
 */
function bandsAmong(c: Context, content: DiagramContent, edges: readonly EdgeItem[]): ReadonlySet<EdgeItem> {
  if (edges.length === 0 || sankeysHeld(content) === 0) return new Set()
  tellSankeyWork(c, content, 1)
  const taking = new Set(connectorsTakingFont(content, edges))
  return new Set(edges.filter((edge) => !taking.has(edge)))
}

/** The fields of an updateConnector that says no more than a look: the connector, its diagram and a style. */
const RESTYLE_FIELDS: readonly string[] = ['op', 'connector', 'diagram', 'style']

/** True for an operation that writes nothing but the style of one connector: no connector is read as another kind for it. */
function restylesAConnector(name: string, raw: Readonly<Record<string, unknown>>): boolean {
  return name === 'updateConnector' && Object.keys(raw).every((key) => RESTYLE_FIELDS.includes(key))
}

/**
 * Gives those arrowheads of the connectors back to the app: nobody says them any longer, and each is the head of
 * what its connector is read as now. The diagram is copied once for all of them, and only where one of them is
 * read by the drawing (`headsAsMade`): a head changes nothing of what a connector is read as. While one restyle
 * of a connector follows another the copy is the batch's (`Context.headsRead`), so the model reads it once.
 */
function giveHeadsBack(c: Context, content: DiagramContent, edges: readonly EdgeItem[], fields: readonly HeadField[]): void {
  if (fields.length === 0) return
  let copy = c.headsRead?.get(content)
  const read = (): DiagramContent => {
    if (!copy) {
      copy = asItStands(content)
      c.headsRead?.set(content, copy)
    }
    return copy
  }
  for (const edge of edges) {
    forgetHeadsSaid(edge, fields)
    const made = headsAsMade(read, edge, c.interface)
    for (const field of fields) edge.style[field] = made[field]
  }
}

const END_OF: Record<HeadField, string> = { arrowStart: 'start', arrowEnd: 'end' }

/** The heads among those that somebody had chosen for the connector. */
const chosenAmong = (edge: EdgeItem, fields: readonly HeadField[]): readonly HeadField[] => headFieldsSaid(edge).filter((field) => fields.includes(field))

/** The heads at those ends of a connector as they stand, each in quotes. */
const headsNow = (edge: EdgeItem, fields: readonly HeadField[]): string => fields.map((field) => `"${edge.style[field]}"`).join(' and ')

/**
 * What the answer says of the arrowheads that one connector gave back to the app: of those that somebody had
 * chosen (`chosen`) that they are chosen no longer, and of the others that nobody had chosen them.
 */
function headsBackSays(edge: EdgeItem, fields: readonly HeadField[], chosen: readonly HeadField[]): string {
  const others = fields.filter((field) => !chosen.includes(field))
  return [wereChosenSays(edge, chosen), nobodyChoseSays(edge, others)].filter((sentence) => sentence !== '').join(' ')
}

function wereChosenSays(edge: EdgeItem, fields: readonly HeadField[]): string {
  if (fields.length === 0) return ''
  return fields.length > 1
    ? `The arrowheads at its start and its end are no longer chosen ones: they are ${headsNow(edge, fields)} now, as the app draws this connector.`
    : `The arrowhead at its ${END_OF[fields[0]]} is no longer a chosen one: it is ${headsNow(edge, fields)} now, as the app draws this connector.`
}

function nobodyChoseSays(edge: EdgeItem, fields: readonly HeadField[]): string {
  if (fields.length === 0) return ''
  return fields.length > 1
    ? `Nobody had chosen the arrowheads at its start and its end: they are ${headsNow(edge, fields)}, as the app draws this connector.`
    : `Nobody had chosen the arrowhead at its ${END_OF[fields[0]]}: it is ${headsNow(edge, fields)}, as the app draws this connector.`
}

/**
 * The same of the connectors that a rule matched: `chose` holds, for each of them, how many of those heads
 * somebody had chosen. Where not every one of them had all of those chosen, the answer counts the ones that had.
 */
function headsBackOfEachSays(fields: readonly HeadField[], chose: readonly number[]): string {
  const both = fields.length > 1
  if (chose.every((count) => count === fields.length)) {
    return both
      ? 'The arrowheads at the start and the end of each are no longer chosen ones: each is as the app draws its connector.'
      : `The arrowhead at the ${END_OF[fields[0]]} of each is no longer a chosen one: each is as the app draws its connector.`
  }
  const where = both ? 'the start or the end' : `the ${END_OF[fields[0]]}`
  const held = chose.filter((count) => count > 0).length
  if (held === 0) return `Nobody had chosen ${both ? 'an' : 'the'} arrowhead at ${where} of any of them: each is as the app draws its connector.`
  if (chose.length === 1) return `It had a chosen arrowhead at ${where}, which is no longer chosen: it is as the app draws its connector.`
  return `${held} of the ${chose.length} had a chosen arrowhead at ${where}, which is no longer chosen: each of the ${chose.length} is as the app draws its connector.`
}

function readConnectorChange(c: Context, f: Fields): ConnectorChange | null {
  const label = f.text('label', { max: LABEL_MAX, kept: 'label' })
  const means = readMeans(c, f, true)
  const routing = f.oneOf('routing', ROUTINGS)
  const sourceSide = f.oneOf('fromSide', SIDES)
  const targetSide = f.oneOf('toSide', SIDES)
  const clearSourceOffset = f.isNull('fromOffset')
  const sourceOffset = f.number('fromOffset', -1, 1)
  const clearTargetOffset = f.isNull('toOffset')
  const targetOffset = f.number('toOffset', -1, 1)
  f.holds('style', readConnectorStyle)
  const styleFields = f.object('style')
  // null for an arrowhead gives it back to the app: whoever lays the change does so after its fields (`giveHeadsBack`).
  const headsBack = HEAD_FIELDS.filter((field) => styleFields?.isNull(field) === true)
  const style = readConnectorStyle(styleFields)
  const flow = readConnectorFlow(f)
  const clearFactory = f.isNull('factory')
  f.holds('factory', (run) => readEdgeFactory(c, run))
  const factoryFields = f.object('factory')
  const factory = readEdgeFactory(c, factoryFields)
  const given = [label, means, routing, sourceSide, targetSide, sourceOffset, targetOffset, style, flow, factory].some((value) => value !== undefined) || clearSourceOffset || clearTargetOffset || clearFactory
  if (!given) return null
  const font = style !== undefined && 'font' in style
  const fontOff = font && style.font === undefined
  const lay: ConnectorChange['lay'] = (edge, content, fontStays = false) => {
    if (label !== undefined) edge.label = label
    // An emptied text forgets where a person put it along the line, as in the app (`setEdgeLabel`): one set later stands where the router puts it.
    // Spaces alone are no text either: the app cleans a text before it asks, and the stage draws none of them.
    if (label?.trim() === '') delete edge.labelAlong
    if (means === null) delete edge.means
    else if (means !== undefined) edge.means = means
    if (routing !== undefined) edge.routing = routing
    if (sourceSide !== undefined) edge.source.side = sourceSide
    if (targetSide !== undefined) edge.target.side = targetSide
    if (sourceOffset !== undefined) {
      if (!isCompass(edge.source.side)) c.fail(offsetNeedsSide('fromOffset', 'fromSide', edge.source.side))
      edge.source.offset = sourceOffset
    }
    if (targetOffset !== undefined) {
      if (!isCompass(edge.target.side)) c.fail(offsetNeedsSide('toOffset', 'toSide', edge.target.side))
      edge.target.offset = targetOffset
    }
    // An offset is a place along a compass side: it goes when asked to, and with the side it belonged to.
    if (clearSourceOffset || !isCompass(edge.source.side)) delete edge.source.offset
    if (clearTargetOffset || !isCompass(edge.target.side)) delete edge.target.offset
    if (style) layStyle(edge.style, fontStays ? withoutFont(style) : style)
    noteHeadsSaid(edge, style)
    noteDashSaid(edge, style)
    noteMovement(c, edge.id, style)
    if (flow) edge.flow = { ...edge.flow, ...flow }
    noteDataFlow(c.warnings, flow)
    if (clearFactory) delete edge.factory
    else if (factory) mergeFactory(edge, factory)
    // A share or a role that was written is held against what the connector now is.
    if (factory && factoryFields && ('share' in factory || 'role' in factory)) shareFits(c, content, edge, edge.factory?.share, undefined, factoryFields.path('share'))
  }
  return { lay, headsBack, font, fontOff }
}

/** A written style of a connector without its word of the font: what a band of a Sankey is laid with. */
function withoutFont(style: Partial<EdgeStyle>): Partial<EdgeStyle> {
  const { font: _stays, ...rest } = style
  return rest
}

/* ----------------------------------------- the shape inside that an end says */

/** What no connector goes in at or comes out of: these hold or say something, and do no work. */
const NO_WAY: Partial<Record<ShapeKind, string>> = { zone: 'a zone', text: 'a text', note: 'a note', image: 'a picture' }

/**
 * The shape that "fromInside" or "toInside" names: a shape of the diagram that `outer` opens, by its id or its
 * label, looked up as every shape is. Refused, saying what is there: where `outer` has no diagram inside, where
 * that diagram has no such shape, where several of its shapes share the label, and where the shape is a zone, a
 * text, a note or a picture.
 */
function wayShape(c: Context, outer: NodeItem, reference: unknown, field: 'fromInside' | 'toInside'): NodeItem {
  const inner = outer.explodesTo ? c.doc.diagrams?.[outer.explodesTo] : undefined
  if (!inner) return c.fail(`${sayShape(outer)} has no diagram inside, so "${field}" names nothing. Open one with createSubDiagram, or leave "${field}" out.`)
  if (typeof reference !== 'string' || reference.trim() === '') return c.fail(`"${field}" must be the id or the label of a shape inside ${sayShape(outer)}, not ${show(reference)}.`)
  const found = shapesCalled(c, inner, reference)
  // A label that several shapes inside share is refused as a shared label is everywhere.
  if (found.length > 1) return resolveShape(c, subScope(inner), reference, field)
  const does = field === 'toInside' ? 'go in at' : 'come out of'
  if (found.length === 0) {
    // Each as the line of a shape inside names it: two that read alike as said are told apart by their ids.
    const inside = Object.values(inner.nodes)
    const there = inside.filter((node) => NO_WAY[node.kind] === undefined).map(saidApart(inside))
    return c.fail(`No shape ${show(reference)} inside ${sayShape(outer)}. ${there.length > 0 ? `Inside it: ${listed(there, 3)}.` : `Its diagram inside, ${show(inner.name)} (${inner.id}), has no shape a connector can ${does} yet.`}`)
  }
  const what = NO_WAY[found[0].kind]
  if (what) return c.fail(`${sayShape(found[0])} is ${what}: a connector cannot ${does} it.`)
  return found[0]
}

/** What "fromInside" and "toInside" wrote in connect or updateConnector, and what the two ends said before. */
interface Ways {
  /** For each end: the shape inside it is to say, null to take what it says off, undefined where its field was not written. */
  source: NodeItem | null | undefined
  target: NodeItem | null | undefined
  was: { source: ID | undefined; target: ID | undefined }
}

/**
 * Reads the two fields. `at` are the shapes the two ends are at once the operation is done (for an end that is
 * given another shape, that shape): the shape named is looked for in the diagram THAT shape opens.
 */
function readWays(c: Context, f: Fields, at: { source: NodeItem; target: NodeItem }, edge?: EdgeItem): Ways {
  const read = (field: 'fromInside' | 'toInside', outer: NodeItem): NodeItem | null | undefined => {
    if (!f.wrote(field)) return undefined
    return f.isNull(field) ? null : wayShape(c, outer, f.peek(field), field)
  }
  return { source: read('fromInside', at.source), target: read('toInside', at.target), was: { source: edge?.source.inside, target: edge?.target.inside } }
}

/**
 * What an end says of the shape inside, for the sentence of the operation that set it. One rule, the engine's
 * (I9, I17): a way counts in a run only when the shape inside takes part in it. A shape that takes no part is
 * written all the same (the document may hold it: a wrap writes such ends and Unwrap reads them), and the
 * sentence says what a run will do. Nothing is said of a run for a person who works in Basic, nor of a document
 * with no AI factory part.
 */
function wayWords(c: Context, scope: Scope, edge: EdgeItem, end: 'source' | 'target', now: string): string {
  const at = edge[end]
  const outer = scope.content.nodes[at.nodeId]
  const inner = outer?.explodesTo ? c.doc.diagrams?.[outer.explodesTo] : undefined
  const shape = at.inside !== undefined && inner && Object.hasOwn(inner.nodes, at.inside) ? inner.nodes[at.inside] : undefined
  // An end that says nothing: the app chooses where a connector goes in only where there is an inside to go into.
  if (!shape || !inner) return end === 'source' ? 'no longer says where it comes out' : inner ? `${now}goes in where the app chooses` : 'no longer says where it goes in'
  const says = end === 'target' ? `${now}goes in at ${sayShape(shape)}` : `${now}comes out of ${sayShape(shape)}`
  if (c.interface !== 'factory' || c.doc.factory === undefined || resolveNodeFactory(asItStands(inner), shape).role !== 'none') return says
  // No run takes a relation, nor a connector at a shape that takes no part itself: of those nothing is said of a
  // run, as the engine says nothing of them (it reads such a connector as a relation, whatever its ends say).
  const read = asItStands(scope.content)
  const role = resolveEdgeFactory(read, edge).role
  if (role === 'link' || [edge.source.nodeId, edge.target.nodeId].some((id) => resolveNodeFactory(read, scope.content.nodes[id]).role === 'none')) return says
  const uses = role === 'uses'
  // A call out of a shape with a diagram inside is then that shape's own, which it never makes (the engine's I2).
  const leaves = uses ? `${sayShape(outer)} holds it for its whole visit` : role === 'call' ? `${sayShape(outer)} makes no call of its own, so the call is not made` : `work leaves ${sayShape(outer)} when the inside is done`
  const instead = end === 'target' ? (uses ? `a run uses ${sayShape(outer)} itself` : 'a run goes in where the app chooses') : leaves
  return `${says}, which takes no part in a run: ${instead}`
}

/** The two shapes of a connector as a sentence says them: `"Tests" to "Merge"`, and of a loop `"Tests" to itself`. */
function endsSaid(scope: Scope, edge: EdgeItem): string {
  return `${sayShape(scope.content.nodes[edge.source.nodeId])} to ${farEndSaid(edge, sayShape(scope.content.nodes[edge.target.nodeId]))}`
}

/** What a sentence says of the logic of a connector from a shape to itself: `it says "while"`, and nothing where it says none. */
function loopCalled(edge: EdgeItem): string {
  const logic = loopLogicOf(edge)
  return logic === undefined ? '' : `it says "${logic}"`
}

/** What a sentence's head goes on with after a colon: nothing where there is nothing to say. */
const afterAColon = (said: string | undefined): string => (said ? `: ${said}` : '')

/** How the sentence about a connector that was made begins: the two shapes it joins and its id, and the logic it says. */
function connectedHead(scope: Scope, edge: EdgeItem): string {
  return `Connected ${endsSaid(scope, edge)} (${edge.id})${afterAColon(loopCalled(edge))}`
}

/**
 * How the sentence about a connector that was changed begins: its id and the two shapes it joins now.
 * `called`: what the sentence calls it, where this operation made it a loop or changed what the loop says.
 */
function updatedHead(scope: Scope, edge: EdgeItem, called?: string): string {
  return `Updated ${edge.id} (${endsSaid(scope, edge)})${afterAColon(called)}`
}

/**
 * Writes what the two fields said onto the ends, and answers the operation's sentence where an end says a shape
 * inside or no longer says the one it said: nothing where no end says or said anything, so that every answer in
 * a drawing with no way said is what it was. `reversed`: the operation swapped the ends after the fields were
 * read, so "toInside" is of the end the connector now starts from (`reverse` swaps the ends whole: a way in
 * becomes a way out). `made`: the connector is new. `called`: what the sentence calls a connector that stood,
 * where the operation made it a loop or changed what the loop says (`updatedHead`).
 */
function writeWays(c: Context, scope: Scope, edge: EdgeItem, ways: Ways, reversed: boolean, made = false, called?: string): { say?: string } {
  const other = { source: 'target', target: 'source' } as const
  for (const end of ['source', 'target'] as const) {
    const way = ways[end]
    if (way === undefined) continue
    const at = edge[reversed ? other[end] : end]
    // The place on the shape inside is a person's, for the shape the end said: with another shape or none, the app chooses it again.
    if (way === null || at.inside !== way.id) delete at.insideAt
    if (way === null) delete at.inside
    else at.inside = way.id
  }
  // What is told of an end as it is now: the shape the operation wrote on it, what it no longer says (the
  // operation took it off, or gave the end another shape), and what it says in its new place after a swap (a way
  // in is then a way out). An end that said nothing and says nothing is as it was: nothing is told of it.
  const told = (['source', 'target'] as const).filter((end) => {
    if (made) return edge[end].inside !== undefined
    const had = reversed ? other[end] : end
    return Boolean(ways[had]) || edge[end].inside !== ways.was[had] || (reversed && edge[end].inside !== undefined)
  })
  if (told.length === 0) return {}
  // After a swap the end the connector starts from is the end "toInside" was of. Where "toInside": null took its
  // way off in the same operation and the connector never said where it comes out, what it no longer says is
  // where it goes in.
  const tookWayIn = reversed && ways.target === null && ways.was.target !== undefined && ways.was.source === undefined && edge.source.inside === undefined
  const parts = told.map((end) => (tookWayIn && end === 'source' ? 'no longer says where it goes in' : wayWords(c, scope, edge, end, made ? '' : 'now ')))
  const head = made ? connectedHead(scope, edge) : updatedHead(scope, edge, called)
  const both = parts.length === 2 && !parts[0].includes(':') && (made || parts[0].startsWith('now ')) ? `${parts[0]} and ${parts[1].replace(/^now /, '')}` : parts.join('; it ')
  return { say: `${head}; it ${both}.` }
}

/**
 * Lets go, in place, of every end of every diagram that says a shape inside which is not a shape of the diagram
 * its shape opens (the store's rule in the app, by the model's `insideShape`): after shapes were removed, a
 * shape lost its diagram or was pointed at another, or a diagram left the document. Answers one sentence for
 * the operation that caused it, as the app's toast counts it, and nothing when no end had to let go.
 */
function letGoOfWays(doc: ArchDocument): { say?: string } {
  const connectors = new Set<string>()
  let goesIn = false
  let comesOut = false
  for (const each of allScopes(doc)) {
    for (const edge of Object.values(each.content.edges)) {
      for (const end of ['source', 'target'] as const) {
        const at = edge[end]
        if (at.inside === undefined || insideShape(doc, each.content, at)) continue
        delete at.inside
        delete at.insideAt
        connectors.add(`${each.diagramId ?? ''}/${edge.id}`)
        if (end === 'target') goesIn = true
        else comesOut = true
      }
    }
  }
  if (connectors.size === 0) return {}
  if (connectors.size > 1) return { say: `${connectors.size} connectors no longer say where they go in or come out.` }
  return { say: `1 connector no longer says ${goesIn && comesOut ? 'where it goes in or comes out' : goesIn ? 'where it goes in' : 'where it comes out'}.` }
}

/**
 * What an operation that would leave a loop on a zone is told: one that joins a zone to itself, and one that
 * makes a zone of a shape that wears a loop. A loop that a person or a file laid on a zone stands as it is.
 */
const NO_LOOP_ON_A_ZONE = 'An operation connects no zone to itself.'

/**
 * Refuses a change that has just made a zone of a shape that wears a loop; `by` is the field and the value that
 * made it one. A shape that was a zone before the change is not asked.
 */
function noZoneRoundALoop(c: Context, scope: Scope, node: NodeItem, by: string): void {
  const loop = Object.values(scope.content.edges).find((edge) => isLoop(edge) && edge.source.nodeId === node.id)
  if (loop) c.fail(`${by} would leave a zone connected to itself: ${nameShape(node)} is connected to itself (${loop.id}). ${NO_LOOP_ON_A_ZONE} Remove that connector first (removeConnector), or leave the shape as it is.`)
}

/** What the answer adds about a new loop that nothing says a role of: the rules read it as a relation, and how it becomes more. */
const NOTHING_TRAVELS_YET = 'Nothing travels round it in a run yet: it is a relation unless its "factory" says a "role" ("flow" for a hand-off, "call" for a call).'

/**
 * The sentence about a loop that this operation made, or whose logic it said or took off: `said`, and for a
 * person who works in AI factory that no work goes round it, where neither the operation nor the connector says
 * what it is in a run and the rules read it as a relation. `role` answers what they read it as.
 */
function loopSays(c: Context, edge: EdgeItem, said: string, role: () => LinkRole): string {
  const idle = c.interface === 'factory' && edge.factory?.role === undefined && role() === 'link'
  return idle ? `${said} ${NOTHING_TRAVELS_YET}` : said
}

/** What an operation says of a loop's logic: a word of the model's one table, null to take it off, nothing where the field is not written. */
function readLogic(f: Fields): LoopLogic | null | undefined {
  return f.isNull('logic') ? null : f.oneOf('logic', LOOP_LOGIC_KINDS)
}

/** What is said of a connector whose word went with the loop that it was. */
const saysItsLogicNoMore = (scope: Scope, edge: EdgeItem, said: LoopLogic): string =>
  `${edge.id} no longer says "${said}": it joins two shapes now (${bothShapes(scope, edge)}), and only a connector from a shape to itself says its logic.`

/** Why `logic` is refused on a connector between two shapes: `joins` says which two and how they came to be two, `cure` what would work. */
function logicNeedsALoop(joins: string, cure: string): string {
  return `"logic" cannot be said here: ${joins}. A connector says its logic only where it joins a shape to itself. ${cure}`
}

/** The two shapes a connector joins, as a refusal names them. */
function bothShapes(scope: Scope, edge: EdgeItem): string {
  return `${nameShape(scope.content.nodes[edge.source.nodeId])} and ${nameShape(scope.content.nodes[edge.target.nodeId])}`
}

/**
 * Lays one change that the app's own choice of a loop's logic lays, on the working copy, as the app's store
 * lays it: such a change holds a text, a look, a data flow and what the connector or its shape is in a run.
 * An arrowhead that an operation or a person said is no part of the look (`saidHeads`): it stands as it was said.
 */
function layStep(content: DiagramContent, step: LoopStep): void {
  if ('node' in step) {
    mergeFactory(content.nodes[step.node], step.patch.factory)
    return
  }
  const edge = content.edges[step.edge]
  const { label, style, flow, factory } = step.patch
  if (label !== undefined) {
    edge.label = label
    // An emptied text forgets where a person put it along the line, as in the app.
    if (label === '') delete edge.labelAlong
  }
  if (style) Object.assign(edge.style, style, saidHeads(edge))
  if (flow) edge.flow = { ...edge.flow, ...flow } as EdgeItem['flow']
  if (factory) mergeFactory(edge, factory)
}

/**
 * Lays what a loop says of its logic from now on: `logic` is a word of the table, or null for nothing; `said`
 * is the word it said before. For a person who works in AI factory it lays what the app's own choice "Loop"
 * lays, by the functions that choice calls: "while" makes the loop go round in a run, and any other value
 * takes off a loop that said "while" the hand-off that is to the letter what "while" lays; one that holds more
 * stays. Answers what was laid, what was taken off and what stays, as the choice's own message says it, with
 * the shape named as a warning names one (a label is read as a label); '' where there is nothing to say.
 */
function layLogic(c: Context, scope: Scope, edge: EdgeItem, logic: LoopLogic | null, said: LoopLogic | undefined): string {
  if (logic === null) delete edge.logic
  else edge.logic = logic
  if (c.interface !== 'factory') return ''
  const named = (shape: ID): string => nameShape(scope.content.nodes[shape])
  if (logic === 'while') {
    const plan = whileLays(asItStands(scope.content), edge.id)
    // Said again where nothing more is to lay: nothing is said a second time.
    if (!plan || (plan.steps.length === 0 && said === 'while')) return ''
    for (const step of plan.steps) layStep(scope.content, step)
    return whileLaidSays(plan.laid, named(plan.laid.shape))
  }
  const back = said === 'while' ? whileLeft(asItStands(scope.content), edge.id) : null
  if (!back) return ''
  for (const step of back.steps) layStep(scope.content, step)
  return whileLeftSays(back.left, named(back.left.shape))
}

const connect: Handler = (c, f, scope) => {
  const from = resolveShape(c, scope, f.peek('from'), 'from')
  const to = resolveShape(c, scope, f.peek('to'), 'to')
  const label = f.text('label', { max: LABEL_MAX, kept: 'label' })
  // Where the label stands along the line (`EdgeItem.labelAlong`): the place is the label's, so it needs one.
  const along = f.number('labelAlong', 0, 1)
  if (along !== undefined && (label ?? '').trim() === '') c.fail(alongNeedsLabel('this connector'))
  const routing = f.oneOf('routing', ROUTINGS)
  const sourceSide = f.oneOf('fromSide', SIDES)
  const targetSide = f.oneOf('toSide', SIDES)
  const sourceOffset = f.number('fromOffset', -1, 1)
  const targetOffset = f.number('toOffset', -1, 1)
  if (sourceOffset !== undefined && !isCompass(sourceSide)) c.fail(offsetNeedsSide('fromOffset', 'fromSide', sourceSide ?? 'auto'))
  if (targetOffset !== undefined && !isCompass(targetSide)) c.fail(offsetNeedsSide('toOffset', 'toSide', targetSide ?? 'auto'))
  f.holds('style', readConnectorStyle)
  const styleFields = f.object('style')
  const written = readConnectorStyle(styleFields)
  // A font that the operation says by a word: null says nothing on a new connector.
  const fontSaid = written !== undefined && 'font' in written && styleFields?.isNull('font') !== true
  // A new connector has no size, no colour of its text, no glow, no movement, no word for its plate and no font to give back: null says nothing there.
  if (written) for (const key of ['fontSize', ...CONNECTOR_TEXT_COLOURS, 'glow', 'animate', 'textPlate', 'font'] as const) if (written[key] === undefined) delete written[key]
  // On a new connector true is the usual flow: it is made as one of which no flow is said.
  const usualFlow = f.peek('flow') === true
  const flow = usualFlow ? undefined : readConnectorFlow(f)
  f.holds('factory', (run) => readEdgeFactory(c, run))
  const factoryFields = f.object('factory')
  const factory = readEdgeFactory(c, factoryFields)
  const role = factory?.role as LinkRole | undefined
  const waypoints = readWaypoints(c, f)
  const explain = readExplained(c, f, scope)
  const logic = readLogic(f)
  const means = readMeans(c, f, false)
  // For a person who works in Basic a connector is drawn as it always was: one made with a role gets that
  // role's look, once, and what the op says about the look itself wins (ai-factory-spec.md, 2.10). One that
  // says what it means keeps the head at its end, which shows which way it reads.
  const style = c.interface === 'factory' || role === undefined ? written : { ...(means ? edgeLookForRoleWithMeaning(role) : edgeLookForRole(role)), ...written }
  const amount = f.number('value', 0, SANKEY_LIMITS.amount)
  const back = f.boolean('back') ?? false
  if (from.id === to.id && from.kind === 'zone') c.fail(`"from" and "to" are the same zone (${nameShape(from)}). ${NO_LOOP_ON_A_ZONE}`)
  if (logic && from.id !== to.id) c.fail(logicNeedsALoop(`"from" and "to" are two shapes (${nameShape(from)} and ${nameShape(to)})`, 'Name one shape as both, or leave "logic" out.'))
  const id = idFor(c, f, scope, 'e')
  const ways = readWays(c, f, { source: from, target: to })
  const phases = readPhases(c, f, scope)
  f.finish()
  if (back && amount === undefined) c.fail(BACK_NEEDS_VALUE)
  // A connector that says a value is made a band or not made at all, and a band takes no font.
  if (fontSaid && amount !== undefined) c.fail(FONT_NOT_ON_A_BAND)
  if (amount !== undefined) tellSankeyWork(c, scope.content, 1)
  const sankey = amount === undefined ? undefined : sankeyForBand(c, readSankeys(scope.content), from, to, back)
  // The connectors as they were read before this one (see below).
  const read = connectorsRead(c.connectorsKept, scope.content)
  const twin = read.between(from.id, to.id)
  if (twin) {
    c.warn(
      isLoop(twin)
        ? `${nameShape(from)} was already connected to itself (${twin.id}); added another connector to itself (${id}).`
        : `${nameShape(from)} and ${nameShape(to)} were already connected (${twin.id}); added a second connector (${id}).`,
    )
  }
  const edge = createEdge({ source: from.id, target: to.id, id, label, labelAlong: along === undefined ? undefined : tidyAlong(along), routing, sourceSide, targetSide, sourceOffset, targetOffset, style, flow, waypoints })
  if (factory) mergeFactory(edge, factory)
  if (means) edge.means = means
  if (sankey) Object.assign(edge, { value: amount, sankey: sankey.id, ...(back && { back: true }) })
  // A band sizes the bars at its ends: a search for a free spot that follows reads the footprints anew.
  if (sankey) c.spots.delete(scope.content)
  scope.content.edges[id] = edge
  noteHeadsSaid(edge, written)
  noteMovement(c, id, written)
  noteDataFlow(c.warnings, flow)
  explain?.([], [id])
  phases?.([], [id])
  if (factory && factoryFields) shareFits(c, scope.content, edge, edge.factory?.share, undefined, factoryFields.path('share'))
  const { role: readAs, made, looks } = read.connectorCame(edge)
  if (c.interface === 'factory') {
    // In AI factory a connector that is made gets, once, the look of what the rules read it as and no data flow
    // in Basic along a use or a relation, but for a relation between two shapes that both stay out of a run
    // (`connectDefaults`, of the diagram with the connector in it: 3.2).
    // A role is stored only when the op gave one, and what the op says of the look and the flow itself wins,
    // field by field.
    edge.style = { ...made.style, ...written }
    if (made.flow) edge.flow = { ...made.flow, ...flow }
    // One more connector may change what the others are in a run: "agent, reviewer, merge" drawn left to right
    // makes the call into the reviewer a hand-off once the reviewer hands on. A connector that still has
    // exactly the look and the data flow it was made with takes those of what it is read as now; one the op or
    // a person styled keeps them, and so does an arrowhead that an operation or a person said, whatever the rest
    // of its look becomes (`relookDefaults` is the one that knows).
    layLooks(scope.content, looks)
  }
  noteDashSaid(edge, written)
  edge.style = connectorJoins(edge, drawnWith(c, scope)).style
  // What the loop says is laid last, as a person chooses it on a loop that stands.
  const round = logic ? layLogic(c, scope, edge, logic, undefined) : ''
  const told = writeWays(c, scope, edge, ways, false, true)
  // A loop always says that it is one: an agent that named one shape twice by mistake reads what it drew.
  const head = told.say ?? `${connectedHead(scope, edge)}.`
  // What the choice laid says what the loop is in a run: the clause about a relation is for a loop of which nothing else is said.
  const ofTheConnector = !isLoop(edge) ? told.say : round === '' ? loopSays(c, edge, head, () => readAs) : `${head} ${round}`
  // A band says that it is one, after what the connector says of itself.
  const say = sankey && amount !== undefined ? `${ofTheConnector ?? head} ${bandMadeSaid(sankey, amount, back)}` : ofTheConnector
  if (c.interface === 'factory') c.connectorsNoted.push({ index: c.index, content: scope.content, edge, head, usualFlow })
  return { op: 'connect', id, ...alongWritten(edge, along !== undefined), ...(say === undefined ? {} : { say }) }
}

const updateConnector: Handler = (c, f, scope) => {
  const edge = resolveConnector(c, scope, f.peek('connector'), 'connector')
  const fromReference = f.peek('from')
  const toReference = f.peek('to')
  const from = fromReference === undefined ? undefined : resolveShape(c, scope, fromReference, 'from')
  const to = toReference === undefined ? undefined : resolveShape(c, scope, toReference, 'to')
  const sideGiven = { from: f.wrote('fromSide'), to: f.wrote('toSide') }
  const change = readConnectorChange(c, f)
  // Where the label stands along the line: a number puts it there, null gives its place back to the router.
  const clearAlong = f.isNull('labelAlong')
  const along = f.number('labelAlong', 0, 1)
  const clearWaypoints = f.isNull('waypoints')
  const waypoints = readWaypoints(c, f)
  const reverse = f.boolean('reverse')
  const explain = readExplained(c, f, scope)
  const logic = readLogic(f)
  const ways = readWays(c, f, { source: from ?? scope.content.nodes[edge.source.nodeId], target: to ?? scope.content.nodes[edge.target.nodeId] }, edge)
  const band: BandAsked = { plain: f.isNull('value'), amount: f.number('value', 0, SANKEY_LIMITS.amount), back: f.isNull('back') ? false : f.boolean('back'), bow: f.isNull('bow') ? 0 : f.number('bow', -SANKEY_LIMITS.frameMost, SANKEY_LIMITS.frameMost) }
  const phases = readPhases(c, f, scope)
  f.finish()
  // What the connector is and says before an end moves: only a loop says a logic.
  const wasLoop = isLoop(edge)
  const said = loopLogicOf(edge)
  const readBefore = readBy(edge)

  // Re-attaching an end: it lets go of the side and the place it had on the old shape (unless the op names a
  // side for it), and of bend points drawn for the old route.
  const reattached = (from !== undefined && from.id !== edge.source.nodeId) || (to !== undefined && to.id !== edge.target.nodeId)
  if (from && from.id !== edge.source.nodeId) edge.source = { nodeId: from.id, side: sideGiven.from ? edge.source.side : 'auto' }
  if (to && to.id !== edge.target.nodeId) edge.target = { nodeId: to.id, side: sideGiven.to ? edge.target.side : 'auto' }
  // Only an end that moves can make a loop, and a zone takes none: a loop that stands is named, turned, said of
  // and removed as any connector.
  const looped = reattached && isLoop(edge)
  if (looped && scope.content.nodes[edge.source.nodeId].kind === 'zone') {
    c.fail(`that would attach both ends of ${edge.id} to the same zone (${nameShape(scope.content.nodes[edge.source.nodeId])}). ${NO_LOOP_ON_A_ZONE}`)
  }
  // A band joins two bars: where its ends come to one shape it is a plain connector at once.
  if (looped && edge.sankey !== undefined) {
    layInto(edge, asPlainConnector(edge))
    c.warn(`${edge.id} is a plain connector now and no band of a Sankey: a band joins two different shapes, and both its ends are at ${nameShape(scope.content.nodes[edge.source.nodeId])}.`)
  }
  if (!isLoop(edge)) {
    if (logic) {
      c.fail(
        wasLoop
          ? logicNeedsALoop(`this operation moves an end of ${edge.id} to another shape, so it joins two shapes (${bothShapes(scope, edge)})`, 'Leave "logic" out: the logic goes when the connector joins two shapes.')
          : logicNeedsALoop(`${edge.id} joins two shapes (${bothShapes(scope, edge)})`, 'Bring both its ends to one shape ("from", "to"), or leave "logic" out.'),
      )
    }
    // The word goes with the loop, at once, as when a person drags an end to another shape: said, unless the operation took it off itself.
    if (said !== undefined && logic === undefined) c.warn(saysItsLogicNoMore(scope, edge, said))
    if (said !== undefined || logic === null) delete edge.logic
  }
  if (reattached) delete edge.waypointsApart
  if (reattached && waypoints === undefined) delete edge.waypoints
  const boreFont = edge.style.font !== undefined
  change?.lay(edge, scope.content)
  const chosen = change ? chosenAmong(edge, change.headsBack) : []
  if (change) giveHeadsBack(c, scope.content, [edge], change.headsBack)
  // What the loop says is laid after the operation's other fields, as a person chooses it on a loop that stands.
  const round = isLoop(edge) && logic !== undefined ? layLogic(c, scope, edge, logic, said) : ''
  // What the sentence calls the connector: where this operation made it a loop, or changed what the loop says.
  const called = !isLoop(edge) ? undefined : logic === null && said !== undefined ? `it no longer says "${said}"` : looped || logic ? loopCalled(edge) : undefined
  if (along !== undefined) {
    // The place is the label's: with no text on the connector (after this operation's own) there is nothing to put there.
    if (edge.label.trim() === '') c.fail(alongNeedsLabel(edge.id))
    edge.labelAlong = tidyAlong(along)
  } else if (clearAlong) delete edge.labelAlong
  if (clearWaypoints || waypoints?.length === 0) {
    delete edge.waypoints
    delete edge.waypointsApart
  } else if (waypoints) {
    edge.waypoints = waypoints
    warnBendsNotDrawn(c, scope, edge)
  }
  // What the operation says of a band is laid on the connector between the shapes that it joins now.
  const ofTheBand = asksTheBand(edge, band) ? changeBand(c, scope, edge, band) : []
  // A font is said of a connector that is no band once the operation has laid what it says of the band. "none"
  // or null alone is taken of a band, where the connector bore a font: it takes that font off.
  if (change?.font && bandsAmong(c, scope.content, [edge]).size > 0) {
    if (!change.fontOff || !boreFont) c.fail(FONT_NOT_ON_A_BAND)
    sayFontOffBand(c, scope.diagramId, edge.id)
  }
  explain?.([], [edge.id])
  phases?.([], [edge.id])
  const ofARun = reverse ? turnRound(c, scope, edge) : ''
  const told = writeWays(c, scope, edge, ways, reverse === true, false, called).say ?? (called !== undefined || ofARun !== '' ? `${updatedHead(scope, edge, called)}.` : undefined)
  const ofTheLoop = told === undefined || called === undefined ? told : round === '' ? loopSays(c, edge, told, () => resolveEdgeFactory(asItStands(scope.content), edge).role) : `${told} ${round}`
  const ofTheRest = ofTheLoop === undefined ? undefined : `${ofTheLoop}${ofARun === '' ? '' : ` ${ofARun}`}`
  // The heads are read last: a turn of this operation may lay the look of the connector anew.
  const ofTheConnector = change && change.headsBack.length > 0 ? `${ofTheRest ?? `${updatedHead(scope, edge, called)}.`} ${headsBackSays(edge, change.headsBack, chosen)}` : ofTheRest
  const say = ofTheBand.length > 0 ? [...(ofTheConnector === undefined ? [] : [ofTheConnector]), ...ofTheBand].join(' ') : ofTheConnector
  // A turn says what the connector is now itself: nothing is noted where it did.
  if (c.interface === 'factory' && ofARun === '' && readBy(edge) !== readBefore) c.connectorsNoted.push({ index: c.index, content: scope.content, edge, head: say ?? `${updatedHead(scope, edge, called)}.` })
  return { op: 'updateConnector', id: edge.id, ...alongWritten(edge, along !== undefined || reverse === true), ...(say === undefined ? {} : { say }) }
}

/**
 * Bend points are written for every phase and are drawn where both ends of the connector stand where the diagram
 * has them. Where a phase draws a shape at an end elsewhere, the answer says from which phase on they are not drawn.
 */
function warnBendsNotDrawn(c: Context, scope: Scope, edge: EdgeItem): void {
  const from = endElsewhereFirst(c.doc, scope.content.nodes, edge)
  if (from) c.warn(`The bend points of ${edge.id} are not drawn from ${quoted(from.name)} on: an end of it stands elsewhere there.`)
}

/**
 * The scope's diagram as a document the router may draw in the middle of a batch: on objects of its own, for
 * the router remembers what it has drawn by the shapes and connectors themselves, which a batch changes in place.
 */
function drawnAsItStands(c: Context, scope: Scope): ArchDocument {
  return structuredClone({ ...c.doc, ...contentOf(scope.content), diagrams: undefined, openDiagramId: null, trail: [] })
}

/**
 * Lays the looks of the connectors that read as another kind since one more connector was made or one was turned
 * (`relookDefaults`, which leaves an arrowhead that was said as it was said: a drawing made from a picture keeps
 * the heads of the picture).
 */
function layLooks(content: DiagramContent, looks: Record<ID, Pick<EdgeItem, 'style' | 'flow'>>): void {
  for (const [id, look] of Object.entries(looks)) Object.assign(content.edges[id], look)
}

/**
 * Turns a connector round, the last act of its operation, as the app's "Reverse connector direction" does: the
 * turn is the model's (`reversedInPlace`, which keeps the line where it is drawn). For a person who works in AI
 * factory the looks of the connectors that are another kind since the turn are laid with it, by the plan the
 * app's act lays (`planTurn`, asked before the turn is laid), and what the turn did to a run is answered: the
 * app's second message. In Basic a turn is the turn alone, and nothing is said of a run.
 */
function turnRound(c: Context, scope: Scope, edge: EdgeItem): string {
  const turns = reversedInPlace(drawnAsItStands(c, scope), [edge.id], getRoutes)
  const plan = c.interface === 'factory' ? planTurn(c.doc, scope.content, scope.diagramId, turns, factoryAsItStands) : undefined
  for (const [id, turn] of turns) Object.assign(scope.content.edges[id], turn)
  if (plan) layLooks(scope.content, plan.looks)
  return plan ? turnedSays(plan, (id, inside) => sayShape(shapeOfTurn(c.doc, scope.content, id, inside))) : ''
}

const removeConnector: Handler = (c, f, scope) => {
  const edge = resolveConnector(c, scope, f.peek('connector'), 'connector')
  f.finish()
  delete scope.content.edges[edge.id]
  forgetInScenarios(c, scope.diagramId, [], [edge.id])
  return { op: 'removeConnector', id: edge.id }
}

/** The two shapes of a loop as a refusal names them, each with its id. */
function loopShapes(home: NodeItem, end: NodeItem): LoopShapesSaid {
  return { home: nameShape(home), end: nameShape(end), selfConnects: home.kind !== 'zone' }
}

/** How an answer names a shape of a loop of this diagram: as `sayShape` says it. */
const saidIn = (scope: Scope): ShapeSaid => (shape) => sayShape(scope.content.nodes[shape])

/** The loop that an operation names in `field`: by its id, or by its two shapes as { "home": …, "end": … }. */
function resolveHomeLoop(c: Context, scope: Scope, reference: unknown, field: string): HomeLoop {
  const loops = homeLoopsOf(scope.content)
  if (isRecord(reference)) {
    const ends = new Fields(reference, c.fail, `${field}.`)
    const home = resolveShape(c, scope, ends.peek('home'), `${field}.home`)
    const end = resolveShape(c, scope, ends.peek('end'), `${field}.end`)
    ends.finish()
    const back = loops.find((loop) => loop.home === end.id && loop.end === home.id)
    return loops.find((loop) => loop.home === home.id && loop.end === end.id) ?? c.fail(noHomeLoopBetween(nameShape(home), nameShape(end), back?.id))
  }
  if (typeof reference !== 'string' || reference.trim() === '') return c.fail(noHomeLoopRef(field, show(reference)))
  const { nodes } = scope.content
  const there = listed(loops.map((loop) => homeLoopListed(loop.id, nameShape(nodes[loop.home]), nameShape(nodes[loop.end]))), 8)
  return loops.find((loop) => loop.id === reference) ?? c.fail(noHomeLoopCalled(show(reference), scope.where, there))
}

const TRIPS: readonly HomeLoopTrip[] = ['out', 'back']

/** What an operation sent as `out` or `back`: a list as it was written, or undefined where it sent none. Its form alone is read: nothing is looked up. */
function tripSent(c: Context, f: Fields, trip: HomeLoopTrip): unknown[] | undefined {
  const sent = f.peek(trip)
  return sent === undefined || Array.isArray(sent) ? sent : c.fail(noPassedList(trip, show(sent)))
}

/** What an operation sent as `hidden`: one of its three words, or undefined where it sent none. */
function hiddenSent(c: Context, f: Fields): HomeLoopPatch['hidden'] {
  const sent = f.peek('hidden')
  if (sent === undefined) return undefined
  return HIDDEN_WORDS.find((word) => word === sent) ?? c.fail(noHiddenTrip(show(sent)))
}

/** The field of an operation that holds the text of each trip of a loop. */
const LOOP_LABEL_FIELDS = { out: 'outLabel', back: 'backLabel' } as const

/**
 * The texts that an operation sent for the two trips of a loop, each read as the label of a connector, as a patch
 * of the loop: no key for a trip that it sent none for. `clears`: null takes the text of that trip away.
 */
function loopLabelsSent(f: Fields, clears: boolean): Pick<HomeLoopPatch, 'outLabel' | 'backLabel'> {
  const sent: Pick<HomeLoopPatch, 'outLabel' | 'backLabel'> = {}
  for (const trip of TRIPS) {
    const field = LOOP_LABEL_FIELDS[trip]
    const text = clears && f.isNull(field) ? null : f.text(field, { max: LABEL_MAX, kept: 'label' })
    if (text !== undefined) sent[field] = text
  }
  return sent
}

/** The width that an operation sent for a loop, as the model's one rule has it: undefined where it sent none. */
function wideSent(c: Context, f: Fields): number | undefined {
  const sent = f.peek('wide')
  return sent === undefined || isHomeLoopWide(sent) ? sent : c.fail(noLoopWide(show(sent)))
}

/**
 * The points that an operation sent for a side of a loop, as the model's one rule has them (`trueHomeLoopBends`):
 * in the order of `at`, each with its two numbers alone. Undefined where it sent none, null where it takes them
 * away. Nothing is left out in silence: a list that is longer than a side holds is refused by its count before one
 * entry is read, the first entry that the rule would not let stand is refused by its place, and so is a point
 * that says more than its two numbers.
 */
function bendsSent(c: Context, f: Fields, trip: HomeLoopTrip): HomeLoopBendPoint[] | null | undefined {
  const field = homeLoopBendsKey(trip)
  if (f.isNull(field)) return null
  const sent = f.peek(field)
  if (sent === undefined) return undefined
  if (!Array.isArray(sent)) return c.fail(noBendsList(field, show(sent)))
  const refuse = (place: number, lost: LostBend): never => c.fail(homeLoopBendRefused(field, sent, place, lost))
  if (sent.length > LIMITS.loopBends) refuse(LIMITS.loopBends, { why: 'full' })
  const points = trueHomeLoopBends(sent, refuse)
  sent.forEach(({ by }: HomeLoopBendPoint, place) => {
    if (by > HOME_LOOP_BEND_BY_MOST) c.fail(bendByAboveMost(field, place, show(by)))
  })
  sent.forEach((entry: object, place) => {
    const more = Object.keys(entry).find((key) => key !== 'at' && key !== 'by')
    if (more !== undefined) c.fail(bendSaysMore(field, place, show(more)))
  })
  return points.map(({ at, by }) => ({ at, by }))
}

/**
 * The loop `bare`, which passes no shape between its two ends, with the shapes of the two lists on its two trips,
 * each list in its order. Too many are refused by their count, before one of them is looked up. Then each entry
 * is read as every operation reads a shape, with its place as its name ("out[1]"), and the model says whether
 * the loop as it stands so far may pass it (`whyNoMember`) and puts it in (`withMember`). One thing is judged
 * here: a shape that the lists name at two places, which the model would move to the second.
 */
function homeLoopThrough(c: Context, scope: Scope, bare: HomeLoop, lists: Record<HomeLoopTrip, readonly unknown[]>): HomeLoop {
  const named = { out: lists.out.length, back: lists.back.length }
  if (named.out + named.back > LIMITS.loopMembers) c.fail(tooManyPassed(named))
  const places = new Map<ID, string>()
  let loop = bare
  for (const trip of TRIPS) {
    let before = trip === 'out' ? bare.home : bare.end
    lists[trip].forEach((reference, at) => {
      const place = `${trip}[${at}]`
      const shape = resolveShape(c, scope, reference, place)
      const first = places.get(shape.id)
      const no: NoPassed | null = first === undefined ? whyNoMember(scope.content, loop, shape.id) : { why: 'twice', first }
      if (no) c.fail(homeLoopPassRefused(no, { place, shape: nameShape(shape), named }))
      places.set(shape.id, place)
      loop = withMember(loop, shape.id, before)
      before = shape.id
    })
  }
  return loop
}

const addLoop: Handler = (c, f, scope) => {
  const homeSent = f.peek('home')
  const endSent = f.peek('end')
  const lists = { out: tripSent(c, f, 'out') ?? [], back: tripSent(c, f, 'back') ?? [] }
  const home = resolveShape(c, scope, homeSent, 'home')
  const end = resolveShape(c, scope, endSent, 'end')
  const color = f.color('color', { names: LINE_COLORS })
  const hidden = hiddenSent(c, f)
  const said = loopLabelsSent(f, false)
  const wide = wideSent(c, f)
  const points = { outBends: bendsSent(c, f, 'out'), backBends: bendsSent(c, f, 'back') }
  const id = idFor(c, f, scope, 'h')
  f.finish()
  // The model decides, and answers no loop without a reason: it is asked why only then.
  const bare = createHomeLoop(scope.content, { id, home: home.id, end: end.id, color, hidden, wide, ...said }, c.doc, c.loopCounts)
  if (!bare) return c.fail(homeLoopRefused(whyNoHomeLoop(scope.content, home.id, end.id, undefined, c.doc, c.loopCounts), loopShapes(home, end)))
  const plain = homeLoopThrough(c, scope, bare, lists)
  // The points are laid as `updateLoop` lays them, before the loop is put: the model patches it in a diagram that holds this loop alone, so the loops that stand are not walked again.
  const loop = patchedHomeLoop({ nodes: scope.content.nodes, loops: { [id]: plain } }, id, points) ?? plain
  putHomeLoop(scope.content, loop, c.loopCounts)
  return { op: 'addLoop', id, say: homeLoopAdded(loop, saidIn(scope)) }
}

const updateLoop: Handler = (c, f, scope) => {
  const named = f.peek('loop')
  const newHome = f.peek('home')
  const newEnd = f.peek('end')
  const sent = { out: tripSent(c, f, 'out'), back: tripSent(c, f, 'back') }
  const was = resolveHomeLoop(c, scope, named, 'loop')
  const reverse = f.boolean('reverse') === true
  const color = f.color('color', { names: LINE_COLORS })
  const hidden = hiddenSent(c, f)
  const said = loopLabelsSent(f, true)
  const texts = TRIPS.filter((trip) => said[LOOP_LABEL_FIELDS[trip]] !== undefined)
  const wide = f.isNull('wide') ? null : wideSent(c, f)
  const bends = { out: bendsSent(c, f, 'out'), back: bendsSent(c, f, 'back') }
  const bent = TRIPS.filter((trip) => bends[trip] !== undefined)
  f.finish()
  const moves = newHome !== undefined || newEnd !== undefined || sent.out !== undefined || sent.back !== undefined
  if (reverse && moves) c.fail(REVERSE_BESIDE_AN_END)
  if (!reverse && !moves && color === undefined && hidden === undefined && texts.length === 0 && wide === undefined && bent.length === 0) c.fail(NOTHING_TO_CHANGE)
  const { nodes } = scope.content
  const home = reverse ? nodes[was.end] : newHome === undefined ? nodes[was.home] : resolveShape(c, scope, newHome, 'home')
  const end = reverse ? nodes[was.home] : newEnd === undefined ? nodes[was.end] : resolveShape(c, scope, newEnd, 'end')
  for (const trip of TRIPS) {
    if (sent[trip] !== undefined) continue
    if (was[trip]?.includes(home.id)) c.fail(stillPassed('home', nameShape(home), trip))
    if (was[trip]?.includes(end.id)) c.fail(stillPassed('end', nameShape(end), trip))
  }
  // The model lets the points of a loop go where its home or its end becomes another shape: points that came with such a change would go in silence.
  const turned = home.id === was.end && end.id === was.home
  const sameEnds = turned || (home.id === was.home && end.id === was.end)
  if (!sameEnds && bent.length > 0) c.fail(bendsBesideAnotherEnd(homeLoopBendsKey(bent[0])))
  const points = { ...(bends.out === undefined ? {} : { outBends: bends.out }), ...(bends.back === undefined ? {} : { backBends: bends.back }) }
  const moved = patchedHomeLoop(scope.content, was.id, { home: home.id, end: end.id, ...(color === undefined ? {} : { color }), ...(hidden === undefined ? {} : { hidden }), ...(wide === undefined ? {} : { wide }), ...said, ...points })
  if (!moved) return c.fail(homeLoopRefused(whyNoHomeLoop(scope.content, home.id, end.id, was.id), loopShapes(home, end)))
  // The model leaves out in silence a shape that became the new home or end. Here every shape is laid again and
  // judged, so that it is refused by name. A loop that is turned round keeps its ring: its lists change places, as the model has it.
  const kept = { out: (turned ? was.back : was.out) ?? [], back: (turned ? was.out : was.back) ?? [] }
  const bare = [...(moved.out ?? []), ...(moved.back ?? [])].reduce((loop, shape) => withoutMember(loop, shape), moved)
  const loop = homeLoopThrough(c, scope, bare, { out: sent.out ?? kept.out, back: sent.back ?? kept.back })
  putHomeLoop(scope.content, loop)
  const pointsWent = !sameEnds && TRIPS.some((trip) => homeLoopBends(was, trip).length > 0)
  return { op: 'updateLoop', id: loop.id, say: homeLoopUpdated(loop, reverse || moves ? saidIn(scope) : undefined, color, hidden !== undefined, texts, wide !== undefined, pointsWent ? 'gone' : bent) }
}

/** What a batch says of a shape that it took out of the shapes that a loop passes, where the loop stays: the shape by the name it has, or had before the batch. */
function passesNoMore({ loop, shape, why, nodes, was }: LeftMember): string {
  const named = Object.hasOwn(nodes, shape) ? nodes[shape] : was
  return homeLoopPassesNoMore(homeLoopListed(loop.id, nameShape(nodes[loop.home]), nameShape(nodes[loop.end])), named ? nameShape(named) : show(shape), why)
}

const removeLoop: Handler = (c, f, scope) => {
  const loop = resolveHomeLoop(c, scope, f.peek('loop'), 'loop')
  f.finish()
  const { nodes } = scope.content
  dropHomeLoops(scope.content, [loop.id])
  return { op: 'removeLoop', id: loop.id, say: homeLoopRemoved(loop.id, sayShape(nodes[loop.home]), sayShape(nodes[loop.end])) }
}

/* ------------------------------------------------------------------ Sankey */

/** How far under what a diagram holds a new Sankey stands that is told no place. */
const SANKEY_STANDS_UNDER = 80

/** A link of `setSankey` that the operation takes: a row for the maker (an end is the id of a bar that stands, or the name of a new one), its place in the list, and the label and the colour of its band where it says them. */
interface LinkSent extends SankeyTableRow {
  path: string
  label?: string
  color?: Color
}

/** Thrown where one link cannot be taken: that link is left out and the rest is done. */
class LinkRefused extends Error {}

const refuseLink: Fail = (message) => {
  throw new LinkRefused(message)
}

/**
 * One link as it was sent, read whole. An end is read among the bars of the Sankey as every operation reads a
 * shape (`named`: the id, then the label to the letter, then the name); the maker is handed the id of the bar
 * that it means, or the name of a new bar. Refused where a field of it breaks its bound, where an end is the
 * name of several bars and where both ends are one bar.
 */
function linkRead(raw: unknown, path: string, named: (reference: string) => readonly NodeItem[]): LinkSent {
  if (!isRecord(raw)) return refuseLink(linkNoObject(path, show(raw)))
  const f = new Fields(raw, refuseLink, `${path}.`)
  const [from, to] = (['from', 'to'] as const).map((end) => {
    const name = f.requiredText(end, 'the name of a bar, or its id', { max: LABEL_MAX, kept: 'label' }).trim()
    const bars = named(name)
    if (bars.length > 1) refuseLink(linkFitsSeveral(f.path(end), show(name), bars.map((bar) => bar.id)))
    // The id of the bar that is there, or the name of a new one, whose key says whether two ends are one new bar.
    return bars.length === 1 ? { said: bars[0].id, is: bars[0] } : { said: name, is: barKey(name) }
  })
  const value = f.number('value', 0, SANKEY_LIMITS.amount) ?? refuseLink(linkNoValue(f.path('value')))
  const label = f.text('label', { max: LABEL_MAX, kept: 'label' })
  const color = f.color('color', { names: LINE_COLORS })
  f.finish()
  if (from.is === to.is) refuseLink(linkToItself(path))
  return { path, from: from.said, to: to.said, value, ...(label !== undefined && { label }), ...(color !== undefined && { color }) }
}

/**
 * The links of `setSankey` that can be taken, in the order sent, read against the bars of the Sankey that they
 * are laid onto. A link that cannot be taken is left out with a warning. Refused where `links` is no list of 1
 * to 2,000 links and where none of them can be taken; and, with `everyLink`, where one of them cannot: the
 * operation then takes away what its links do not name, and a link that is left out would take its band along.
 */
function linksSent(c: Context, f: Fields, bars: readonly NodeItem[], everyLink = false): LinkSent[] {
  const sent = f.peek('links')
  if (!Array.isArray(sent) || sent.length === 0) return c.fail(noLinks(show(sent)))
  if (sent.length > SANKEY_LIMITS.bands) return c.fail(tooManyLinks(sent.length))
  const named = shapesMatcher(bars)
  const links: LinkSent[] = []
  const left: LinksLeftOut = { count: 0, said: [] }
  sent.forEach((raw: unknown, at) => {
    try {
      links.push(linkRead(raw, `links[${at}]`, named))
    } catch (error) {
      if (!(error instanceof LinkRefused)) throw error
      if (left.count++ < MOST_LINKS_SAID) left.said.push(error.message)
    }
  })
  if (links.length === 0) return c.fail(noLinkLaid(left))
  if (left.count > 0 && everyLink) return c.fail(replaceNeedsEveryLink(left, sent.length))
  if (left.count > 0) c.warn(linksLeftOut(left, sent.length))
  return links
}

/** The Sankey that an operation names in `field`: by its id, by the id or the label of one of its bars, or by the id of one of its bands. */
function resolveSankey(c: Context, scope: Scope, read: SankeysRead, reference: unknown, field: string): Sankey {
  if (typeof reference !== 'string' || reference.trim() === '') return c.fail(noSankeyRef(field, show(reference)))
  const barCalled = (): Sankey | undefined => {
    const bars = shapesCalled(c, scope.content, reference)
    return bars.length === 1 ? read.sankeyOfBar(bars[0].id) : undefined
  }
  const found = read.sankeyOf(reference) ?? barCalled()
  if (found) return found
  const there = sankeysOf(scope.content).map((sankey) => sankey.id)
  return c.fail(noSankeyCalled(field, show(reference), scope.where, there, (sankey) => read.barsOf(sankey).length))
}

/** What `setSankey` says of the record of a Sankey beside its links and its layer, each within the bound of the record: what it leaves out of a new one, the maker chooses, and what it leaves out of one that stands, stays. */
function recordSent(c: Context, f: Fields): Partial<Pick<Sankey, 'unit' | 'style' | 'theme' | 'fall' | 'at' | 'along' | 'across'>> {
  const unit = f.peek('unit')
  if (unit !== undefined && !isSankeyUnit(unit)) return c.fail(NO_UNIT)
  const style = f.oneOf('style', [...SANKEY_STYLES.keys()])
  const theme = f.oneOf('theme', [...SANKEY_THEMES.keys()])
  const fall = f.number('fall', 0, SANKEY_LIMITS.fall)
  const placed = pointSent(f, 'at')
  const at = placed === undefined ? undefined : readPoint(c, placed, 'at', SANKEY_LIMITS.at)
  const size = f.inside('size', (frame) => {
    const [along, across] = (['width', 'depth'] as const).map((length) => frame.number(length, SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost))
    frame.finish()
    return along === undefined || across === undefined ? c.fail(SIZE_NEEDS_BOTH) : { along, across }
  })
  return present({ unit, style, theme, fall, at, ...size }) ?? {}
}

/** Where a new Sankey stands that is told no place: under everything that the diagram holds, at its left edge, and never past where a frame may stand; in an empty diagram at the middle of the page. */
function freeCorner(content: DiagramContent): Vec2 {
  const held = footprintUnion(Object.values(content.nodes))
  const within = (value: number): number => Math.max(-SANKEY_LIMITS.at, Math.min(SANKEY_LIMITS.at, value))
  return held ? { x: within(held.minX), z: within(held.maxZ + SANKEY_STANDS_UNDER) } : { x: 0, z: 0 }
}

/** Why the maker made no Sankey of links that the operation had read. */
function sankeyNotMade(scope: Scope, links: readonly LinkSent[], refused: Exclude<SankeyMadeRead, { ok: true }>): string {
  if (refused.why === 'rows') return TOO_MANY_BANDS
  if (refused.why === 'full') return diagramFull(scope.where)
  return refused.why === 'row' ? linkNotTaken(links[refused.row - 1].path) : SANKEY_NOT_MADE
}

/** Two bars as one key: the bar that a band leaves and the bar that it reaches. */
const pairKey = (from: ID | undefined, to: ID | undefined): string => JSON.stringify([from, to])

/**
 * The bar that an end of a link means once the links are laid: the id of a bar that `stood` before, or the
 * name of one of the bars `made` of the links, as the maker keys a name.
 */
function barOfEnd(stood: readonly NodeItem[], made: readonly NodeItem[]): (end: string) => ID | undefined {
  const there = new Set(stood.map((bar) => bar.id))
  const madeOf = new Map(made.map((bar) => [barKey(bar.label), bar.id]))
  return (end) => (there.has(end) ? end : madeOf.get(barKey(end)))
}

/**
 * Lays the label and the colour that links say on their bands (`laidBands`: the bands of the Sankey in the
 * order made): of two bands of one pair on the one made first, which is the one that takes the amount of a link.
 */
function layLinkLooks(laidBands: readonly EdgeItem[], links: readonly LinkSent[], barOf: (end: string) => ID | undefined): void {
  const said = links.filter((link) => link.label !== undefined || link.color !== undefined)
  if (said.length === 0) return
  const bands = new Map<string, EdgeItem>()
  for (const band of laidBands) if (!bands.has(pairKey(band.source.nodeId, band.target.nodeId))) bands.set(pairKey(band.source.nodeId, band.target.nodeId), band)
  for (const link of said) {
    const band = bands.get(pairKey(barOf(link.from), barOf(link.to)))
    if (!band) continue
    if (link.label !== undefined) band.label = link.label
    if (link.color !== undefined) band.style = { ...band.style, color: link.color }
  }
}

/** The bar of a Sankey through which the most flows, the first of equals in the order made, with what it takes in and sends on. */
function fullestBar(laid: SankeyLaid): BarSaid | undefined {
  let most: BarSaid | undefined
  for (const bar of laid.bars) {
    const place = laid.layout.bars.get(bar.id)
    if (place && (!most || Math.max(place.in, place.out) > Math.max(most.in, most.out))) most = { bar, in: place.in, out: place.out }
  }
  return most
}

/**
 * Lays what a door of the model answered into the working copy of a batch, which is changed in place: every
 * key of the answer, and a key that the answer no longer has is taken away (a diagram has Sankeys or no key
 * for them; a plain connector names no Sankey).
 */
function layInto<T extends object>(content: T, next: T): void {
  for (const key of Object.keys(content)) if (!Object.hasOwn(next, key)) Reflect.deleteProperty(content, key)
  Object.assign(content, next)
}

/**
 * `bars` of a Sankey as drawn in no look, in the order made, each with the fill that the theme `to` deals where
 * `from` stood, by the rule that deals them where the same colours are chosen in the app; a bar whose fill
 * stays is the very bar. `own`: how many of the fills that went were colours set by hand.
 */
function barsDealt(bars: readonly NodeItem[], from: unknown, to: unknown): { bars: NodeItem[]; own: number } {
  const dealt = themeDealt(from, to, bars.map((bar) => bar.style.fill))
  return { bars: bars.map((bar, at) => (dealt.fills[at] === bar.style.fill ? bar : { ...bar, style: { ...bar.style, fill: dealt.fills[at] } })), own: dealt.own }
}

/** A value that reads in one way as text: a word, yes or no, a number that is one. */
const plainValue = (value: unknown): boolean => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))

/**
 * What a turn of the look reads of a shape, as one string: its kind, its concept, its art and its style, so that
 * two shapes of one string are turned alike. Null where the style holds something that is no plain value: such
 * a shape is turned alone.
 */
function readByLook(node: NodeItem): string | null {
  if (!Object.values(node.style).every(plainValue)) return null
  const orNone = (value: unknown): unknown => (value === undefined ? 0 : value)
  return JSON.stringify([node.kind, orNone(node.concept), orNone(node.art), orNone(node.artSvg), node.style])
}

/** What `make` answers, asked once for all that are `alike` and each time for what is like none (null). */
function onceForAlike<T>(made: Map<string, T>, alike: string | null, make: () => T): T {
  if (alike === null) return make()
  const stands = made.get(alike)
  if (stands !== undefined) return stands
  const one = make()
  made.set(alike, one)
  return one
}

/**
 * Deals the bars of a Sankey that stands the fills of another theme, and tells the budget of the batch each bar
 * before it (`THEME_BAR_WORK`). In a look a bar is taken out of the look of the drawing for the rule and laid
 * into it again: the look is asked once for the bars that it reads alike, and once for those of them that are
 * dealt one fill. Answers how many colours set by hand went.
 */
function dealTheme(c: Context, content: DiagramContent, bars: readonly NodeItem[], from: unknown, to: unknown): number {
  const look = c.doc.settings
  tellSankeyWork(c, content, 0, bars.length * THEME_BAR_WORK)
  if (look.palette === undefined) {
    const dealt = barsDealt(bars, from, to)
    bars.forEach((bar, at) => {
      bar.style = dealt.bars[at].style
    })
    return dealt.own
  }
  const read = bars.map(readByLook)
  const drawn = new Map<string, NodeStyle>()
  const worn = new Map<string, NodeStyle>()
  const plain = bars.map((bar, at) => onceForAlike(drawn, read[at], () => shapeOutOfLook(bar, look).style))
  const dealt = themeDealt(from, to, plain.map((style) => style.fill))
  bars.forEach((bar, at) => {
    const fill = dealt.fills[at]
    if (fill === plain[at].fill) return
    const alike = read[at] === null ? null : JSON.stringify(fill) + read[at]
    bar.style = { ...onceForAlike(worn, alike, () => shapeIntoLook({ ...bar, style: { ...plain[at], fill } }, look).style) }
    laidIntoLook(c.hand, content, bar, look)
  })
  return dealt.own
}

function makeSankey(c: Context, f: Fields, scope: Scope): OpResult {
  const { content } = scope
  const links = linksSent(c, f, [])
  const layerSent = f.peek('layer')
  const layer = layerSent === undefined ? groundLayerOf(content).id : resolveLayer(c, scope, layerSent, 'layer').id
  const said = { ...recordSent(c, f), id: idFor(c, f, scope, 'sk') }
  // What changes a Sankey that stands is refused of a new one by its name, with the way.
  const ofOneThatStands = { replace: f.boolean('replace') === true, columns: f.peek('columns') !== undefined, hand: f.peek('hand') !== undefined || f.isNull('hand'), order: f.peek('order') !== undefined }
  for (const field of ['replace', 'columns', 'hand', 'order'] as const) if (ofOneThatStands[field]) c.fail(onlyBesideSankey(field))
  f.finish()

  const made = sankeyMade(content, { rows: links, layer, newId: (prefix: 'n' | 'e') => c.ids.make(prefix), drawing: c.doc.settings, at: said.at ?? freeCorner(content), unit: said.unit })
  if (!made.ok) return c.fail(sankeyNotMade(scope, links, made))
  // The maker deals an id of the diagram and its usual look and frame: what the operation says is laid on its record through the model's door.
  const sankey = createSankey(content, { ...made.sankey, ...said })
  if (!sankey) return c.fail(SANKEY_NOT_MADE)
  const next = withSankeyParts(content, {
    sankey,
    bars: barsDealt(made.bars, undefined, sankey.theme).bars.map((bar) => joinsLook(bar, c.doc.settings)),
    bands: made.bands.map((band) => ({ ...band, sankey: sankey.id })),
    changed: made.changed,
  })
  // The layout of a new one is read once for its sentence, of tables that nothing has asked with yet, and forgotten: a batch changes its tables in place.
  const laid = sankeyLaid(next, sankey.id)
  sankeysForgotten(next)
  if (!laid) return c.fail(SANKEY_NOT_MADE)
  layLinkLooks(laid.bands, links, barOfEnd([], made.bars))
  layInto(content, next)
  const columns = new Set([...laid.layout.bars.values()].map((place) => place.column)).size
  const say = [sankeyMadeSaid(sankey, { bars: laid.bars.length, bands: laid.bands.length, columns }, fullestBar(laid)), ...wordsKeptSaid(undefined, sankey)].join(' ')
  return { op: 'setSankey', id: sankey.id, created: true, ids: made.bars.map((bar) => bar.id), say }
}

/** What `replace` took away: the bands, the bars, and the other connectors and the loops that went with the bars. */
interface UnnamedGone {
  bands: ID[]
  bars: ID[]
  went: Pick<OpResult, 'removedConnectors' | 'removedLoops'>
}

/**
 * Takes away of a Sankey what the links of an operation do not name: every band between a pair of bars that no
 * link names and, of several bands of one pair, all but the one made first; then every bar that is left
 * without a band, as `removeSankey` takes a bar away: with every connector at it.
 */
function dropUnnamed(c: Context, scope: Scope, sankey: ID, links: readonly LinkSent[], barOf: (end: string) => ID | undefined): UnnamedGone {
  const { content } = scope
  const read = readSankeys(content)
  const named = new Set(links.map((link) => pairKey(barOf(link.from), barOf(link.to))))
  const kept = new Set<string>()
  const bands: ID[] = []
  for (const band of read.bandsOf(sankey)) {
    const pair = pairKey(band.source.nodeId, band.target.nodeId)
    if (named.has(pair) && !kept.has(pair)) {
      kept.add(pair)
      continue
    }
    delete content.edges[band.id]
    bands.push(band.id)
  }
  forgetInScenarios(c, scope.diagramId, [], bands)
  const stays = new Set(readSankeys(content).barsOf(sankey).map((bar) => bar.id))
  const bars = read.barsOf(sankey).flatMap((bar) => (stays.has(bar.id) ? [] : [bar.id]))
  return { bands, bars, went: dropShapes(c, scope, new Set(bars)) }
}

/**
 * Tells the budget of arranging of the batch so many readings of the shapes and the connectors of a diagram
 * (`SANKEY_READ_WORK`) and what an operation did `besides`, and refuses the operation once the batch passed it.
 * The shapes and the connectors are counted only where a reading is told.
 */
function tellSankeyWork(c: Context, content: DiagramContent, readings: number, besides = 0): void {
  const read = readings === 0 ? 0 : readings * SANKEY_READ_WORK * (Object.keys(content.nodes).length + Object.keys(content.edges).length)
  c.arranging.work += read + besides
  if (c.arranging.work > BATCH_LAYOUT_WORK_AT_MOST) c.fail(TOO_MUCH_ARRANGING)
}

/** Tells it of the readings that shapes going from one diagram to another ask of those of the two that hold a Sankey, however many each holds (`READINGS_OF_A_MOVE`). */
function tellSankeysMoved(c: Context, ...diagrams: ReadonlyArray<DiagramContent | undefined>): void {
  for (const diagram of diagrams) if (diagram && sankeysHeld(diagram) > 0) tellSankeyWork(c, diagram, READINGS_OF_A_MOVE)
}

/**
 * After an operation took bands of a Sankey away or made one a plain connector, the Sankey says of its bars and
 * bands what a drawing's file keeps of them, by the reader's own rules (`sankeysMadeTrue`): a column of a shape
 * that is no bar of it any more goes, and a band that went back and closes no ring any more goes forward.
 * Such a band goes forward whichever Sankey of the diagram it is of: what the operation took off one Sankey can
 * make a connector a band of another again. Answers how many columns went and which bands go forward now.
 */
function sankeyKeptTrue(content: DiagramContent, sankey: ID): { columns: number; forward: ID[] } {
  const kept = { columns: 0, forward: [] as ID[] }
  const { repairs, ...made } = sankeysMadeTrue(content, 0)
  for (const repair of repairs) {
    if (repair.repair === 'no bar' && repair.sankey === sankey) {
      const record = sankeysOf({ nodes: content.nodes, ...made }).find((one) => one.id === sankey)
      if (record) layInto(content, withSankey(content, record))
      kept.columns += repair.columns
    } else if (repair.repair === 'no ring') {
      delete content.edges[repair.connector].back
      kept.forward.push(repair.connector)
    }
  }
  return kept
}

/**
 * The columns of a Sankey as an operation leaves them: those that stand at its bars, and over them a column
 * for each bar that `asked` names by its id or its label, or none where it says null; with null for all, none.
 * Null where no bar is left with a column. Refused where a key names no bar or several, where two keys name
 * one bar, and where a value is no column.
 */
function columnsLaid(c: Context, sankey: Sankey, bars: readonly NodeItem[], asked: Record<string, unknown> | null): Record<ID, number> | null {
  const stands = new Set(bars.map((bar) => bar.id))
  const columns = Object.fromEntries(Object.entries((asked && sankey.columns) ?? {}).filter(([bar]) => stands.has(bar)))
  forBarsNamed(c, sankey.id, bars, 'columns', asked ?? {}, (id, key, column) => {
    if (column === null) delete columns[id]
    else if (typeof column === 'number' && Number.isInteger(column) && column >= 0 && column < SANKEY_LIMITS.columns) columns[id] = column
    else c.fail(noColumn(show(key), show(column)))
  })
  return Object.keys(columns).length > 0 ? columns : null
}

/**
 * Walks what `field` of `setSankey` says of bars: each key is one bar of the Sankey by its id or its label, and
 * `lay` is handed the bar, the key as sent and what is said of it, in the order sent. Refused where a key names
 * no bar or several, and where two keys name one bar.
 */
function forBarsNamed(c: Context, sankey: ID, bars: readonly NodeItem[], field: 'columns' | 'hand', asked: Record<string, unknown>, lay: (bar: ID, key: string, said: unknown) => void): void {
  const named = shapesMatcher(bars)
  const seen = new Set<ID>()
  for (const [key, said] of Object.entries(asked)) {
    const found = named(key)
    if (found.length === 0) return c.fail(noBarCalled(field, show(key), sankey))
    if (found.length > 1) return c.fail(linkFitsSeveral(field, show(key), found.map((bar) => bar.id)))
    const [{ id }] = found
    if (seen.has(id)) return c.fail(barNamedTwice(field, id))
    seen.add(id)
    lay(id, key, said)
  }
}

/**
 * The bars by hand of a Sankey as an operation leaves them: what the record says of its bars that stand, and
 * over that the entry of each bar that `asked` names by its id or its label, laid whole as the record keeps one
 * (`sankeyHandOf`: the bounds of the reader of a file), or none where it says null or nothing; with null for
 * all, none. Undefined where no bar is left by hand. Refused where an entry is no object of "x", "z" and
 * "height" alone, and where a value breaks its bound.
 */
function handLaid(c: Context, sankey: Sankey, bars: readonly NodeItem[], asked: Record<string, unknown> | null): Record<ID, SankeyHand> | undefined {
  const stands = new Set(bars.map((bar) => bar.id))
  const hand = new Map(Object.entries((asked && sankey.hand) ?? {}).filter(([bar]) => stands.has(bar)))
  forBarsNamed(c, sankey.id, bars, 'hand', asked ?? {}, (id, key, said) => {
    const { x, z, height, ...others } = isRecord(said) ? said : {}
    const entry = said === null ? undefined : isRecord(said) && Object.keys(others).length === 0 ? sankeyHandOf({ x, z, height }) : null
    if (entry === null) return c.fail(noPlaceByHand(show(key), show(said)))
    if (entry) hand.set(id, entry)
    else hand.delete(id)
  })
  return hand.size > 0 ? Object.fromEntries(hand) : undefined
}

/** The record with what it says by hand in the place of what it said; undefined where the record cannot hold that. */
function withHand(sankey: Sankey, hand: Record<ID, SankeyHand> | undefined): Sankey | undefined {
  const { hand: _before, ...rest } = sankey
  const record: Sankey = hand ? { ...rest, hand } : rest
  return isSankey(record) ? record : undefined
}

const samePlace = (one: SankeyHand | undefined, other: SankeyHand | undefined): boolean => one?.x === other?.x && one?.z === other?.z

/** How many bars that stand are said another way by hand than before, and how many that were said so are said so no more. */
function handChanged(was: Sankey, now: Sankey, bars: readonly NodeItem[]): { set: number; back: number } {
  let set = 0
  let back = 0
  for (const { id } of bars) {
    const [before, after] = [handOfBar(was, id), handOfBar(now, id)]
    if (!after) back += before ? 1 : 0
    else if (!samePlace(before, after) || before?.height !== after.height) set++
  }
  return { set, back }
}

/**
 * The record in which these bars stand where the Sankey lays them: what it says of each along the flow and
 * across it is gone, and a height by hand stays. `sankey` itself where it says no place of any of them.
 */
function withoutPlaces(sankey: Sankey, bars: Iterable<ID>): { record: Sankey; gaveUp: number } {
  const hand = new Map(Object.entries(sankey.hand ?? {}))
  let gaveUp = 0
  for (const bar of bars) {
    const said = hand.get(bar)
    if (!said || (said.x === undefined && said.z === undefined)) continue
    gaveUp++
    if (said.height === undefined) hand.delete(bar)
    else hand.set(bar, { height: said.height })
  }
  return { record: gaveUp === 0 ? sankey : (withHand(sankey, hand.size > 0 ? Object.fromEntries(hand) : undefined) ?? sankey), gaveUp }
}

/** The bars that stand whose column by hand is another than before, or none where it was one. */
function barsOfAnotherColumn(was: Sankey, now: Sankey, bars: readonly NodeItem[]): ID[] {
  const columnOf = (sankey: Sankey, bar: ID): number | undefined => (sankey.columns && Object.hasOwn(sankey.columns, bar) ? sankey.columns[bar] : undefined)
  return bars.flatMap(({ id }) => (columnOf(was, id) === columnOf(now, id) ? [] : [id]))
}

/** The bars of a Sankey whose place by hand its layout does not follow now. The tables of a batch are changed in place: the layout is read once and forgotten. */
function notFollowedNow(content: DiagramContent, sankey: ID): NodeItem[] {
  sankeysForgotten(content)
  const laid = sankeyLaid(content, sankey)
  sankeysForgotten(content)
  return laid ? barsNotFollowed(laid) : []
}

/** How many bars of a Sankey have another column by hand than before, and how many that had one have none now; a bar that went is not counted. */
function columnsChanged(was: Sankey, now: Sankey, bars: readonly NodeItem[]): { given: number; freed: number } {
  const [before, after] = [was.columns ?? {}, now.columns ?? {}]
  const given = Object.keys(after).filter((bar) => before[bar] !== after[bar]).length
  const freed = bars.filter((bar) => Object.hasOwn(before, bar.id) && !Object.hasOwn(after, bar.id)).length
  return { given, freed }
}

/** The order that `setSankey` asks for: the word for a search, or the names of bars of one column from the top. */
type OrderSent = 'tidy' | readonly string[]

function orderSent(c: Context, f: Fields): OrderSent | undefined {
  const sent = f.peek('order')
  if (sent === undefined || sent === 'tidy') return sent
  if (!Array.isArray(sent) || sent.length === 0 || !sent.every((one) => typeof one === 'string')) return c.fail(NO_ORDER)
  return sent
}

/** The bars that an order names, in the order said: each a bar of the Sankey by its id or its label, none twice, all of one column. */
function barsOrdered(c: Context, laid: SankeyLaid, names: readonly string[]): ID[] {
  if (names.length > laid.bars.length) return c.fail(orderNamesTooMany(names.length, laid.sankey.id, laid.bars.length))
  const named = shapesMatcher(laid.bars)
  const ordered = new Set<ID>()
  names.forEach((name, at) => {
    const found = named(name)
    if (found.length === 0) c.fail(noBarCalled(`order[${at}]`, show(name), laid.sankey.id))
    if (found.length > 1) c.fail(linkFitsSeveral(`order[${at}]`, show(name), found.map((bar) => bar.id)))
    if (ordered.has(found[0].id)) c.fail(barNamedTwice('order', found[0].id))
    ordered.add(found[0].id)
  })
  const [first] = ordered
  const columnOf = (bar: ID): number => laid.layout.bars.get(bar)?.column ?? 0
  const elsewhere = [...ordered].find((bar) => columnOf(bar) !== columnOf(first))
  if (elsewhere !== undefined) c.fail(orderOfSeveralColumns({ bar: first, column: columnOf(first) }, { bar: elsewhere, column: columnOf(elsewhere) }))
  return [...ordered]
}

/**
 * Lays an order on the bars of a Sankey. The order of a column is where its bars stand, so the bars of a column
 * whose order changes are given, in the new order, the places across the flow at which the layout has that
 * column now; the batch settles the Sankey at its end. "tidy" searches every column for an order with few
 * crossings; names give the bars named, from the top, the places that they hold among them. Answers how many
 * bars stand elsewhere, and the column where the order names bars.
 */
function layOrder(c: Context, content: DiagramContent, sankey: ID, order: OrderSent): { moved: number; column?: number; gaveUp: number } {
  // The tables of a batch are changed in place: the layout is read once of what they hold now, and forgotten.
  sankeysForgotten(content)
  const laid = sankeyLaid(content, sankey)
  sankeysForgotten(content)
  if (!laid) return { moved: 0, gaveUp: 0 }
  const places = laid.layout.bars
  // A bar by hand holds the place of its column at which it is laid, not the one at which it stands.
  const laidZ = (bar: ID): number => laid.hand.get(bar)?.laid.z ?? places.get(bar)?.z ?? 0
  const byHandZ = (bar: ID): number => (laid.hand.get(bar)?.followed ? (handOfBar(laid.sankey, bar)?.z ?? 0) : 0)
  const stacks = new Map<number, ID[]>()
  for (const [bar, place] of [...places].sort(([one], [other]) => laidZ(one) - laidZ(other))) {
    const stack = stacks.get(place.column)
    if (stack) stack.push(bar)
    else stacks.set(place.column, [bar])
  }
  const elsewhere: ID[] = []
  const lay = (stack: readonly ID[], next: readonly ID[]): void => {
    const moves = next.filter((bar, at) => bar !== stack[at])
    if (moves.length === 0) return
    elsewhere.push(...moves)
    // Every bar of the column is placed, not only those that move: a drawing that was never settled has them all at one place.
    // A bar that keeps its place among them keeps what it says by hand; one that moves gives it up (`leave`).
    next.forEach((bar, at) => {
      const { position } = content.nodes[bar]
      content.nodes[bar].position = { x: position.x, z: laid.sankey.at.z + laidZ(stack[at]) + (bar === stack[at] ? byHandZ(bar) : 0) }
    })
  }
  /** What the order leaves: the bars that stand elsewhere, each laid by the Sankey from now on. */
  const leave = (column?: number): { moved: number; column?: number; gaveUp: number } => {
    const { record, gaveUp } = withoutPlaces(laid.sankey, elsewhere)
    if (gaveUp > 0) layInto(content, withSankey(content, record))
    return { moved: elsewhere.length, ...(column !== undefined && { column }), gaveUp }
  }
  if (order === 'tidy') {
    const columns = [...stacks.values()]
    const bands = laid.bands.map((band) => ({ from: band.source.nodeId, to: band.target.nodeId, value: band.value, ...(laid.layout.bands.get(band.id)?.back && { back: true as const }) }))
    sankeyOrder(columns, bands).forEach((next, at) => lay(columns[at], next))
    return leave()
  }
  const ordered = barsOrdered(c, laid, order)
  const column = places.get(ordered[0])?.column ?? 0
  const stack = stacks.get(column) ?? []
  // The places that the bars named hold among them, from the top, go to those bars in the order said.
  const named = new Set(ordered)
  let next = 0
  lay(
    stack,
    stack.map((bar) => (named.has(bar) ? ordered[next++] : bar)),
  )
  return leave(column)
}

type SankeyChangeSent = {
  replace: boolean
  links: LinkSent[]
  layer: ID
  record: SankeyPatch
  columnsAsked: Record<string, unknown> | null | undefined
  handAsked: Record<string, unknown> | null | undefined
  order: OrderSent | undefined
  /** Nothing but links was sent: no `replace`, no field of the record, no columns, no hand, no order. */
  linksAlone: boolean
}

/** What a `setSankey` on a Sankey that stands was sent, each field refused in the order it is read. Nothing is laid here. */
function sankeyChangeSent(c: Context, f: Fields, scope: Scope, bars: readonly NodeItem[], was: Sankey): SankeyChangeSent {
  const { content } = scope
  const replace = f.boolean('replace') ?? false
  const links = f.peek('links') === undefined ? [] : linksSent(c, f, bars, replace)
  if (replace && links.length === 0) return c.fail(REPLACE_NEEDS_LINKS)
  const layerSent = f.peek('layer')
  const layer = layerSent === undefined ? (bars[0]?.layerId ?? groundLayerOf(content).id) : resolveLayer(c, scope, layerSent, 'layer').id
  const record: SankeyPatch = { ...recordSent(c, f), ...(f.isNull('unit') && { unit: null }) }
  const columnsAsked = f.isNull('columns') ? null : f.peek('columns')
  if (columnsAsked !== undefined && columnsAsked !== null && !isRecord(columnsAsked)) return c.fail(NO_COLUMNS)
  const handAsked = f.isNull('hand') ? null : f.peek('hand')
  if (handAsked !== undefined && handAsked !== null && !isRecord(handAsked)) return c.fail(NO_HAND)
  const order = orderSent(c, f)
  if (f.peek('id') !== undefined) return c.fail(keepsItsId(was.id))
  f.finish()
  const linksAlone = !replace && Object.keys(record).length === 0 && columnsAsked === undefined && handAsked === undefined && order === undefined
  if (links.length === 0 && linksAlone) return c.fail(NOTHING_TO_LAY)
  return { replace, links, layer, record, columnsAsked, handAsked, order, linksAlone }
}

/**
 * `setSankey` on a Sankey that stands. Its links are laid first, then what `replace` takes away, then the
 * record with its columns, then the order: each reads what the one before it left. The Sankey is not laid out
 * here: the batch lays it out once, at its end.
 */
function changeSankey(c: Context, f: Fields, scope: Scope, read: SankeysRead, was: Sankey): OpResult {
  const { content } = scope
  const bars = read.barsOf(was.id)
  const { replace, links, layer, record, columnsAsked, handAsked, order, linksAlone } = sankeyChangeSent(c, f, scope, bars, was)
  // A locked bar keeps its Sankey from every table, as it keeps it from a pasted one.
  const locked = links.length > 0 ? lockedBarsOf(content, was.id).map((bar) => bar.id) : []
  if (locked.length > 0) return c.fail(lockedBarsTakeNoLinks(was.id, listed(locked), locked[0], locked.length))
  if (!linksAlone) {
    const readings = 2 + (columnsAsked === undefined ? 0 : 1) + (handAsked === undefined ? 0 : HAND_WORK.readings) + (record.theme === undefined ? 0 : 1) + (order === undefined ? 0 : order === 'tidy' ? 3 : 2)
    tellSankeyWork(c, content, readings, (replace ? links.length * REPLACE_WORK.link : 0) + (handAsked === undefined ? 0 : read.bandsOf(was.id).length * HAND_WORK.band))
  }

  const parts: string[] = []
  const result: Pick<OpResult, 'ids' | 'removedShapes' | 'removedConnectors' | 'removedLoops'> = { ids: [] }
  if (links.length > 0) {
    const made = sankeyMerged(content, was.id, { rows: links, layer, newId: (prefix: 'n' | 'e') => c.ids.make(prefix), drawing: c.doc.settings })
    if (!made.ok) return c.fail(sankeyNotMade(scope, links, made))
    const next = withSankeyParts(content, { sankey: made.sankey, bars: made.bars.map((bar) => joinsLook(bar, c.doc.settings)), bands: made.bands, changed: made.changed })
    const barOf = barOfEnd(bars, made.bars)
    // Its bands are those that stood and then the new ones, as the tables hold them now.
    layLinkLooks([...read.bandsOf(was.id), ...made.bands].map((band) => next.edges[band.id]), links, barOf)
    layInto(content, next)
    result.ids = made.bars.map((bar) => bar.id)
    parts.push(...linksLaidSaid({ bars: made.bars.length, bands: made.bands.length, changed: made.changed.length }))
    if (replace) {
      const gone = dropUnnamed(c, scope, was.id, links, barOf)
      parts.push(...unnamedRemovedSaid({ bands: gone.bands.length, bars: gone.bars.length, others: gone.went.removedConnectors?.length ?? 0 }))
      if (gone.bars.length > 0) result.removedShapes = gone.bars
      if (gone.bands.length > 0) Object.assign(result, gone.went, { removedConnectors: [...gone.bands, ...(gone.went.removedConnectors ?? [])] })
      tellSankeyWork(c, content, 0, (made.bars.length + made.bands.length) * REPLACE_WORK.made + (gone.bands.length + gone.bars.length + (gone.went.removedConnectors?.length ?? 0)) * REPLACE_WORK.gone)
    }
  }
  // A column is said of a bar that stands now, a bar that the links made among them; and no column is kept for a bar that went.
  const barsNow = columnsAsked !== undefined || handAsked !== undefined || result.removedShapes ? readSankeys(content).barsOf(was.id) : bars
  const columns = columnsAsked !== undefined || result.removedShapes ? columnsLaid(c, was, barsNow, columnsAsked === undefined ? {} : columnsAsked) : undefined
  const patch: SankeyPatch = { ...record, ...(columns !== undefined && { columns }) }
  const patched = Object.keys(patch).length > 0 ? (patchedSankey(content, was.id, patch) ?? c.fail(RECORD_NOT_LAID)) : was
  // A bar that stands in another column gives up its place by hand, and then "hand" is laid: what it says of a bar holds.
  const inColumn = withoutPlaces(patched, columns === undefined ? [] : barsOfAnotherColumn(was, patched, barsNow))
  let gaveUp = inColumn.gaveUp
  const now = handAsked === undefined ? inColumn.record : (withHand(inColumn.record, handLaid(c, inColumn.record, barsNow, handAsked)) ?? c.fail(RECORD_NOT_LAID))
  if (now !== was) {
    layInto(content, withSankey(content, now))
    const { given, freed } = columnsChanged(was, now, barsNow)
    const byHand = handAsked === undefined ? { set: 0, back: 0 } : handChanged(inColumn.record, now, barsNow)
    parts.push(...recordSaid(was, now), ...columnsSaid(given, freed), ...handLaidSaid(byHand.set, byHand.back))
  }
  // Another theme deals every bar that stands now, a bar that the links made among them.
  const own = now.theme === was.theme ? 0 : dealTheme(c, content, readSankeys(content).barsOf(was.id), was.theme, now.theme)
  // A band that went back closes no ring any more where `replace` took a band of its ring away.
  if (result.removedConnectors) parts.push(...backsOpenedSaid(sankeyKeptTrue(content, was.id).forward.length))
  if (order !== undefined) {
    const stood = layOrder(c, content, was.id, order)
    parts.push(...orderSaid(stood.moved, stood.column))
    gaveUp += stood.gaveUp
  }
  parts.push(...placesGivenUpSaid(gaveUp))
  const notFollowed = handAsked ? notFollowedSaid(notFollowedNow(content, was.id)) : []
  const letGo = result.removedShapes ? letGoOfWays(c.doc).say : undefined
  const say = [sankeyChangedSaid(was.id, parts, links.length > 0 && linksAlone), ...setByHandReplacedSaid(own), ...notFollowed, ...wordsKeptSaid(was, now), ...(letGo ? [letGo] : [])].join(' ')
  // The bars follow before the next operation: the layout reads the order of a column from where its bars stand.
  if (now !== was && (handAsked !== undefined || columns !== undefined || order !== undefined)) c.barsBehind.add(content)
  return { op: 'setSankey', id: was.id, created: false, ...result, say }
}

const setSankey: Handler = (c, f, scope) => {
  const named = f.peek('sankey')
  if (named === undefined) return makeSankey(c, f, scope)
  const read = readSankeys(scope.content)
  return changeSankey(c, f, scope, read, resolveSankey(c, scope, read, named, 'sankey'))
}

/** The records of the Sankeys of a diagram, read as they are kept and without walking a shape or a connector. */
const recordsOf = (content: DiagramContent): readonly Sankey[] => sankeysOf(sankeysCarried(content))

/** The record of one Sankey of a diagram (`recordsOf`). */
const recordOf = (content: DiagramContent, sankey: ID): Sankey | undefined => recordsOf(content).find((one) => one.id === sankey)

/**
 * After an operation took a shape or a band away: a Sankey that says a column for a shape that is no bar of it
 * any more keeps what a file keeps of it (`sankeyKeptTrue`), and the answer says how many columns went and
 * which bands go back no more. Only a Sankey that says columns is asked, in one pass over the connectors, and
 * the diagram is read only where a shape of a column has no band of its Sankey left: that reading is told to
 * the budget as the one of a band that is made a plain connector.
 */
function columnsOfBarsAlone(c: Context, content: DiagramContent): string[] {
  const noBand = new Map<ID, Set<ID>>()
  for (const { id, columns } of recordsOf(content)) if (columns) noBand.set(id, new Set(Object.keys(columns)))
  if (noBand.size === 0) return []
  for (const id in content.edges) {
    const { sankey, source, target } = content.edges[id]
    const shapes = sankey === undefined ? undefined : noBand.get(sankey)
    if (!shapes) continue
    shapes.delete(source.nodeId)
    shapes.delete(target.nodeId)
  }
  const said: string[] = []
  for (const [sankey, shapes] of noBand) {
    if (shapes.size === 0) continue
    tellSankeyWork(c, content, 2)
    const kept = sankeyKeptTrue(content, sankey)
    said.push(...columnsLetGoSaid(sankey, kept.columns), ...kept.forward.map((band) => goesBackSaid(band, false)))
  }
  return said
}

/** The answer of an operation with these sentences after what it says. */
const sayingToo = (result: OpResult, said: readonly string[]): OpResult => (said.length > 0 ? { ...result, say: [...(result.say ? [result.say] : []), ...said].join(' ') } : result)

/** A handler that takes shapes away, after which no Sankey says a column for a shape that went or that is left without a band of it. A diagram without a Sankey is not read. */
const takingBarsToo =
  (takes: Handler): Handler =>
  (c, f, scope) => {
    const result = takes(c, f, scope)
    return sankeysHeld(scope.content) === 0 ? result : sayingToo(result, columnsOfBarsAlone(c, scope.content))
  }

/** `removeConnector`, after which no Sankey says a column for a bar that the band left without one. Only a band is asked. */
const removeConnectorOrBand: Handler = (c, f, scope) => {
  const band = sankeysHeld(scope.content) > 0 && resolveConnector(c, scope, f.peek('connector'), 'connector').sankey !== undefined
  const result = removeConnector(c, f, scope)
  return band ? sayingToo(result, columnsOfBarsAlone(c, scope.content)) : result
}

/** A bar as it stood before an `updateShape` that names it: where, and how tall. */
interface BarStood {
  id: ID
  sankey: ID
  position: Vec2
  height: number
}

/** What `updateShape` said of one bar of a Sankey, noted for the end of its batch. */
interface BarNoted {
  /** The place of the operation in its batch. */
  index: number
  content: DiagramContent
  sankey: ID
  bar: ID
  /** The bar by its name, as the operation named it. */
  named: Pick<NodeItem, 'id' | 'label'>
  /** The sentences that the operation said of the bar, as they stand in its answer. */
  said: string
  /** Whether the operation gave the bar a place, and whether it made the bar a height by hand. */
  placed: boolean
  tall: boolean
  /** Whether the batch carried the Sankey whole with this move among those that put every bar one same step away. */
  carried?: boolean
  /** Whether this is the operation that completed the step: it says the Sankey, not its bar. */
  whole?: boolean
}

/**
 * The bars of Sankeys among these shapes as they stand, each with the Sankey of a band at it. Which shapes of
 * the diagram are bars is asked once while one `updateShape` follows another (`barsSought`): the connectors are
 * walked then and the budget is told. An operation that names a bar tells the same again, as where each walked;
 * one that names none costs what it costs without a Sankey beside it.
 */
function barsAmong(c: Context, content: DiagramContent, shapes: readonly NodeItem[]): BarStood[] {
  let sought = c.barsSought.get(content)
  const walkedNow = sought === undefined
  if (!sought) c.barsSought.set(content, (sought = barsOfSankeys(content)))
  const { sankeyOf, walked } = sought
  const bars = shapes.flatMap(({ id, position, size }) => {
    const sankey = sankeyOf.get(id)
    return sankey === undefined ? [] : [{ id, sankey, position: { ...position }, height: size.height }]
  })
  if (walkedNow || bars.length > 0) tellSankeyWork(c, content, 0, walked * BAR_SOUGHT_WORK.connector)
  return bars
}

/** The three tables of a diagram that say its Sankeys. */
type SankeyTables = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

/** What is noted of a bar that `updateShape` placed, until its Sankey is carried or the batch ends. */
interface BarMoved {
  /** The place asked of the bar last. */
  asked: Vec2
  /** What the record said of the bar by hand before the first of its moves. */
  said: SankeyHand | undefined
  /** What its last move left of it in the record: where another operation says the bar another way since, that is the last word of the bar. */
  left: SankeyHand | undefined
  /** The place in the batch of the first of its moves. */
  since: number
}

/** The id of a diagram of the working copy of a batch: null for the one at the top, undefined where the copy holds it no more. */
function diagramIdIn(work: ArchDocument, content: DiagramContent): ID | null | undefined {
  return content === work ? null : Object.keys(work.diagrams ?? {}).find((one) => work.diagrams![one] === content)
}

/** The diagram of `doc` that a diagram of the working copy of a batch is: by its place in `work`. */
function diagramIn(doc: ArchDocument, work: ArchDocument, content: DiagramContent): DiagramContent | undefined {
  const id = diagramIdIn(work, content)
  if (id === null) return doc
  return id !== undefined && doc.diagrams && Object.hasOwn(doc.diagrams, id) ? doc.diagrams[id] : undefined
}

/**
 * Lays the Sankeys of a diagram of the working copy as their records say now, by the step that ends a batch
 * (`withSankeysSettled`). An operation changes a record and leaves the bars to the end of its batch, while
 * the layout reads the order of a column from where its bars stand and `updateShape` reads where a bar
 * stands: laid before such a reading, the operation meets the drawing that one operation a batch leaves. A Sankey whose
 * bars another operation moved whole since the diagram was last laid, or since the batch began, is carried.
 * The diagram is kept as it is laid, each bar as a copy of its own: the working copy is changed in place.
 */
function laySankeysNow(c: Context, content: DiagramContent): void {
  let bands = 0
  const ends = new Set<ID>()
  for (const id in content.edges) {
    const { sankey, source, target } = content.edges[id]
    if (sankey === undefined) continue
    bands++
    ends.add(source.nodeId).add(target.nodeId)
  }
  tellSankeyWork(c, content, BARS_LAID_WORK.readings, bands * BARS_LAID_WORK.band)
  const { sankeys: _root, trail: _trail, diagrams: _inside, ...top } = c.doc
  const tablesOf = (diagram: SankeyTables): ArchDocument => ({ ...top, nodes: diagram.nodes, edges: diagram.edges, ...sankeysCarried(diagram) })
  const stood = c.sankeysLaid.get(content) ?? diagramIn(c.start, c.doc, content)
  const made = withSankeysSettled(stood && tablesOf(stood), tablesOf(content))
  const { sankeys: _was, ...rest } = content
  layInto(content, { ...rest, nodes: made.nodes, edges: made.edges, ...sankeysCarried(made) })
  const nodes = { ...content.nodes }
  for (const id of ends) if (Object.hasOwn(nodes, id)) nodes[id] = { ...nodes[id], position: { ...nodes[id].position } }
  c.sankeysLaid.set(content, { nodes, edges: content.edges, ...sankeysCarried(content) })
  sankeysForgotten(content)
  c.barsTrue.add(content)
}

/** Notes the place that `updateShape` asked of a bar. A bar of which no other operation spoke since its last move keeps what the record said of it before the first one. */
function noteBarMoved(c: Context, content: DiagramContent, sankey: ID, bar: ID, asked: Vec2, said: SankeyHand | undefined, left: SankeyHand | undefined): void {
  const sankeys = c.barsMoved.get(content) ?? new Map<ID, Map<ID, BarMoved>>()
  c.barsMoved.set(content, sankeys)
  const moved = sankeys.get(sankey) ?? new Map<ID, BarMoved>()
  sankeys.set(sankey, moved)
  const had = moved.get(bar)
  const goesOn = had !== undefined && samePlace(had.left, said)
  moved.set(bar, { asked, said: goesOn ? had.said : said, left, since: goesOn ? had.since : c.index })
}

/**
 * The record of a Sankey of which this batch placed every bar one same step away, with its corner that step
 * on and each bar by hand as the record said it before its moves; a height by hand stays. The step is the one
 * that separates each place asked from where its bar lies once the record says the bars as before their moves:
 * carried by it, every bar stands at the place asked. Undefined where a bar was not placed, where another
 * operation said a bar by hand since its last move, where there is no such step, and where the corner would
 * stand past its bound.
 */
function carriedByMoves(c: Context, content: DiagramContent, sankey: Sankey, bars: readonly NodeItem[], bands: number): Sankey | undefined {
  const moved = c.barsMoved.get(content)?.get(sankey.id)
  if (!moved || !bars.every(({ id }) => moved.has(id) && samePlace(moved.get(id)!.left, handOfBar(sankey, id)))) return undefined
  tellSankeyWork(c, content, 0, 2 * bands * BARS_LAID_WORK.band)
  const hand = new Map(Object.entries(sankey.hand ?? {}))
  for (const { id } of bars) {
    const { said } = moved.get(id)!
    const entry = sankeyHandOf({ x: said?.x, z: said?.z, height: hand.get(id)?.height })
    if (entry) hand.set(id, entry)
    else hand.delete(id)
  }
  const before = withHand(sankey, hand.size > 0 ? Object.fromEntries(hand) : undefined)
  if (!before) return undefined
  const nodes = { ...content.nodes }
  for (const { id } of bars) nodes[id] = { ...nodes[id], position: moved.get(id)!.asked }
  /** How far the place asked of each bar is from where the bar lies with this record. */
  const askedFrom = (record: Sankey): Vec2[] | undefined => {
    const lies = settledOf(withSankey({ nodes, edges: content.edges, ...sankeysCarried(content) }, record), record.id)?.bars
    const away = bars.map(({ id }) => {
      const at = lies?.get(id)?.position
      const { asked } = moved.get(id)!
      return at && { x: asked.x - at.x, z: asked.z - at.z }
    })
    return away.every((by) => by !== undefined) ? away : undefined
  }
  const steps = askedFrom(before)?.map(({ x, z }) => ({ x: hundredth(x), z: hundredth(z) }))
  const step = steps?.[0]
  if (!steps || !step || (step.x === 0 && step.z === 0) || !steps.every(({ x, z }) => x === step.x && z === step.z)) return undefined
  const carried = { ...before, at: { x: hundredth(before.at.x + step.x), z: hundredth(before.at.z + step.z) } }
  if (!isSankey(carried)) return undefined
  return askedFrom(carried)?.every(({ x, z }) => Math.abs(x) < WRITTEN_WITHIN && Math.abs(z) < WRITTEN_WITHIN) ? carried : undefined
}

/** Marks what `updateShape` said of the bars of a Sankey, since the first move of each, as said before the batch carried that Sankey, and forgets those moves. */
function noteCarried(c: Context, content: DiagramContent, sankey: ID): void {
  const moved = c.barsMoved.get(content)?.get(sankey)
  if (!moved) return
  for (const note of c.barsNoted) {
    if (note.content !== content || note.sankey !== sankey) continue
    const since = moved.get(note.bar)?.since
    if (since !== undefined && note.index >= since) note.carried = true
  }
  c.barsMoved.get(content)!.delete(sankey)
}

/**
 * Says anew, as a batch ends, what `updateShape` said of a bar whose Sankey the batch then carried whole: an
 * operation answers for its one bar, and only the operation that completes the step knows that every bar went
 * it. Where the batch leaves no bar of that Sankey a place by hand that the record did not say before the
 * batch, the bar stands where the batch left it and is not placed by hand; a height that the operation gave it
 * stays said. Where another operation of the batch placed a bar of it, the answer says that the Sankey was
 * carried and nothing of how the batch leaves it. `start` and `after` are the drawing before and
 * after the batch, `work` the copy whose diagrams the notes name. Each diagram with such a note is read once.
 */
function sayBarsCarried(start: ArchDocument, work: ArchDocument, after: ArchDocument, results: OpResult[], noted: readonly BarNoted[]): void {
  const ends = new Map<DiagramContent, { left?: DiagramContent; carriedAlone: Map<ID, Sankey | undefined> }>()
  for (const { index, content, sankey, bar, named, said, placed, tall, carried, whole } of noted) {
    if (!carried) continue
    let end = ends.get(content)
    if (!end) ends.set(content, (end = { left: diagramIn(after, work, content), carriedAlone: new Map() }))
    const { left, carriedAlone } = end
    if (left && !carriedAlone.has(sankey)) {
      const stood = diagramIn(start, work, content)
      const was = stood && recordOf(stood, sankey)
      const now = was && recordOf(left, sankey)
      const placesNone = ({ id }: NodeItem): boolean => {
        const says = handOfBar(now!, id)
        return (says?.x === undefined && says?.z === undefined) || samePlace(handOfBar(was!, id), says)
      }
      carriedAlone.set(sankey, was && now && readSankeys(left).barsOf(sankey).every(placesNone) ? now : undefined)
    }
    const record = left && carriedAlone.get(sankey)
    const stands = left && Object.hasOwn(left.nodes, bar) ? left.nodes[bar] : undefined
    const answer = results[index]
    if (answer?.say === undefined || !answer.say.includes(said)) continue
    if (record && stands && whole) continue
    const anew = record && stands ? [...(placed ? [barCarriedSaid(stands, sankey)] : []), ...barHeldSaid(stands, sankey, { hand: handOfBar(record, bar), byHandNow: tall })].join(' ') : whole ? sankeyWentCarriedSaid(sankey) : barWentCarriedSaid(named, sankey)
    results[index] = { ...answer, say: answer.say.replace(said, () => anew) }
  }
}

/** Lays one record into the working copy of a batch, which forgets what it remembered of the layout: the tables are changed in place. */
function layRecord(content: DiagramContent, record: Sankey): void {
  layInto(content, withSankey(content, record))
  sankeysForgotten(content)
}

/**
 * The record of a Sankey of which every bar is said one same step away by hand, with its corner that step on
 * and no place by hand: the Sankey is carried, as where a person drags all its bars. Undefined in every other
 * case, and where the corner would stand past its bound.
 */
function carriedByHand(sankey: Sankey, bars: readonly NodeItem[]): Sankey | undefined {
  const first = handOfBar(sankey, bars[0].id)
  if (!first || (first.x === undefined && first.z === undefined) || !bars.every((bar) => handOfBar(sankey, bar.id) && samePlace(handOfBar(sankey, bar.id), first))) return undefined
  const { record } = withoutPlaces(sankey, bars.map((bar) => bar.id))
  const carried = { ...record, at: { x: hundredth(sankey.at.x + (first.x ?? 0)), z: hundredth(sankey.at.z + (first.z ?? 0)) } }
  return isSankey(carried) ? carried : undefined
}

/**
 * A bar that `updateShape` put elsewhere stands there by hand, as where a person drags it: the one writer of a
 * place by hand works what the record says (`withBarsInHand`), from the drawing as it stood before the
 * operation. Where the record then says no other place of the bar, the bar is not held: one that stood by hand
 * stands where it stood, and any other is laid by its Sankey. The place asked is noted, and where every bar of
 * the Sankey has then been put one same step away, the Sankey is carried in this operation (`carriedByMoves`,
 * `carriedByHand`): what follows in the batch meets a carried Sankey. Answers the place that was asked where
 * the bar is not held there, and that the move carried the Sankey whole.
 */
function barPlaced(c: Context, content: DiagramContent, bar: NodeItem, stood: BarStood): { notAt?: Vec2; carried?: boolean } {
  const tables = (nodes: DiagramContent['nodes']): ArchDocument => ({ ...c.doc, nodes, edges: content.edges, ...sankeysCarried(content) })
  const before = recordOf(content, stood.sankey)
  const bands = Object.values(content.edges).filter((edge) => edge.sankey === stood.sankey).length
  tellSankeyWork(c, content, BAR_PLACED_WORK.readings, bands * BAR_PLACED_WORK.band)
  const asked = { ...bar.position }
  const left = withBarsInHand(tables({ ...content.nodes, [bar.id]: { ...bar, position: stood.position } }), tables(content.nodes), new Set([bar.id]))
  layInto(content, { ...content, ...sankeysCarried(left) })
  sankeysForgotten(content)
  const read = readSankeys(content)
  const now = read.sankeyOf(stood.sankey)
  const [said, says] = [before && handOfBar(before, bar.id), now && handOfBar(now, bar.id)]
  const held = now !== undefined && !samePlace(said, says) && (says?.x !== undefined || says?.z !== undefined)
  if (!held && says && samePlace(said, says)) bar.position = stood.position
  if (!now) return { notAt: asked }
  noteBarMoved(c, content, now.id, bar.id, asked, said, says)
  const bars = read.barsOf(now.id)
  const byMoves = carriedByMoves(c, content, now, bars, bands)
  const carried = byMoves ?? (held ? carriedByHand(now, bars) : undefined)
  if (!carried) return held ? {} : { notAt: asked }
  if (byMoves) for (const { id } of bars) content.nodes[id].position = { ...c.barsMoved.get(content)!.get(now.id)!.get(id)!.asked }
  noteCarried(c, content, now.id)
  layRecord(content, carried)
  return { carried: true }
}

/**
 * The bars of one Sankey that `updateShape` made another height are that tall by hand: the record says so,
 * within the bounds of the reader of a file. False where the height breaks them: the bars are then as tall as
 * their Sankey lays them.
 */
function barsMadeTall(c: Context, content: DiagramContent, sankey: ID, bars: readonly NodeItem[]): boolean {
  const record = recordOf(content, sankey)
  if (!record) return false
  const hand = new Map(Object.entries(record.hand ?? {}))
  for (const bar of bars) {
    const entry = sankeyHandOf({ ...hand.get(bar.id), height: bar.size.height })
    if (!entry) return false
    hand.set(bar.id, entry)
  }
  tellSankeyWork(c, content, 0, bars.length * BAR_SOUGHT_WORK.tall)
  const tall = withHand(record, Object.fromEntries(hand))
  if (tall) layRecord(content, tall)
  return tall !== undefined
}

/**
 * What of a bar an `updateShape` says: the Sankey lays each, or the record says it by hand. Read from what was
 * sent and not marked as read: `updateShape` reads its fields in its own order, and a refusal lists them so.
 */
function saidOfBars(f: Fields): { place: boolean; height: boolean; goBack: string[] } {
  const sent = f.source()
  const said = (key: string): boolean => Object.hasOwn(sent, key) && sent[key] !== undefined && sent[key] !== null
  const size = said('size') ? sent.size : undefined
  const sized = (key: string): boolean => isRecord(size) && size[key] !== undefined
  const goBack = [...(sized('width') ? ['width'] : []), ...(sized('depth') ? ['depth'] : []), ...(said('rotation') ? ['turn'] : []), ...(said('lift') ? ['lift'] : [])]
  return { place: said('position'), height: sized('height'), goBack }
}

/**
 * `updateShape`, which may name bars of Sankeys. A bar stands where its Sankey lays it, unless the record says
 * it by hand: so a place that the operation gives one bar is held by hand (`barPlaced`), and a height that it
 * gives bars too (`barsMadeTall`). A width, a depth, a turn and a lift are the Sankey's: they go back when the
 * batch ends, and the answer says so. An operation that says none of these, or that names no bar, is
 * `updateShape` as it is, and a diagram without a Sankey is not read.
 */
const updateShapeOrBar: Handler = (c, f, scope) => {
  const { content } = scope
  const asked = sankeysHeld(content) === 0 ? undefined : saidOfBars(f)
  if (!asked || (!asked.place && !asked.height && asked.goBack.length === 0)) return updateShape(c, f, scope)
  let stood = barsAmong(c, content, f.peek('shapes') === 'all' ? Object.values(content.nodes) : shapesOf(c, f, scope))
  if (stood.length > 0 && !c.barsTrue.has(content)) {
    laySankeysNow(c, content)
    stood = stood.map((bar) => ({ ...bar, position: { ...content.nodes[bar.id].position }, height: content.nodes[bar.id].size.height }))
  }
  const result = updateShape(c, f, scope)
  if (stood.length === 0) return result
  const placed = asked.place && stood.length === 1 ? barPlaced(c, content, content.nodes[stood[0].id], stood[0]) : undefined
  const madeTall = new Map<ID, NodeItem[]>()
  for (const was of asked.height ? stood : []) {
    const bar = content.nodes[was.id]
    if (bar.size.height !== was.height) madeTall.set(was.sankey, [...(madeTall.get(was.sankey) ?? []), bar])
  }
  let tall = 0
  let tooTall = false
  for (const [sankey, bars] of madeTall) {
    if (barsMadeTall(c, content, sankey, bars)) tall += bars.length
    else tooTall = true
  }
  // The bars lie as the record says before the next operation reads one, and what the Sankey lays goes back.
  // A height that the record keeps moves no bar.
  if (placed || tooTall || asked.goBack.length > 0) laySankeysNow(c, content)
  const said: string[] = []
  if (stood.length === 1) {
    const [{ id, sankey }] = stood
    const named = content.nodes[id]
    const record = !placed?.carried && (placed || tall > 0) ? recordOf(content, sankey) : undefined
    const ofBar = placed?.carried ? [sankeyCarriedSaid(sankey)] : barHeldSaid(named, sankey, { hand: record && handOfBar(record, id), byHandNow: tall > 0 || (placed !== undefined && !placed.notAt), notAt: placed?.notAt })
    if (ofBar.length > 0) c.barsNoted.push({ index: c.index, content, sankey, bar: id, named: { id, label: named.label }, said: ofBar.join(' '), placed: placed !== undefined, tall: tall > 0, ...(placed?.carried && { carried: true, whole: true }) })
    said.push(...ofBar)
  } else if (tall > 0) said.push(barsTallSaid(tall, content.nodes[stood[0].id].size.height))
  return sayingToo(result, [...said, ...barsGoBackSaid(stood.length, [...(tooTall ? ['height'] : []), ...asked.goBack])])
}

/**
 * `updateShape` as it is sent: with "fromPhase" what it sends counts from that phase on, by the writer that the
 * edit of a person goes through (./shapeFromPhase.ts). With the first phase named, and without the word, it is
 * `updateShapeOrBar`.
 */
const updateShapeFromPhase: Handler = (c, f, scope) => {
  const from = readFromPhase(f, phaseDoor(c), NULL_TAKES_OFF.updateShape)
  if (from === undefined) return updateShapeOrBar(c, f, scope)
  if (from.first) return sayingToo(updateShapeOrBar(c, f, scope), [firstPhaseSaid(from.phase)])
  const { every, nodes } = shapesToUpdate(c, f, scope)
  const concept = f.text('concept')
  const sent: SentFromPhase = { label: readLabel(f), ...readPlace(f), size: f.inside('size', readSize), concept: concept === undefined ? undefined : findConcept(c.fail, concept).id, kind: f.oneOf('kind', SHAPE_KINDS) }
  ofOneShape(c, nodes, sent.label, sent)
  const door: ShapeDoor = {
    ...phaseDoor(c),
    nameShape,
    labelKept: (node, label) => labelKept(c, node, label),
    signFits: (node, was) => void (node.style.prompt !== undefined && node.style.prompt !== was.style.prompt && withinLabelOf(c, was, promptSwapped(was.label, was.style.prompt, node.style.prompt))),
    keepPictures: (node) => keepPicturesAtHome(c, node),
    kindWent: (node) => wentWithKind(c, node),
    ownBodyWent: (node, was) => ownBodyWent(c, node, was),
    sayColumns: (node) => sayColumns(c, node),
    barsAmong: (shapes) => new Set(sankeysHeld(scope.content) === 0 ? [] : barsAmong(c, scope.content, shapes).map(({ id }) => id)),
    tellWork: (units) => {
      c.walking.work += units
      c.askTheCount()
    },
  }
  const { say, drawn } = editShapesFromPhase(door, scope, nodes, from.phase, sent)
  const built = nodes.length === 1 && sent.size !== undefined ? builtParts(drawn[0]) : null
  return nodes.length === 1 && !every
    ? { op: 'updateShape', id: nodes[0].id, ...(built && { size: built.size }), say: built ? `${built.note} ${say}` : say }
    : { op: 'updateShape', ids: nodes.map((node) => node.id), say }
}

/** What an operation of a connector says of a band: its amount, that it is a plain connector again, whether it goes back, and its bend. */
interface BandAsked {
  amount?: number
  plain: boolean
  back?: boolean
  /** The bend to lay; a number that is no bend (`isBandBow`) straightens the band. */
  bow?: number
}

/** Whether what an operation says of a band needs the band asked: a number that is no bend does only where the connector says a bend. */
function asksTheBand(edge: EdgeItem, asked: BandAsked): boolean {
  const ofTheBend = asked.bow !== undefined && (isBandBow(asked.bow) || edge.bow !== undefined)
  return asked.plain || asked.amount !== undefined || asked.back !== undefined || ofTheBend
}

/** Whether a band from one bar to another closes a ring: bands of the Sankey lead from the bar that it reaches back to the bar that it leaves. */
function leadsBack(bands: readonly Band[], from: ID, to: ID): boolean {
  const reached = new Map<ID, ID[]>()
  for (const band of bands) {
    const ends = reached.get(band.source.nodeId)
    if (ends) ends.push(band.target.nodeId)
    else reached.set(band.source.nodeId, [band.target.nodeId])
  }
  const seen = new Set<ID>([to])
  const open = [to]
  for (let bar = open.pop(); bar !== undefined; bar = open.pop()) {
    if (bar === from) return true
    for (const next of reached.get(bar) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      open.push(next)
    }
  }
  return false
}

/**
 * The Sankey of which a connector between two shapes is a band: both are bars of it. Refused where they are
 * not two bars of one Sankey, where that Sankey holds no band more, and, for a band that is to go `back`,
 * where it closes no ring.
 */
function sankeyForBand(c: Context, read: SankeysRead, from: NodeItem, to: NodeItem, back: boolean): Sankey {
  if (from.id === to.id) return c.fail(valueNeedsBars({ is: 'itself', shape: from }))
  const [one, other] = [read.sankeyOfBar(from.id), read.sankeyOfBar(to.id)]
  const either = one ?? other
  if (!either) return c.fail(valueNeedsBars({ is: 'neither', from, to }))
  if (!one || !other) return c.fail(valueNeedsBars({ is: 'outside', shape: one ? to : from, sankey: either.id }))
  if (one !== other) return c.fail(valueNeedsBars({ is: 'two', from, to, of: [one.id, other.id] }))
  if (read.bandsOf(one.id).length >= SANKEY_LIMITS.bands) return c.fail(bandsFull(one.id))
  if (back && !leadsBack(read.bandsOf(one.id), from.id, to.id)) return c.fail(closesNoRing(from, to))
  return one
}

/**
 * Lays what `updateConnector` says of a band on a connector: null for its amount makes it a plain connector
 * that says no amount; an amount is the amount of a band, and makes a connector between two bars of one Sankey
 * a band of it, without the font that it had; `back` marks a band of a ring, or takes the mark off; `bow` bends a
 * band as the connector stands after those, or straightens it. Answers what it did, a sentence each.
 */
function changeBand(c: Context, scope: Scope, edge: EdgeItem, asked: BandAsked): string[] {
  tellSankeyWork(c, scope.content, 1)
  const { nodes } = scope.content
  const [from, to] = [nodes[edge.source.nodeId], nodes[edge.target.nodeId]]
  const read = readSankeys(scope.content)
  const said: string[] = []
  const carried = read.isBand(edge) ? edge.value : undefined
  let sankey = carried === undefined ? undefined : read.sankeyOf(edge.id)
  if (asked.plain) {
    if (sankey && carried !== undefined) said.push(bandIsPlainSaid(edge.id, sankey, carried, read.bandsOf(sankey.id).length - 1))
    layInto(edge, asPlainConnector(edge))
    delete edge.value
    if (sankey) {
      // Making the Sankey say what a file keeps reads the diagram twice more.
      tellSankeyWork(c, scope.content, 2)
      const kept = sankeyKeptTrue(scope.content, sankey.id)
      said.push(...columnsLetGoSaid(sankey.id, kept.columns), ...kept.forward.map((band) => goesBackSaid(band, false)))
    }
    sankey = undefined
  } else if (asked.amount !== undefined && sankey && carried !== undefined) {
    if (carried !== asked.amount) said.push(bandCarriesSaid(edge.id, sankey, asked.amount, carried))
    edge.value = asked.amount
  } else if (asked.amount !== undefined) {
    sankey = sankeyForBand(c, read, from, to, false)
    Object.assign(edge, { value: asked.amount, sankey: sankey.id })
    said.push(connectorIsBandSaid(edge.id, sankey, asked.amount))
    // A band bears no label: the font of the connector goes with the change.
    if (edge.style.font !== undefined) {
      delete edge.style.font
      said.push(FONT_WENT_WITH_THE_BAND)
    }
  }
  if (asked.back === true) {
    if (!sankey) return c.fail(backNeedsBand(edge.id))
    if (!leadsBack(read.bandsOf(sankey.id), from.id, to.id)) return c.fail(closesNoRing(from, to))
    if (!edge.back) said.push(goesBackSaid(edge.id, true))
    edge.back = true
  } else if (asked.back === false && edge.back) {
    delete edge.back
    said.push(goesBackSaid(edge.id, false))
  }
  if (asked.bow !== undefined && isBandBow(asked.bow)) {
    if (!sankey) return c.fail(bowNeedsBand(edge.id))
    if (edge.bow !== asked.bow) said.push(bandBendsSaid(edge.id, asked.bow, edge.bow))
    edge.bow = asked.bow
  } else if (asked.bow !== undefined && edge.bow !== undefined) {
    said.push(sankey ? bandStraightSaid(edge.id, edge.bow) : bendOffConnectorSaid(edge.id, edge.bow))
    delete edge.bow
  }
  return said
}

const removeSankey: Handler = (c, f, scope) => {
  const { content } = scope
  const read = readSankeys(content)
  const sankey = resolveSankey(c, scope, read, f.peek('sankey'), 'sankey')
  const keeps = f.boolean('keepShapes') ?? false
  f.finish()
  const bars = read.barsOf(sankey.id).map((bar) => bar.id)
  const bands = new Set(read.bandsOf(sankey.id).map((band) => band.id))
  // The record goes and its bands are plain connectors; then, unless they are kept, the bars go as shapes go, with every connector at them.
  layInto(content, withoutSankeys(content, [sankey.id]))
  if (keeps) return { op: 'removeSankey', id: sankey.id, say: sankeyRemovedBarsKept(sankey.id, bars.length, bands.size) }
  const went = dropShapes(c, scope, new Set(bars))
  const others = (went.removedConnectors ?? []).filter((connector) => !bands.has(connector)).length
  const removed = sankeyRemoved(sankey.id, bars.length, bands.size, others)
  const letGo = letGoOfWays(c.doc).say
  return { op: 'removeSankey', id: sankey.id, ids: bars, ...went, say: letGo ? `${removed} ${letGo}` : removed }
}

/** The level of the step back as a caller writes it: a share within the model's bounds, or the word for "reckon it". */
function dimLevelAsked(c: Context, f: Fields): number | typeof DIM_AUTO | undefined {
  const asked = f.peek('dimLevel')
  if (asked === undefined || asked === DIM_AUTO) return asked
  if (typeof asked === 'number' && asked >= DIM_LEVEL.least && asked <= DIM_LEVEL.most) return asked
  return c.fail(
    `"dimLevel" must be "${DIM_AUTO}" (reckoned from the background) or a number from ${DIM_LEVEL.least} (the rest nearly gone) to ${DIM_LEVEL.most} (the rest almost as drawn), not ${show(asked)}.`,
  )
}

/**
 * The size asked for the text on the shapes of the drawing: brought to the decimals of its field first, as a
 * file is read, and then held to the bounds of the field. Null asks for the usual size.
 */
function shapeFontSizeAsked(f: Fields): number | null | undefined {
  if (f.isNull('shapeFontSize')) return null
  const asked = f.number('shapeFontSize', -Infinity, Infinity)
  return asked === undefined ? undefined : (asTextSizeField(asked) ?? f.number('shapeFontSize', TEXT_SIZE_FIELD.least, TEXT_SIZE_FIELD.most))
}

/** Why the drawing keeps its number for the text on its shapes: what a text would come to, and which way to go. */
function shapeTextStays(asked: number | null, size: number, met: TextSizeBound): string {
  const small = met === 'least'
  return `"shapeFontSize" ${asked === null ? `null goes back to ${size}, which` : size} would make some text on a shape too ${small ? 'small' : 'large'} to keep its proportions. Nothing was changed. Send a number ${small ? 'larger' : 'smaller'} than ${size}.`
}

/** What `setSettings` answers where it is told `bundles`: the file gains or loses one key, so the answer says what is drawn. `onUndrawn`: where it is turned on and no bundle is drawn; the sentence of the cause follows. `alone`: where nothing else was asked. `onAlready`, `offAlready`: where the drawing said so before, and nothing turns. */
const BUNDLES_ANSWERED = {
  on: 'Curved connectors are now bundled: three or more of one colour, width and dash between the same two zones or shapes run side by side.',
  onUndrawn: 'Bundling is on.',
  alone: 'Nothing else changed in the file.',
  off: 'Bundling is off. Every connector is drawn alone again.',
  onAlready: 'Curved connectors are bundled already.',
  offAlready: 'Bundling is off already.',
}

/**
 * The sentence of the answer for `bundles` as asked of a drawing that `was` bundled or not: none where the
 * operation does not name it, and that it is so already where nothing turns. `undrawn`: where it is turned on,
 * why the drawing lays no bundle (`whyNoCable`), or nothing where it lays one: the answer then ends with the
 * sentence that the command says. No cable is counted.
 */
function bundlesSaid(f: Fields, bundles: boolean | undefined, was: boolean, undrawn: () => ReturnType<typeof whyNoCable>): string | undefined {
  if (bundles === undefined) return undefined
  if (bundles === was) return bundles ? BUNDLES_ANSWERED.onAlready : BUNDLES_ANSWERED.offAlready
  if (!bundles) return BUNDLES_ANSWERED.off
  const alone = Object.keys(f.source()).every((key) => key === 'op' || key === 'bundles')
  const cause = undrawn()
  if (cause) return `${BUNDLES_ANSWERED.onUndrawn} ${alone ? `${BUNDLES_ANSWERED.alone} ` : ''}${NOT_BUNDLED[cause]}`
  return alone ? `${BUNDLES_ANSWERED.on} ${BUNDLES_ANSWERED.alone}` : BUNDLES_ANSWERED.on
}

/** What `setSettings` answers where it is told `layersApart`: nothing is moved, so the answer says what the flat view does. `clear`, `no-room`: where it is turned on and no layer goes down (`layersGo`). */
const LAYERS_ANSWERED = {
  apart: 'In the flat view each layer now lies below the one above it. Nothing was moved: the 3D view and the positions are as they were.',
  clear: 'It is set, and nothing looks different: no two layers lie over one another.',
  'no-room': 'It is set, and nothing looks different: laid apart, the layers would pass the bounds of what a file may hold.',
  onAlready: 'The layers lie apart in the flat view already.',
  off: 'In the flat view each layer lies where its shapes stand again.',
  offAlready: 'The layers do not lie apart in the flat view: nothing changed.',
}

/** The sentence of the answer for `layersApart` as asked of a drawing that `was` so or not. Where it is turned on the shapes of the whole drawing are read once, told to the batch before they are. */
function layersApartSaid(c: Context, apart: boolean | undefined, was: boolean): string | undefined {
  if (apart === undefined) return undefined
  if (apart === was) return apart ? LAYERS_ANSWERED.onAlready : LAYERS_ANSWERED.offAlready
  if (!apart) return LAYERS_ANSWERED.off
  c.walking.work += allScopes(c.doc).reduce((sum, { content }) => sum + LAYING_PLACE_WORK * placesRead(Object.values(content.nodes)), 0)
  c.askTheCount()
  return LAYERS_ANSWERED[layersGo(c.doc)]
}

/** What `setSettings` answers where it lays a colour of the grid that the stage does not draw: the drawing keeps it and shows the usual grid. */
function gridColourSaid(settings: DocSettings, laid: Color | null | undefined): string | undefined {
  return laid && !gridColourReads(documentBackground({ settings }), laid) ? `The grid colour ${laid} is kept, but it is too close to the canvas colour to show, so the usual grid is drawn.` : undefined
}

/**
 * The picture of the canvas as `setSettings` was asked for it, judged whole with nothing laid: undefined where
 * neither field was sent. What it answers lays the table of files and the two words, through the one writer of
 * the canvas picture, and says what then stands.
 */
function canvasPictureAsked(c: Context, f: Fields): (() => string | undefined) | undefined {
  const fields = PICTURE_WORDS.canvas
  const off = f.isNull(fields.picture)
  const sent = f.peek(fields.picture)
  if (f.isNull(fields.tile)) c.fail(canvasPictureSent.tileNull(fields.tile, PICTURE_TILE))
  const tile = f.number(fields.tile, PICTURE_TILE.least, PICTURE_TILE.most)
  const stood = canvasPictureId(c.doc.settings)
  const write = (id: ID | undefined): void => {
    c.doc.settings = withCanvasPicture(c.doc.settings, id, tile)
  }
  if (off) {
    if (tile !== undefined) c.fail(canvasPictureSent.tileBesideNone(fields.tile, tile, fields.picture))
    return () => {
      write(undefined)
      return stood === undefined ? canvasPictureSent.noneStood : canvasPictureSent.takenOff
    }
  }
  if (sent === undefined) {
    if (tile === undefined) return undefined
    if (stood === undefined) c.fail(canvasPictureSent.tileAlone(fields.tile, tile, fields.picture))
    return () => {
      write(stood)
      return canvasPictureSent.tileLaid(tile)
    }
  }
  const picture = sentPicture(c, sent, fields.picture)
  return () => {
    layFiles(c, picture.files)
    write(picture.id)
    const width = canvasPictureFill(c.doc, c.doc.settings)?.tile
    return width === undefined ? undefined : canvasPictureSent.laid(picture.id, picture.name, width)
  }
}

/**
 * The gradient of the canvas as `setSettings` was asked for it, judged whole with nothing laid: undefined where
 * none of the three fields was sent. `write` lays it, turns it or takes it off through the two doors of the canvas
 * (../model/fillRun.ts) and says what then stands; `lays` says whether it leaves a gradient on the canvas. A colour
 * is laid as it was sent, without the blanks round it, or as the ready colour that its id names: so a file keeps
 * it, and a taking off gives the canvas colour back as it was written. Every refusal is a fixed sentence.
 */
function canvasGradientAsked(c: Context, f: Fields, background: Color | undefined): { lays: boolean; write: () => string } | undefined {
  const words = CANVAS_RUN_WORDS
  const says = canvasGradientSays
  if (f.isNull(words.from)) c.fail(says.noNull(words.from))
  const off = f.isNull(words.to)
  if (f.isNull(words.direction)) c.fail(says.noNull(words.direction))
  const colour = (sent: unknown): Color | undefined => {
    if (typeof sent !== 'string') return undefined
    const written = sent.trim()
    const id = written.toLowerCase()
    return BACKGROUNDS.find((ready) => ready.id === id)?.color ?? (isHexColor(written) ? written : undefined)
  }
  const from = f.taken(words.from, colour, says.noColour)
  const to = f.taken(words.to, colour, says.noColour)
  const direction = f.taken(words.direction, (sent) => FILL_DIRECTIONS.find((one) => one === sent), says.noDirection)
  if (!off && from === undefined && to === undefined && direction === undefined) return undefined
  // The look that stands when the operation arrives: a look of the same operation does not change the judgement.
  const look = lookOfTheCanvas(c.doc.settings)
  if (look) c.fail(says.waits(look))
  if (off) {
    if (from !== undefined || direction !== undefined) c.fail(says.offAlone)
    return {
      lays: false,
      write: () => {
        const stood = c.doc.settings
        c.doc.settings = withoutCanvasRun(stood)
        return c.doc.settings === stood ? says.noneStood : says.takenOff
      },
    }
  }
  if (background !== undefined) c.fail(says.besideBackground)
  // A direction alone turns the gradient that the canvas shows: the ends that stand and the new direction.
  const shown = canvasRun(c.doc.settings) !== undefined
  const first = from ?? (shown && to === undefined ? c.doc.settings.backgroundFrom : undefined)
  const last = to ?? (shown && from === undefined ? c.doc.settings.backgroundTo : undefined)
  if (first === undefined || last === undefined) return c.fail(says.together)
  return {
    lays: true,
    write: () => {
      // Where the canvas shows no gradient the usual direction is said, so a direction that stood unseen goes off.
      c.doc.settings = withCanvasRun(c.doc.settings, { from: first, to: last, direction: direction ?? (shown ? undefined : FILL_DIRECTION_USUAL) })
      return direction !== undefined && from === undefined ? says.turned(direction) : says.laid(documentBackground(c.doc))
    },
  }
}

/** The sentences of one answer, in their order: undefined where there is none. */
function sentences(...said: Array<string | undefined>): string | undefined {
  return said.filter((one) => one !== undefined).join(' ') || undefined
}

/**
 * The background of one sub-diagram, the one setting that it may say for itself. The answer says what it is drawn on
 * now, and where the look of the drawing covers the colour that it says.
 */
function setOwnBackground(c: Context, f: Fields, id: ID, where: string): OpResult {
  const off = f.isNull('background')
  const color = f.color('background', { names: BACKGROUNDS, gradient: canvasGradientSays.noneInside })
  if ((!off && color === undefined) || Object.keys(f.source()).some((key) => !OF_ONE_DIAGRAM.includes(key))) {
    c.fail('a sub-diagram says "background" for itself and no other setting. The other settings belong to the whole document, not to one sub-diagram: remove "diagram".')
  }
  const stood = c.doc.diagrams![id].background
  layOwn(c.doc, id, color)
  const { settings } = c.doc
  const says = color === undefined ? `that of the drawing${stood === undefined ? '' : ' again'}: ${documentBackground(c.doc)}` : `now ${color}`
  const covered = color !== undefined && settings.palette ? `It is kept and not seen: the look ${LOOK_NAMES[settings.palette]} colours the whole drawing until "palette": "none".` : undefined
  const alone = color !== undefined && !covered && (canvasPictureId(settings) !== undefined || canvasRun(settings)) ? 'The picture and the gradient of the canvas are not drawn there.' : undefined
  return { op: 'setSettings', say: sentences(`The background of ${where} is ${says}.`, covered, alone) }
}
/**
 * Lays one turn of notation on its shape. As every change of sort does, it takes the shape out of the look of the
 * drawing first and into it again after, so that "As drawn" gives what the same turn makes with no look.
 */
function layInNotation(c: Context, scope: Scope, turn: NotationTurn, to: string): void {
  const node = scope.content.nodes[turn.id]
  const [wasZone, turned] = [node.kind === 'zone', node.rotation]
  node.style = shapeOutOfLook(node, c.doc.settings).style
  layTurn(shapeThemeOf(c.doc), node, turn)
  if (!wasZone && node.kind === 'zone') noZoneRoundALoop(c, scope, node, `"to" "${to}"`)
  if (turned !== 0 && node.rotation === 0) standsUpright(c, node, turned)
  node.style = shapeIntoLook(node, c.doc.settings).style
  laidIntoLook(c.hand, scope.content, node, c.doc.settings)
}

/** The drawing, or the one diagram that it names, in another notation (./turnNotation.ts). */
const setNotation: Handler = (c, f, scope) => {
  const scopes = new Map(allScopes(c.doc).map((each) => [each.diagramId, each]))
  const door: NotationDoor = {
    doc: c.doc,
    diagram: f.peek('diagram') === undefined ? undefined : scope.diagramId,
    fail: c.fail,
    warn: c.warn,
    tell: (work) => {
      c.walking.work += work
      c.askTheCount()
    },
    lay: (turn, to) => layInNotation(c, scopes.get(turn.diagram) ?? scope, turn, to),
  }
  return { op: 'setNotation', ...setNotationBy(f, door) }
}

/** What one asking of `brandWork` tells of the work of its batch (`BATCH_WORK_AT_MOST`): by measure, on 20,000 shapes that are each of a sort of their own, 0.6 microseconds at most, which is two units. */
const BRAND_THING_WORK = 2

/** Lays a brand on every diagram of the drawing, or takes the one that is on it off, and says what took it and what kept its own look. */
function layBrand(c: Context, f: Fields, scope: Scope, asked: BrandAsked): string | undefined {
  c.walking.work += BRAND_THING_WORK * brandWork(c.doc, asked.brand, c.doc.settings.brand)
  c.askTheCount()
  // As a look is laid: what the batch wrote up to here is a hand's, and the hand begins again on what the brand leaves.
  const { doc, say, start } = brandLaid(handWins(began(c.hand, c.doc), c.doc), asked, Object.keys(f.source()))
  c.brandHere.laid = asked.brand === 'none' ? undefined : { brand: asked.brand, picturesLeft: asked.picturesLeft }
  c.doc.settings = doc.settings
  c.doc.nodes = doc.nodes
  c.doc.edges = doc.edges
  layLayers(c.doc, doc.layers)
  if (doc.diagrams) c.doc.diagrams = doc.diagrams
  beginsAgain(c.hand, c.doc)
  return sentences(say, start && startViewOfBrand(c, scope, start))
}

/** Makes the start view that a brand asks for: a drawing without a shape has nothing to look at, and gets none. */
function startViewOfBrand(c: Context, scope: Scope, look: ViewLook): string | undefined {
  const { views, nodes } = scope.content
  if (Object.keys(nodes).length === 0) return `The brand's start view, "${look}", waits for shapes: send the brand again when they stand.`
  // A view of that name without the mark is somebody's: its camera stays, as every look that was chosen does.
  const own = views.find((one) => one.name === START_VIEW_NAME)
  if (own) return `The brand's start view, "${look}", was not made: the saved view ${show(own.name)} (${own.id}) stands and keeps its camera. saveView with "start": true opens the diagram with it; with "look": "${look}" too, it looks from there.`
  if (views.length >= LIMITS.views) return `The brand's start view was not made: a diagram keeps ${LIMITS.views} saved views at most.`
  const view = { id: c.ids.make('v'), name: START_VIEW_NAME, pose: lookAt(c, scope, look) }
  views.push(view)
  return markAsAsked(scope, view, true).say
}

/** The settings that a thing of this diagram comes into: those of the drawing, on the canvas that the diagram is drawn on. */
const drawnWith = (c: Context, scope: Scope): DocSettings => settingsInside(c.doc.settings, scope.diagramId === null ? undefined : c.doc.diagrams?.[scope.diagramId])

/** What an operation says beside a setting of one sub-diagram. */
const OF_ONE_DIAGRAM: readonly string[] = ['op', 'diagram', 'background']

function simRead(f: Fields): Partial<ArchDocument['settings']['sim']> {
  const sim = {
    speed: f.number('speed', 0.01, 100),
    maxPackets: f.integer('maxPackets', 0, 100_000),
    seed: f.integer('seed', -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    showCounters: f.boolean('showCounters'),
  }
  f.finish()
  return sim
}

const setSettings: Handler = (c, f, scope) => {
  if (scope.diagramId !== null) return setOwnBackground(c, f, scope.diagramId, scope.where)
  const drawnIn = { shapeTheme: c.doc.settings.shapeTheme }
  const background = f.color('background', { names: BACKGROUNDS, gradient: canvasGradientSays.form })
  const layerSpacing = f.number('layerSpacing', 0, 2000)
  const showLayerPlanes = f.boolean('showLayerPlanes')
  const showGrid = f.boolean('showGrid')
  const showShadows = f.boolean('showShadows')
  const gridSize = f.number('gridSize', 1, 200)
  const snapToGrid = f.boolean('snapToGrid')
  const gridColor = f.isNull('gridColor') ? null : f.hexColor('gridColor')
  const gridStyle = f.isNull('gridStyle') ? null : f.oneOf('gridStyle', GRID_STYLES)
  const bundles = f.boolean('bundles')
  const layersApart = f.boolean('layersApart')
  const explains = f.boolean('explains')
  const labelMode = f.oneOf('labelMode', LABEL_MODES)
  const shapeTheme = f.text('shapeTheme')
  if (shapeTheme !== undefined && !isShapeTheme(shapeTheme)) {
    // A set the shelf keeps as offered, or switched off, is no shape theme yet: it is told which, and the way to it.
    const waits = keptExtensionRefused(shapeTheme, 'icons', 'shape theme')
    if (waits !== null) c.fail(waits)
    const notation = NOTATIONS.find((one) => one === shapeTheme)
    if (notation) c.fail(`"shapeTheme" "${notation}" is a notation, not an icon set: { "op": "setNotation", "to": "${notation}" }.`)
    const themes = shapeThemes()
    const ofAPack = packSetNotHere(shapeTheme)
    // The name of a set from outside is a stranger's text: it stands in marks that it cannot close.
    c.fail(`"shapeTheme" ${show(shapeTheme)} is not a shape theme.${ofAPack === null ? didYouMean(shapeTheme, themes.map((t) => t.id)) : ` ${ofAPack}`} Themes: ${themes.map((t) => `"${t.id}" (${isOutsideSet(t.id) ? show(t.name) : t.name})`).join(', ')}.`)
  }
  const brand = brandAsked(f, c.brands, c.brandHere.read, c.fail)
  const palette = (brand === undefined ? withRoad(f, 'palette', LOOKS_ASKED, COLOURS_ARE_A_BRAND, c.fail) : f).oneOf('palette', LOOKS_ASKED)
  const dimLevel = dimLevelAsked(c, f)
  const connectorFontSize = f.isNull('connectorFontSize') ? null : f.number('connectorFontSize', TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)
  const shapeFontSize = shapeFontSizeAsked(f)
  const layerFontSize = f.isNull('layerFontSize') ? null : f.number('layerFontSize', TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)
  const layCanvasPicture = canvasPictureAsked(c, f)
  const canvasGradient = canvasGradientAsked(c, f, background)
  const { speed, maxPackets, seed, showCounters } = f.inside('sim', simRead) ?? {}
  f.finish()

  // Laid first: the writers of the canvas picture and of the canvas gradient answer the settings anew, and every line below writes the ones that then stand.
  const pictureSaid = layCanvasPicture?.()
  const gradientSaid = canvasGradient?.write()
  let settings = c.doc.settings
  if (background !== undefined) settings.background = background
  if (layerSpacing !== undefined) settings.layerSpacing = layerSpacing
  if (showLayerPlanes !== undefined) settings.showLayerPlanes = showLayerPlanes
  if (showGrid !== undefined) settings.showGrid = showGrid
  if (showShadows !== undefined) settings.showShadows = showShadows
  if (gridSize !== undefined) settings.gridSize = gridSize
  if (snapToGrid !== undefined) settings.snapToGrid = snapToGrid
  if (gridColor === null) delete settings.gridColor
  else if (gridColor !== undefined) settings.gridColor = gridColor
  // Lines is the usual grid: the drawing says it by no key, as the row of the Design tab leaves it.
  if (gridStyle === null || gridStyle === 'lines') delete settings.gridStyle
  else if (gridStyle !== undefined) settings.gridStyle = gridStyle
  // The drawing says it or does not: false is never written.
  const wasBundled = settings.bundles === true
  if (bundles) settings.bundles = true
  else if (bundles === false) delete settings.bundles
  const wasApart = settings.layersApart === true
  if (layersApart) settings.layersApart = true
  else if (layersApart === false) delete settings.layersApart
  if (explains) settings.explains = true
  else if (explains === false) delete settings.explains
  if (labelMode !== undefined) settings.labelMode = labelMode
  if (shapeTheme !== undefined) {
    // The app's own theme switch: every concept shape of the document, in every diagram, is restyled.
    const themed = applyShapeTheme(c.doc, shapeTheme)
    // A turned shape that the theme makes one of AWS's icons stands upright afterwards (`restyleNode`), and the
    // answer says so as a change of concept does: a sentence a shape for the first three of the batch, then one
    // line that counts the rest (`standsUpright`), so that a theme set on a large drawing stays a short answer.
    const upright: Array<{ node: NodeItem; turned: number }> = []
    const straightened = (before: Record<ID, NodeItem>, after: Record<ID, NodeItem>): void => {
      for (const node of Object.values(after)) {
        const was = before[node.id]
        if (was && was.rotation !== 0 && node.rotation === 0 && !hasOfficialArt(was) && hasOfficialArt(node)) upright.push({ node, turned: was.rotation })
      }
    }
    straightened(c.doc.nodes, themed.nodes)
    for (const [id, inner] of Object.entries(themed.diagrams ?? {})) straightened(c.doc.diagrams?.[id]?.nodes ?? {}, inner.nodes)
    for (const { node, turned } of upright) standsUpright(c, node, turned)
    settings.shapeTheme = themed.settings.shapeTheme
    c.doc.nodes = themed.nodes
    if (themed.diagrams) c.doc.diagrams = themed.diagrams
  }
  if (shapeFontSize !== undefined) {
    // As the field in Settings: nothing is written where a text would come to the least or the most a size may be.
    const size = shapeFontSize ?? SHAPE_TEXT_SIZE
    const met = boundMetBy(c.doc, size)
    if (met) c.fail(shapeTextStays(shapeFontSize, size, met))
    const sized = withShapeTextSize(c.doc, size)
    if (sized.settings.shapeFontSize === undefined) delete settings.shapeFontSize
    else settings.shapeFontSize = sized.settings.shapeFontSize
    c.doc.nodes = sized.nodes
    if (sized.diagrams) c.doc.diagrams = sized.diagrams
  }
  if (speed !== undefined) settings.sim.speed = speed
  if (maxPackets !== undefined) settings.sim.maxPackets = maxPackets
  if (seed !== undefined) settings.sim.seed = seed
  if (showCounters !== undefined) settings.sim.showCounters = showCounters
  noteDataFlow(c.warnings, { speed, maxPackets, seed, showCounters })
  if (dimLevel === DIM_AUTO) delete settings.dimLevel
  else if (dimLevel !== undefined) settings.dimLevel = dimLevel
  if (connectorFontSize === null) delete settings.connectorFontSize
  else if (connectorFontSize !== undefined) settings.connectorFontSize = connectorFontSize
  if (layerFontSize === null) delete settings.layerFontSize
  else if (layerFontSize !== undefined) settings.layerFontSize = layerFontSize
  // After every other field, so that the brand is read on the canvas that this operation leaves; a look is laid over it.
  const brandSaid = brand && layBrand(c, f, scope, brand)
  settings = c.doc.settings
  // A set that draws lines by hand, or the way back from one: painting writes nothing, so the answer says what the file cannot.
  const lines = linesTurned(drawnIn, settings)
  // Asked last, of the drawing as the operation leaves it. Where the operation turns bundling on, this is the one
  // time it routes the drawing, as a turn of a connector does: to say why no bundle is drawn where none is.
  const drawn = (): string | undefined =>
    sentences(lines ? LINES_ANSWERED[lines] : undefined, bundlesSaid(f, bundles, wasBundled, () => whyNoCable(drawnAsItStands(c, scope))), layersApartSaid(c, layersApart, wasApart), explains === undefined ? undefined : explainsSaid(explains))
  if (palette === undefined) {
    const say = sentences(brandSaid, drawn(), gradientSaid, pictureSaid, gridColourSaid(settings, gridColor))
    return { op: 'setSettings', ...(say && { say }) }
  }
  // Last, on the drawing as the fields above left it: a background of this operation stands in place of the ground of the look.
  // What the batch wrote up to here is a hand's, settled before the look is laid; the hand begins again on what the look leaves.
  const turn = applyLook(handWins(began(c.hand, c.doc), c.doc), palette, keptOf(settings), background)
  const canvas = documentBackground(turn.doc) !== documentBackground({ settings })
  c.doc.settings = withKept(turn.doc.settings, turn.kept)
  c.doc.nodes = turn.doc.nodes
  c.doc.edges = turn.doc.edges
  if (turn.doc.diagrams) c.doc.diagrams = turn.doc.diagrams
  beginsAgain(c.hand, c.doc)
  const look = lookLaidSays(palette, turn.count, canvas, leftToTheme(turn.count, shapeThemeOf(c.doc)))
  // A look that colours the canvas which this operation gave a gradient: the words stay, the canvas is one colour, and the answer says so in the words of the command of a person.
  const ofTheLook = canvasGradient?.lays ? lookOfTheCanvas(c.doc.settings) : undefined
  const gradient = ofTheLook ? canvasGradientSays.underLook(ofTheLook) : gradientSaid
  return { op: 'setSettings', say: sentences(brandSaid, drawn(), look, gradient, pictureSaid, gridColourSaid(c.doc.settings, gridColor)) }
}

const rename: Handler = (c, f, scope) => {
  const name = f.requiredText('name', 'the new name', { max: NAME_MAX, kept: 'name' }).replace(/\s+/g, ' ').trim()
  f.finish()
  if (scope.diagramId === null) c.doc.name = name
  else (scope.content as SubDiagram).name = name
  return scope.diagramId === null ? { op: 'rename' } : { op: 'rename', id: scope.diagramId }
}

/** Refuses the operation that would make one more diagram inside a shape than the file of a drawing may hold; `maker` is what makes it. */
function roomForADiagram(c: Context, maker: string): void {
  const held = Object.keys(c.doc.diagrams ?? {}).length
  if (held >= LIMITS.diagrams) c.fail(`the document holds ${held} diagrams inside shapes, as many as a file may (${LIMITS.diagrams}): ${maker} makes one more.`)
}

const createSubDiagram: Handler = (c, f, scope) => {
  const node = resolveShape(c, scope, f.peek('shape'), 'shape')
  const name = f.text('name', { max: NAME_MAX, empty: false, kept: 'name' })
  f.peek('id')
  f.finish()
  const existing = node.explodesTo ? c.doc.diagrams?.[node.explodesTo] : undefined
  if (existing) {
    if (f.wrote('id') && f.peek('id') !== existing.id) c.warn(`${nameShape(node)} already explodes into ${show(existing.name)} (${existing.id}); the id was left as it is. Name that diagram by ${existing.id}.`)
    if (name !== undefined) c.warn(`${nameShape(node)} already explodes into ${show(existing.name)} (${existing.id}); the name was left as it is. Use { "op": "rename", "diagram": "${existing.id}", … } to change it.`)
    return { op: 'createSubDiagram', id: existing.id, created: false }
  }
  roomForADiagram(c, 'createSubDiagram')
  const sub = newSubDiagram(name ?? subDiagramNameFor(node), idFor(c, f, scope, 'g', (id) => id !== ROOT_DIAGRAM))
  // The factory gives the first layer a random id; ops promise predictable ones.
  const layerId = c.ids.make('l')
  layLayers(sub, [layerIntoBrand({ ...sub.layers[0], id: layerId }, c.doc.settings)])
  sub.groundLayerId = layerId
  c.doc.diagrams = { ...c.doc.diagrams, [sub.id]: sub }
  node.explodesTo = sub.id
  c.diagramsMade.set(sub.id, { index: c.index, first: layerId })
  const there = name === undefined ? undefined : c.diagramCalled?.(name)
  if (there !== undefined) c.madeEmpty.add(there)
  return { op: 'createSubDiagram', id: sub.id, created: true, say: startsWithOneLayer(sub.id, sub.layers[0]) }
}

const insertDiagram: Handler = (c, f, scope) => {
  const door: InsertDoor = {
    doc: c.doc,
    fail: c.fail,
    warn: c.warn,
    originals: c.originals,
    shape: (reference, field) => ({ node: resolveShape(c, scope, reference, field), diagram: scope.diagramId }),
    named: nameShape,
    ownId: () => (f.peek('id') === undefined ? undefined : idFor(c, f, scope, 'g', (id) => id !== ROOT_DIAGRAM)),
    newId: (prefix) => c.ids.make(prefix),
    firstToSayWith: () => {
      const first = !c.copyWithSaid.done
      c.copyWithSaid.done = true
      return first
    },
    told: (original, stories) => {
      for (const { id, from } of stories) c.storiesCopied.set(id, { original, id: from })
    },
    tell: (units) => {
      c.walking.work += units
      c.askTheCount()
    },
    laid: (diagrams) => {
      for (const diagram of diagrams) {
        c.ids.meet(diagram, diagram.id)
        for (const node of Object.values(diagram.nodes)) laidIntoLook(c.hand, diagram, node, c.doc.settings)
      }
      for (const id of Object.keys(c.doc.explanations ?? {})) c.ids.claim(id)
    },
    letGo: () => letGoOfWays(c.doc),
  }
  const done = insertDiagramBy(f, door)
  // Made empty before in this batch, and filled now.
  const from = f.text('from')
  if (from !== undefined) c.madeEmpty.delete(originalId(from) ?? from)
  return { op: 'insertDiagram', ...done }
}

const updateFromOriginal: Handler = (c, f, scope) => {
  const done = updateFromOriginalBy(f, {
    doc: c.doc,
    fail: c.fail,
    warn: c.warn,
    originals: c.originals,
    shapes: () => (f.peek('shape') === undefined && f.peek('shapes') === undefined ? undefined : shapesOf(c, f, scope)),
    diagram: scope.diagramId,
    named: nameShape,
    newId: (prefix) => c.ids.make(prefix),
    tell: (units) => {
      c.walking.work += units
      c.askTheCount()
    },
    laid: (id, diagram, shapes) => {
      c.ids.meet(diagram, id)
      for (const shape of shapes) laidIntoLook(c.hand, diagram, shape, c.doc.settings)
      for (const one of Object.keys(c.doc.explanations ?? {})) c.ids.claim(one)
    },
    letGo: () => letGoOfWays(c.doc),
  })
  return { op: 'updateFromOriginal', ...done }
}

/** What is said where shapes of a diagram open that same diagram. */
const pointAtTheirOwn = (sub: SubDiagram): string => `shapes inside ${show(sub.name)} (${sub.id}) now point at that same diagram; a diagram cannot be opened inside itself, so the link does nothing there.`

/** Refuses a `to` that names no diagram inside this document and one of the workspace: a copy of that one can be put inside. */
function notInTheWorkspace(c: Context, to: string): void {
  if (Object.values(c.doc.diagrams ?? {}).some((sub) => sub.id === to || normal(sub.name) === normal(to))) return
  const there = c.diagramCalled?.(to)
  if (there !== undefined) c.fail(`"to" ${show(to)}: ${show(there)} is a diagram of the workspace, not one inside this document. ${INSERT_DOES_THAT}`)
}

const linkSubDiagram: Handler = (c, f, scope) => {
  const nodes = shapesOf(c, f, scope)
  if (!f.wrote('to')) c.fail('"to" is required: the id or name of a sub-diagram, or null to unlink.')
  const to = f.isNull('to') ? null : f.requiredText('to', 'the id or name of a sub-diagram, or null to unlink')
  if (to !== null) notInTheWorkspace(c, to)
  const target = to === null ? null : findSubDiagram(c, to, 'to')
  f.finish()
  if (target && target.id === scope.diagramId) c.warn(pointAtTheirOwn(target))
  for (const node of nodes) {
    if (target) node.explodesTo = target.id
    else delete node.explodesTo
  }
  return { op: 'linkSubDiagram', ids: nodes.map((n) => n.id), ...(target ? { id: target.id } : {}), ...letGoOfWays(c.doc) }
}

const WRAP_EXAMPLE = '{ "op": "wrapShapes", "shapes": ["Lint", "Unit tests"], "concept": "ci-pipeline", "label": "CI pipeline" }'

/**
 * Wraps shapes as the app's dialog does: `planWrap` and `applyWrap` of the model are the one implementation,
 * the store's `wrapNodes` and this operation its two callers. Which shapes and which layer are meant is
 * settled here, so that a refusal says what is there. `id` is the new shape, `ids` the shapes inside it.
 */
const wrapShapes: Handler = (c, f, scope) => {
  const written = f.peek('shapes')
  if (!Array.isArray(written)) return c.fail(`"shapes" is required: the shapes to wrap, two or more of them by id or label, like ${WRAP_EXAMPLE}.`)
  const picked = [...shapesListed(c, scope, written)]
  const kind = f.oneOf('kind', SHAPE_KINDS)
  const conceptName = f.text('concept')
  const concept = conceptName === undefined ? undefined : findConcept(c.fail, conceptName)
  const label = f.text('label', { max: LABEL_MAX, kept: 'label' })
  const layerReference = f.peek('layer')
  const layer = layerReference === undefined ? undefined : resolveLayer(c, scope, layerReference, 'layer')
  const id = idFor(c, f, scope, 'n')
  f.finish()
  if (picked.length < 2) {
    return c.fail(`"shapes" names ${picked.length === 1 ? `one shape, ${nameShape(picked[0])}` : 'no shape'}: wrapping takes two or more different shapes of ${scope.where}, like ${WRAP_EXAMPLE}.`)
  }
  if (concept && kind) c.fail('"concept" and "kind" both say what the new shape is: give one of them.')
  if (kind === 'art') c.fail('a new shape becomes artwork through its concept (the shape theme draws it), not through "kind": give "concept" instead.')
  const theirs = scope.content.layers.filter((one) => picked.some((node) => node.layerId === one.id))
  if (layer && !theirs.includes(layer)) {
    c.fail(`"layer" ${show(layerReference)} is ${nameLayer(layer)}, which none of these shapes stands on: the new shape stands on one of their layers (${listed(theirs.map(nameLayer))}). Name one of those, or leave "layer" out and it stands on the one that holds most of them.`)
  }
  roomForADiagram(c, 'a wrap')
  const shape = joinsLook(wrapShape(c.doc, { concept: concept?.id, kind, label: label ?? '' }, id), drawnWith(c, scope))
  const plan = planWrap(scope.content, picked.map((node) => node.id), shape, { layerId: layer?.id, grid: c.doc.settings.snapToGrid ? c.doc.settings.gridSize : undefined })
  if (!plan) return c.fail(`these shapes cannot be wrapped: fewer than two of them are shapes of ${scope.where}.`)
  const made = { diagram: c.ids.make('g'), layers: plan.layers.map(() => c.ids.make('l')) }
  tellSankeysMoved(c, scope.content)
  let sankeys = ''
  applyWrap(c.doc, scope.content, scope.diagramId, plan, made, (left) => {
    sankeys = sankeysLeftSentence(left, true)
  })
  laidIntoLook(c.hand, scope.content, scope.content.nodes[plan.shape.id], c.doc.settings)
  sayCameInLook(c, plan.shape, c.doc.settings.palette)
  const inner = c.doc.diagrams?.[made.diagram]
  const ends = plan.crossing.length
  const besides = [homeLoopsLetGoSentence(plan.homeLoops), sankeys].filter(Boolean).join(' ')
  return {
    op: 'wrapShapes',
    id,
    ids: plan.inside,
    say:
      `Wrapped ${plan.inside.length} shapes in ${nameShape(scope.content.nodes[id])}: they are its diagram inside, ${show(inner?.name ?? '')} (${made.diagram}).${ends === 0 ? '' : ends === 1 ? ' 1 connector now ends at it, and still leads to the shape it led to.' : ` ${ends} connectors now end at it, and each still leads to the shape it led to.`}${besides ? ` ${besides}` : ''}`,
  }
}

const UNWRAP_EXAMPLE = '{ "op": "unwrapShape", "shape": "CI pipeline" }'

/**
 * Where a connector of the shape that says no shape inside ends and starts after an Unwrap, as the app's command
 * finds them: the shape the engine lets work in at, and the last shape inside, as a drawing is read (the top
 * layer first, row by row), that takes part in a run and that no hand-off leaves. Either is left out where there
 * is none: the plan then takes the first and the last shape of the diagram inside.
 *
 * `exitFor` is the way out of one connector: a hand-off of the shape that says no shape inside and waits for an
 * outcome (the way back for failed work) left the shape for that outcome, so it starts where work ends that way
 * inside, and a run goes on as it went. The rule is the model's, once: `wayOutFor`
 * of src/model/unwrap.ts, which the app's command calls too. It is handed the two diagrams as they stand and the
 * shapes inside in the order they are read here (the model does not read that order itself);
 * src/api/insideEnds.test.ts holds the operation to the command itself.
 */
function unwrapWays(c: Context, scope: Scope, shape: NodeItem, inner: SubDiagram): { entry?: ID; exit?: ID; exitFor: (edge: EdgeItem) => ID | undefined } {
  const ways: { entry?: ID; exit?: ID } = {}
  try {
    const graph = factoryAsItStands(c.doc)
    const station = [...graph.stations.values()].find((one) => one.nodeId === shape.id && one.diagram === scope.diagramId)
    const entry = station?.inner ? graph.stations.get(station.inner.entries[0])?.nodeId : undefined
    if (entry !== undefined && Object.hasOwn(inner.nodes, entry)) ways.entry = entry
  } catch {
    // A drawing the engine cannot read: the first shape of the diagram inside.
  }
  const read = asItStands(inner)
  const handOffs = Object.values(inner.edges)
    .map((edge) => ({ from: edge.source.nodeId, link: resolveEdgeFactory(read, edge) }))
    .filter((one) => one.link.role === 'flow')
  const nodes = Object.values(inner.nodes)
  const asRead: NodeItem[] = []
  for (const layer of [...inner.layers].reverse()) asRead.push(...readingOrder(nodes.filter((node) => node.layerId === layer.id)))
  for (const node of nodes) if (!asRead.includes(node)) asRead.push(node)
  const taking = asRead.filter((node) => resolveNodeFactory(read, node).role !== 'none')
  const ends = taking.filter((node) => !handOffs.some((one) => one.from === node.id))
  if (ends.length > 0) ways.exit = ends[ends.length - 1].id
  const exitFor = wayOutFor(asItStands(scope.content), read, asRead)
  return { ...ways, exitFor }
}

/**
 * How many steps of each scenario's story cannot happen on the drawing as it stands in the middle of a batch, by
 * the scenario's id (the engine's `stepCannotHappen`, as the toast of the app's Unwrap counts them).
 */
function stepsThatCannot(doc: ArchDocument): Map<ID, number> {
  return stepsThatCannotAsRead(doc, factoryAsItStands)
}

/** What an Unwrap says of the saved views of the diagram inside, which go with it: the start view is named where one was marked. */
function viewsWentWith(views: readonly SavedView[]): string {
  const start = startViewOf(views) !== undefined
  if (views.length === 1) return `The saved view of the diagram inside${start ? ', its start view,' : ''} went with it.`
  return `The ${views.length} saved views of the diagram inside went with it${start ? ', its start view among them' : ''}.`
}

/**
 * Unwraps a shape as the app's command does: `planUnwrap` and `applyUnwrap` of the model are the one
 * implementation, the command and this operation its two callers, and the way in and the way out for a
 * connector that says no shape inside are handed in from the engine's reading as the command hands them, with
 * the way out of its own for one that waits for an outcome (`unwrapWays`).
 * `ids` are the shapes that came out; the sentence is the toast's, with the diagram by its name: an agent is
 * told what a person is told, also that a story has steps that cannot happen since the Unwrap.
 */
const unwrapShape: Handler = (c, f, scope) => {
  const shape = resolveShape(c, scope, f.peek('shape'), 'shape')
  f.finish()
  const inner = shape.explodesTo ? innerDiagram(c.doc, shape.explodesTo) : undefined
  if (!inner) return c.fail(`${nameShape(shape)} has no diagram inside, so there is nothing to unwrap. An unwrap takes a shape that has one, like ${UNWRAP_EXAMPLE}.`)
  const held = Object.keys(inner.nodes).length
  if (held === 0) {
    return c.fail(`the diagram inside ${nameShape(shape)}, ${show(inner.name)} (${inner.id}), is empty, so there is nothing to unwrap. { "op": "linkSubDiagram", "shape": "${shape.id}", "to": null } takes it off the shape.`)
  }
  // Several shapes open the diagram; the shape, or a layer that would take shapes, is locked; it opens the diagram it stands in.
  const refusal = unwrapRefusal(c.doc, scope.content, shape.id)
  if (refusal) return c.fail(refusal)
  if (Object.keys(scope.content.nodes).length - 1 + held > LIMITS.nodes || Object.keys(scope.content.edges).length + Object.keys(inner.edges).length > LIMITS.edges) {
    return c.fail('That would make more shapes than a diagram holds.')
  }
  const plan = planUnwrap(c.doc, scope.content, shape.id, {
    ...unwrapWays(c, scope, shape, inner),
    grid: c.doc.settings.snapToGrid ? c.doc.settings.gridSize : undefined,
    id: (prefix) => c.ids.make(prefix),
  })
  if (!plan) return c.fail(`${nameShape(shape)} cannot be unwrapped as things are.`)
  const name = shape.label.trim() ? `${curly(shape.label)} (${shape.id})` : shape.id
  const on = scope.diagramId === null ? c.doc.name : (scope.content as SubDiagram).name
  const stood = scope.content.layers.find((one) => one.id === shape.layerId)
  const layer = stood ? nameLayer(stood) : shape.layerId
  // The stories as they play before the Unwrap. Nothing is said of a story for a person who works in Basic (the
  // app's toast says none there), nor of a document with no AI factory part.
  const cannot = c.interface === 'factory' && c.doc.factory !== undefined ? stepsThatCannot(c.doc) : null
  const views = inner.views
  tellSankeysMoved(c, scope.content, inner)
  // What a connector of the shape to itself says of its logic, which it may say no more when it joins two shapes.
  const saidLogic = new Map(plan.ends.map(({ edge }) => [edge, scope.content.edges[edge]?.logic]))
  let sankeys = ''
  // What comes out of a shape of a later phase comes in with that phase, and may be of another kind from its start by it.
  layAndSay(
    phaseDoor(c),
    () =>
      applyUnwrap(c.doc, scope.content, scope.diagramId, plan, (left) => {
        sankeys = sankeysLeftSentence(left, true)
      }),
    plan.shapes.map(({ from, id }) => ({ before: inner.nodes[from], id, diagram: scope.diagramId, nodes: scope.content.nodes })),
  )
  const stories = cannot ? storiesWorse(cannot, stepsThatCannot(c.doc)) : 0
  return { op: 'unwrapShape', ids: plan.shapes.map((one) => one.id), say: unwrappedSays(scope, plan, { name, on, layer, views, sankeys, saidLogic, stories }) }
}

/** What the answer of an unwrapShape tells and the plan does not hold: the names as it writes them, what was read before the Unwrap, and what laying it did. */
interface UnwrapTold {
  /** The shape that was unwrapped. */
  name: string
  /** The diagram that it stood on. */
  on: string
  /** Its layer. */
  layer: string
  /** The saved views of the diagram inside. */
  views: readonly SavedView[]
  /** What is said of the Sankeys (`sankeysLeftSentence`): empty when there is nothing. */
  sankeys: string
  /** What each connector of the shape to itself said of its logic. */
  saidLogic: ReadonlyMap<ID, EdgeItem['logic']>
  /** How many stories have more steps that cannot happen now than they had: one that went through the shape in one step has none for what came out. */
  stories: number
}

/** The answer of an unwrapShape, once it is laid: the sentences of the toast in the order of the toast, with what an agent alone is told of the saved views and the logic. */
function unwrappedSays(scope: Scope, plan: UnwrapPlan, { name, on, layer, views, sankeys, saidLogic, stories }: UnwrapTold): string {
  const { nodes, edges } = scope.content
  const said = (id: ID): string => (nodes[id] ? sayShape(nodes[id]) : id)
  const came = plan.shapes.length
  const are = came === 1 ? 'is' : 'are'
  // Each shape at which those that left start now, as the toast lists them: the way out and, for a connector
  // that waited for an outcome, the shape that ends that way.
  const starts = [...new Set(plan.ends.filter((end) => !end.said && end.end === 'source').map((end) => end.to))].map(said)
  return [
    `Unwrapped ${name}: ${came} ${came === 1 ? 'shape' : 'shapes'} ${plan.moved ? `${are} on ${curly(on)}, beside where it stood` : `${are} back on ${curly(on)}`}.`,
    unsaidEndsSentence(plan.unsaid, said(plan.entry), starts.length > 0 ? listWords(starts) : said(plan.exit)),
    crowdedSentence(plan.crowded, layer),
    views.length > 0 ? viewsWentWith(views) : '',
    homeLoopsUnwrappedSentence(plan),
    sankeys,
    ...[...saidLogic].flatMap(([edge, logic]) => (logic !== undefined && edges[edge]?.logic === undefined ? [saysItsLogicNoMore(scope, edges[edge], logic)] : [])),
    storiesCannotSentence(stories),
  ]
    .filter(Boolean)
    .join(' ')
}

const MOVE_INTO_EXAMPLE = '{ "op": "moveInto", "shapes": ["Lint", "Unit tests"], "into": "CI pipeline" }'

/**
 * Moves shapes into the diagram inside a shape as the app's command and its drag do: `readyMoveInto` and
 * `applyMoveInto` of the model are the one implementation, and what refuses is `moveIntoRefusal`'s sentence. A
 * connector between a shape that goes and the shape that takes it joins the shape inside that an Unwrap would have
 * led it to (`unwrapWays`). `id` is the shape that took them, `ids` the shapes as they are called inside; the
 * sentences are the message's, with the ids of the connectors.
 */
const moveInto: Handler = (c, f, scope) => {
  const written = f.peek('shapes')
  if (!Array.isArray(written) || written.length === 0) return c.fail(`"shapes" is required: the shapes to move, one or more of them by id or label, like ${MOVE_INTO_EXAMPLE}.`)
  const going = [...shapesListed(c, scope, written)]
  if (!f.wrote('into')) return c.fail(`"into" is required: the shape that they go into, by id or label, like ${MOVE_INTO_EXAMPLE}.`)
  const target = resolveShape(c, scope, f.peek('into'), 'into')
  f.finish()
  const name = nameShape(target)
  if (target.kind === 'zone') return c.fail(`"into" is ${name}, a zone, which opens no diagram. To put a shape in a zone use updateShape with "in".`)
  if (going.includes(target)) return c.fail(`"into" is ${name}, which is among "shapes" too: a shape does not go inside itself.`)
  // The model remembers what it read of a diagram by its lists: the plan is made on a copy of them, and carried out in place.
  const doc = documentAsItStands(c.doc)
  const content = scope.diagramId === null ? doc : (doc.diagrams?.[scope.diagramId] ?? doc)
  const ids = going.map((shape) => shape.id)
  const refusal = moveIntoRefusal(doc, content, ids, target.id)
  if (refusal) return c.fail(textSaid(refusal))
  const inner = target.explodesTo ? doc.diagrams?.[target.explodesTo] : undefined
  if (!inner && NO_WAY[target.kind]) return c.fail(makesNoneIn(target.kind, `{ "op": "createSubDiagram", "shape": ${JSON.stringify(target.id)} }`, 'A move'))
  const among = new Set(ids)
  const joins = inner && Object.values(content.edges).some(({ source, target: end }) => (source.nodeId === target.id && among.has(end.nodeId)) || (end.nodeId === target.id && among.has(source.nodeId)))
  const ready = readyMoveInto(
    doc,
    ids,
    target.id,
    { ...(joins && unwrapWays(c, scope, target, inner)), grid: c.doc.settings.snapToGrid ? c.doc.settings.gridSize : undefined },
    { content, id: (prefix) => c.ids.make(prefix) },
  )
  if (!ready) return c.fail(`these shapes cannot go into ${name} as things are.`)
  const { plan } = ready
  const goesInside = (): boolean => {
    try {
      return worksInside(factoryAsItStands(c.doc), scope.diagramId, target.id)
    } catch {
      return false
    }
  }
  const wentInside = c.interface === 'factory' && !plan.makes && goesInside()
  tellSankeysMoved(c, scope.content, inner)
  let sankeys = ''
  applyMoveInto(c.doc, scope.content, scope.diagramId, plan, ready.ids, (left) => {
    sankeys = sankeysLeftSentence(left, true)
  })
  const run = c.interface === 'factory' && !wentInside && goesInside()
  return {
    op: 'moveInto',
    id: target.id,
    ids: plan.going.map((id) => idInside(ready.ids.shapes, id)),
    say: [movedIntoSays(ready, name, going, run, c.doc.diagrams?.[scope.content.nodes[target.id].explodesTo as ID] as SubDiagram), sankeys].filter(Boolean).join(' '),
  }
}

/** The answer of a moveInto: the sentences of the app's message with every connector by its id, the diagram inside by its name, and what a person does not read there: the loops that were let go, and the ids that are others inside. */
function movedIntoSays({ plan, ids }: NonNullable<ReturnType<typeof readyMoveInto>>, target: string, going: readonly NodeItem[], run: boolean, inner: SubDiagram): string {
  const which = (these: readonly ID[]): string => ` (${listed(these)})`
  const [moved, ...became] = movedWords(plan, target, going.map(nameShape), run, { which, joins: ({ at }) => nameShape(inner.nodes[at]), whole: true })
  const says = [moved, `The diagram is ${show(inner.name)} (${inner.id}).`, ...became]
  const loops = homeLoopsLetGoSentence(ids.homeLoops, which)
  if (loops) says.push(loops)
  const loopsRenamed = ids.homeLoops.go.flatMap(({ from, id }): Array<[ID, ID]> => (from === id ? [] : [[from, id]]))
  const others = [...Object.entries(ids.shapes), ...Object.entries(ids.edges), ...loopsRenamed].map(([was, is]) => `${was} is ${is} there`)
  if (others.length > 0) says.push(`That diagram had some of these ids already: ${listed(others)}.`)
  return says.join(' ')
}

const COPY_EXAMPLE = '{ "op": "copyShapes", "shapes": ["Lint", "Unit tests"] }'

/**
 * Refuses where a layer that would take copies is hidden or locked, as a person's Paste is refused on such a
 * layer: the sentence names the layer and the operation that shows or unlocks it.
 */
function takesCopies(c: Context, layer: Layer): void {
  const stand = `the copies would stand on layer ${nameLayer(layer)}`
  const way = (field: string, to: boolean): string => `{ "op": "updateLayer", "layer": ${JSON.stringify(layer.id)}, "${field}": ${to} }, or name another layer with "layer"`
  if (!layer.visible) c.fail(`${stand}, which is hidden: nobody would see them there. Show it first with ${way('visible', true)}.`)
  if (layer.locked) c.fail(`${stand}, which is locked: nobody could move them there. Unlock it first with ${way('locked', false)}.`)
}

const groundOf = (content: DiagramContent): Layer => content.layers.find((layer) => layer.id === content.groundLayerId) ?? content.layers[0]

/**
 * The layers of another diagram that copies stand on where none is named, as a person's Paste keeps the storeys
 * of what was copied (`storeysLacking` of the model has the rule for both): the lowest layer the originals
 * stand on lands on the ground layer of that diagram, each other one as many layers above it, and a layer that
 * the diagram lacks there is added on top, named and coloured as the layer of the originals.
 *
 * @param stood the layers of `from` that the originals stand on
 * @returns the layer of `to` for each of them, and the layers that were added
 */
function storeysIn(c: Context, from: Scope, to: Scope, stood: ReadonlySet<ID>): { layerOf: Map<ID, Layer>; added: Layer[] } {
  const sources = from.content.layers
  const storeyOf = new Map([...stood].map((id) => [id, Math.max(0, sources.findIndex((layer) => layer.id === id))]))
  const lowest = Math.min(...storeyOf.values())
  const highest = Math.max(...storeyOf.values()) - lowest
  const layers = to.content.layers
  const ground = layers.indexOf(groundOf(to.content))
  const lacking = storeysLacking(ground, layers.length - 1, 0, highest).above
  if (layers.length + lacking.length > MAX_LAYERS) {
    c.fail(`that would make ${layers.length + lacking.length} layers in ${to.where}, and a diagram keeps ${MAX_LAYERS} at the most: the copies keep the storeys of their originals. Name one layer for all of them with "layer".`)
  }
  const added = lacking.map((offset) => {
    // As the layer the originals came from, where one of them stood that many storeys up.
    const source = stood.has(sources[lowest + offset]?.id) ? sources[lowest + offset] : undefined
    const layer = layerIntoBrand(createLayer(source ? freeLayerName(layers, source.name) : nextLayerName(layers), layers.length, c.ids.make('l')), c.doc.settings)
    if (source) layer.color = source.color
    addLayerAt(layers, layers.length, layer)
    return layer
  })
  return { layerOf: new Map([...storeyOf].map(([id, storey]) => [id, layers[ground + storey - lowest]])), added }
}

/** A name for a new layer of a stack: the one wanted, or with the first number after it that no layer has. Layer names are unique. */
function freeLayerName(layers: readonly Layer[], wanted: string): string {
  const taken = (name: string): boolean => layers.some((layer) => normal(layer.name) === normal(name))
  if (!taken(wanted)) return wanted
  for (let n = 2; ; n++) if (!taken(`${wanted} ${n}`)) return `${wanted} ${n}`
}

/**
 * Warns where a copy stands in the diagram that it opens, or in one that this diagram holds further in: the
 * copy is made, as a person's paste makes it, and it opens nothing from there.
 */
function warnOfOwnDiagrams(c: Context, target: Scope, copies: readonly Pick<NodeItem, 'explodesTo'>[]): void {
  const opened = new Set(copies.flatMap((copy) => copy.explodesTo ?? []))
  if (opened.size === 0 || target.diagramId === null) return
  // Every diagram that holds the target, however far in: found from the target outwards.
  const holders = new Set<ID>([target.diagramId])
  for (let grew = true; grew; ) {
    grew = false
    for (const sub of Object.values(c.doc.diagrams ?? {})) {
      if (holders.has(sub.id) || !Object.values(sub.nodes).some((node) => node.explodesTo !== undefined && holders.has(node.explodesTo))) continue
      holders.add(sub.id)
      grew = true
    }
  }
  for (const id of opened) {
    const sub = c.doc.diagrams?.[id]
    if (!sub || !holders.has(id)) continue
    c.warn(id === target.diagramId ? pointAtTheirOwn(sub) : `a copy in ${target.where} points at ${show(sub.name)} (${sub.id}), a diagram that holds this one; a diagram cannot be opened inside itself, so the link does nothing there.`)
  }
}

/**
 * Copies shapes as the app's Duplicate and Paste do: `layCopies` of the model is the one rule of a copy, the
 * store's `insertFragment` and this operation its two callers, and where no place is given the copies stand
 * where Duplicate lays them (`copyOffsetAmong` of src/geometry/copyBeside.ts), seeing every shape of a shown
 * layer in their way. A loop between two copied shapes comes with them, between their copies, and the answer
 * says how many came and their new ids. `ids` are the new shapes in the order their originals were named,
 * `connectors` the new connectors. Where a "position" lays copies exactly on their originals the answer says how many lie so as the
 * batch ends (`copiesOnOriginalsSaid`).
 */
const copyShapes: Handler = (c, f, scope) => {
  if (Object.hasOwn(f.source(), 'from')) return c.fail(`unknown field "from". ${FIELD_OF_INSERT('from')} copyShapes copies shapes of this drawing alone.`)
  const written = f.peek('shapes')
  if (!Array.isArray(written) || written.length === 0) return c.fail(`"shapes" is required: the shapes to copy, one or more of them by id or label, like ${COPY_EXAMPLE}.`)
  const named = shapesListed(c, scope, written)
  const intoReference = f.text('into')
  const target = intoReference === undefined ? scope : intoReference === 'root' ? rootScope(c.doc) : subScope(findSubDiagram(c, intoReference, 'into'))
  const elsewhere = target.diagramId !== scope.diagramId
  const layerReference = f.peek('layer')
  const onto = layerReference === undefined ? undefined : resolveLayer(c, target, layerReference, 'layer')
  const placing = pointSent(f, 'position')
  const position = placing === undefined ? undefined : readPoint(c, placing, 'position')
  const contents = f.boolean('contents') === true
  f.finish()
  // A lock keeps a shape from being moved, not from being copied: all that stands in a named zone comes.
  const came = contents ? takenWithZones(c, scope.content, [...named]).came : IN_NO_ZONE
  const notTaken = contents ? IN_NO_ZONE : notTakenWithZones(c, scope.content, [...named])
  warnOfLaterRiders(c, [...named], contents ? 'taken' : 'counted')
  // In the order of the drawing, so that the copies stack as their originals do.
  const originals = Object.values(scope.content.nodes).filter((node) => named.has(node) || came.has(node))
  const among = new Set(originals.map((node) => node.id))
  const between = Object.values(scope.content.edges).filter((edge) => among.has(edge.source.nodeId) && among.has(edge.target.nodeId))
  const held = heldInAll(c.doc)
  // What a copy looks at whatever it copies: each shape and connector of its diagram and of the document.
  c.walking.work += Object.keys(scope.content.nodes).length + Object.keys(scope.content.edges).length + held.shapes + held.connectors
  const kept = (count: number, things: string, most: number): void => {
    if (count > most) c.fail(`that would make ${counted(count)} ${things} in the document, and a document keeps ${counted(most)} at the most.${came.size > 0 ? ` ${came.size} of the copies would come with ${zonesOf(came)}: leave "contents" out to copy the named shapes alone.` : ''}`)
  }
  kept(held.shapes + originals.length, 'shapes', LIMITS.nodes)
  kept(held.connectors + between.length, 'connectors', LIMITS.edges)
  const stood = new Set(originals.map((node) => node.layerId))
  // Into another diagram the copies keep their storeys, as a person's paste keeps them.
  const storeys = elsewhere && !onto ? storeysIn(c, scope, target, stood) : undefined
  const taking = onto ? [onto] : storeys ? [...new Set(storeys.layerOf.values())] : scope.content.layers.filter((one) => stood.has(one.id))
  for (const layer of taking) takesCopies(c, layer)

  // With no "position" a copy that would lie on its original stands beside it; on another layer or in another diagram it keeps the place of its original.
  const beside = !elsewhere && position === undefined && (onto === undefined || stood.has(onto.id))
  const bounds = footprintUnion(originals)
  let offset: Vec2 = { x: 0, z: 0 }
  if (position && bounds) offset = shiftOnto(bounds, position, c.doc.settings)
  else if (beside) {
    const shown = new Set(scope.content.layers.filter((layer) => layer.visible).map((layer) => layer.id))
    const inSight = Object.values(scope.content.nodes).filter((node) => !among.has(node.id) && shown.has(node.layerId))
    // Of the diagram as it stands: the model remembers the zones of a diagram by its list of shapes, which a batch changes in place.
    const roomsHeld: RoomsHeld = (rooms) => {
      c.walking.work += ROOM_HELD_WORK * rooms
    }
    offset = copyOffsetAmong(asItStands(scope.content), originals, inSight, undefined, (copied, others, zones, anywhere) => placeBeyond(copied, others, zones, anywhere, roomsHeld))
  }
  const lands = [...originals.map((node) => node.position), ...between.flatMap((edge) => edge.waypoints ?? [])].map((at) => ({ x: at.x + offset.x, z: at.z + offset.z }))
  const far = lands.findIndex((at) => Math.abs(at.x) > WORLD || Math.abs(at.z) > WORLD)
  if (far >= 0) {
    const outside = lands[far]
    const through = far < originals.length ? came.get(originals[far]) : undefined
    const whose = through ? `: it is the copy of ${nameShape(originals[far])}, which came with zone ${nameShape(through)}` : ''
    c.fail(`a copy would land at x ${outside.x}, z ${outside.z}, which is outside what a position may be (${-WORLD} to ${WORLD})${whose}. Give a "position" nearer the middle.`)
  }

  const shapes = originals.map((node) => {
    const { locked: _locked, ...copy } = node
    // A copy opens the diagram its original opens; a name of a diagram that the document has not is not copied.
    if (copy.explodesTo && !c.doc.diagrams?.[copy.explodesTo]) delete copy.explodesTo
    return storeys ? { ...copy, layerId: storeys.layerOf.get(node.layerId)?.id ?? copy.layerId } : copy
  })
  if (elsewhere) warnOfOwnDiagrams(c, target, shapes)
  // An agent has no phase in hand: each copy keeps what its original says of phases.
  const made = layCopies(c.doc, target.content, { nodes: shapes, edges: between, sankeyRecords: sankeysCopied(scope.content, originals, between), homeLoops: homeLoopsCopied(scope.content, originals) }, { offset, layerId: onto?.id, fallbackLayerId: groundOf(target.content).id, inHand: null, id: (prefix) => c.ids.make(prefix), sankeyId: () => c.ids.make('sk') })
  const copyOf = new Map(originals.map((node, at) => [node, made.nodeIds[at]]))
  const ids = [...named, ...came.keys()].flatMap((node) => copyOf.get(node) ?? [])
  // The copies that the position laid exactly on their originals, each original beside its copy: asked of the copy as laid, since a shift too small to move a place leaves a copy there too.
  const onOriginals = position && !elsewhere ? originals.flatMap((node, at): [ID, ID][] => (liesOn(target.content.nodes[made.nodeIds[at]], node) ? [[node.id, made.nodeIds[at]]] : [])) : []

  const some = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`
  const theirs = ids.length === 1 ? 'its original' : 'their originals'
  const place = onto ? `layer ${nameLayer(onto)}${elsewhere ? ` of ${target.where}` : ''}` : target.where
  const where = position ? `to x ${position.x}, z ${position.z} ${onto ? 'on' : 'in'} ${place}` : beside ? `beside ${theirs} in ${scope.where}` : `${onto ? 'onto' : 'into'} ${place}, at the ${ids.length === 1 ? 'place' : 'places'} of ${theirs}`
  // The new ids are said too: a caller that reads the sentence alone goes on with them.
  const are = (count: number, one: string): string => `the new ${one}${count === 1 ? ' is' : 's are'}`
  const news = `${are(ids.length, 'shape')} ${listed(ids)}${made.edgeIds.length > 0 ? ` and ${are(made.edgeIds.length, 'connector')} ${listed(made.edgeIds)}` : ''}`
  const lines = [`Copied ${some(ids.length, 'shape')}${made.edgeIds.length > 0 ? ` and ${some(made.edgeIds.length, 'connector')}` : ''} ${where}: ${news}.`]
  if (came.size > 0) lines.push(`${came.size} of the shapes came with ${zonesOf(came)}.`)
  else if (notTaken.size > 0) lines.push(notTakenSays(notTaken, `${notTaken.size === 1 ? 'was' : 'were'} not copied`, 'copy'))
  lines.push(...copiesLaidSaid(made, target.where, { sankeyIds: listed(made.sankeyIds), homeLoopIds: listed(made.homeLoopIds ?? []) }))
  if (storeys && storeys.added.length > 0) lines.push(`Added the ${storeys.added.length === 1 ? 'layer' : 'layers'} ${listed(storeys.added.map(nameLayer))} to keep the copies on the storeys of their originals.`)
  const opening = shapes.filter((node) => node.explodesTo).length
  if (opening > 0) lines.push(opening === 1 ? '1 copy opens the same diagram as its original.' : `${opening} copies open the same diagrams as their originals.`)
  if (onOriginals.length > 0) c.laidOnOriginals.set(c.index, { pairs: onOriginals, first: lines[0].length })
  return { op: 'copyShapes', ids, connectors: made.edgeIds, say: lines.join(' ') }
}

/* ---- groups: what a group is, which shapes come along and why one cannot be made are the answers of src/model/group.ts */

/** Why these shapes cannot be made a group, as a refusal says it: what is wrong and what to send. */
function noGroupSays(scope: Scope, nodes: readonly NodeItem[], why: NonNullable<ReturnType<typeof whyNoGroup>>): string {
  switch (why) {
    case 'few':
      return `"shapes" must name two or more different shapes of one layer to group, not ${nameShape(nodes[0])} alone.`
    case 'layers': {
      const stoodOn = new Set(nodes.map((node) => node.layerId))
      const layers = scope.content.layers.filter((layer) => stoodOn.has(layer.id)).map(nameLayer)
      return `"shapes" names shapes of ${counted(stoodOn.size)} layers (${listed(layers, 3)}), and a group is shapes of one layer: put them on one layer first with moveToLayer, or name shapes of one layer.`
    }
    case 'already':
      return `these shapes are one group already (${groupWordByShape(scope.content).get(nodes[0].id)}): name another shape of their layer in "shapes" as well to make the group larger, or leave this operation out.`
  }
}

/** What a batch says of a shape that it left as the only one of its group on its layer: it is in no group any more, as on the page. */
const inNoGroupAnyMore = (shape: NodeItem): string => `${nameShape(shape)} is in no group any more: no other shape of its group is on its layer.`

/** The one line that counts such shapes after those that were said one by one. */
const moreInNoGroup = (more: number): string => `${counted(more)} more ${more === 1 ? 'shape is' : 'shapes are'} in no group any more.`

const groupShapes: Handler = (c, f, scope) => {
  const nodes = shapesOf(c, f, scope)
  // A list in which every place is empty names no shape: its first place is refused as any entry that is no text.
  if (nodes.length === 0) resolveShape(c, scope, undefined, 'shapes[0]')
  // The id of a group is written on its shapes, and the reader of a file keeps there only what its own rule
  // of an id takes: the same rule is asked here, so that every group that is made is read back from its file.
  const id = idFor(c, f, scope, 'u', fileKeepsId)
  f.finish()
  const named = nodes.map((node) => node.id)
  const why = whyNoGroup(scope.content, named)
  if (why !== null) return c.fail(noGroupSays(scope, nodes, why))
  return { op: 'groupShapes', id, ids: group(scope.content, named, id) }
}

const ungroupShapes: Handler = (c, f, scope) => {
  const nodes = shapesOf(c, f, scope)
  if (nodes.length === 0) resolveShape(c, scope, undefined, 'shapes[0]')
  f.finish()
  const ids = ungroup(scope.content, nodes.map((node) => node.id))
  if (ids.length === 0) {
    const none = nodes.length === 1 ? `${nameShape(nodes[0])} is in no group` : `none of these ${counted(nodes.length)} shapes is in a group (${listed(nodes.map(nameShape), 3)})`
    return c.fail(`${none}, so there is nothing to ungroup: name a shape whose line in the outline says "in group".`)
  }
  return { op: 'ungroupShapes', ids }
}

/** A camera that takes in the whole diagram from one of the standard directions. */
function lookAt(c: Context, scope: Scope, look: ViewLook): CameraPose {
  const { content } = scope
  const rects = Object.values(content.nodes).map(footprintBounds)
  const flat: Rect2 =
    rects.length > 0
      ? {
          minX: Math.min(...rects.map((r) => r.minX)),
          maxX: Math.max(...rects.map((r) => r.maxX)),
          minZ: Math.min(...rects.map((r) => r.minZ)),
          maxZ: Math.max(...rects.map((r) => r.maxZ)),
        }
      : { minX: -320, maxX: 320, minZ: -200, maxZ: 200 }
  // The layers as the batch has left them: over a tall shape they stand further apart than the spacing.
  const heights = [...layerHeights(content, c.doc.settings.layerSpacing).values()]
  const bottom = Math.min(...heights)
  const top = Math.max(...heights) + 60
  const target: [number, number, number] = [
    Math.round((flat.minX + flat.maxX) / 2),
    Math.round((bottom + top) / 2),
    Math.round((flat.minZ + flat.maxZ) / 2),
  ]
  const radius = Math.max(200, Math.hypot(flat.maxX - flat.minX, top - bottom, flat.maxZ - flat.minZ) / 2)
  // The stage's lens is 35° tall: a sphere of this radius fits at radius / sin(17.5°), plus a margin.
  const distance = radius * 3.6
  const [azimuth, elevation] = LOOK_ANGLES[look]
  const az = (azimuth * Math.PI) / 180
  const el = (elevation * Math.PI) / 180
  const reach = Math.cos(el) * distance
  return {
    position: [
      Math.round(target[0] + Math.sin(az) * reach),
      Math.round(target[1] + Math.sin(el) * distance),
      Math.round(target[2] + Math.cos(az) * reach),
    ],
    target,
    projection: 'perspective',
    zoom: 1,
  }
}

/**
 * Moves the start view's mark among the views of one diagram as a saveView asks with "start", by the model's one
 * rule (model/startView.ts), and answers the sentence for it: none where "start": false names a view that is not
 * the start view. Of a diagram inside a shape the sentence says whose start view it is.
 */
function markAsAsked(scope: Scope, view: SavedView, start: boolean): { say?: string } {
  const views = scope.content.views
  const named = `${show(view.name)} (${view.id})`
  const inside = scope.diagramId !== null
  if (start) {
    markStartView(views, view.id)
    return { say: inside ? `${named} is the start view of ${scope.where}: going inside shows it from there.` : `${named} is the start view.` }
  }
  if (startViewOf(views)?.id !== view.id) return {}
  markStartView(views, null)
  return { say: `${named} is no longer the start view${inside ? ` of ${scope.where}` : ''}.` }
}

/** Whether a camera shows the flat 2D view: straight down through an orthographic lens, as the stage reads a pose (ui/inspector/views.ts). */
function looksFlat(pose: CameraPose): boolean {
  if (pose.projection !== 'orthographic') return false
  const [dx, dy, dz] = pose.position.map((at, axis) => at - pose.target[axis])
  return dy > 0 && Math.hypot(dx, dz) <= dy * 1e-3
}

/** What an answer says of the slow turn that a drawing may open with (`SavedView.slowTurn`): each sentence is here, once. */
export const TURN_SAID = {
  needsStart: '"slowTurn" is for the start view: send "start": true with it.',
  opens: 'The drawing opens turning slowly, once round.',
  flat: '"slowTurn" is kept, but a flat view does not turn.',
  inside: '"slowTurn" is kept, but only the start view of the drawing itself turns.',
  ended: 'The drawing no longer opens turning.',
  still: 'The drawing opens still.',
  off: '"slowTurn" is off.',
  notBack: 'The slow turn that this batch ended is not brought back: send "slowTurn": true for it.',
  movedFrom: (view: SavedView) => `The slow turn moved here from ${show(view.name)} (${view.id}).`,
}

/** The start view of a diagram and whether it carries the word, as an operation finds them. */
interface TurnWas {
  start: SavedView | undefined
  turning: boolean
}

const turnOf = (views: readonly SavedView[]): TurnWas => ({ start: startViewOf(views), turning: opensTurning(views) })

/**
 * The clause of an answer for the slow turn, once an operation has moved the mark or the word: where the turn
 * stands now, that it moved with the mark, or that it ended. `asked` is the operation's own "slowTurn", `marked`
 * whether it made a start view. Nothing where the turn is as it was and nobody asked.
 */
function turnSaid(c: Context, scope: Scope, was: TurnWas, asked: boolean | undefined, marked: boolean): string | undefined {
  const { start, turning } = turnOf(scope.content.views)
  const inside = scope.diagramId !== null
  const ended = c.turnsEnded.has(scope.content)
  if (turning) c.turnsEnded.delete(scope.content)
  else if (was.turning) c.turnsEnded.add(scope.content)
  if (turning && start) {
    const moved = asked === undefined && was.start !== undefined && was.start.id !== start.id
    if (asked !== true && !moved) return undefined
    const butStill = inside ? TURN_SAID.inside : looksFlat(start.pose) ? TURN_SAID.flat : undefined
    if (moved && was.start) return [TURN_SAID.movedFrom(was.start), butStill].filter(Boolean).join(' ')
    return butStill ?? TURN_SAID.opens
  }
  if (was.turning) return inside ? TURN_SAID.off : TURN_SAID.ended
  if (asked === false) return inside ? TURN_SAID.off : TURN_SAID.still
  if (marked && ended) {
    c.turnsEnded.delete(scope.content)
    return TURN_SAID.notBack
  }
  return undefined
}

/** The saved view of one diagram that a reference means: by its id, else the first by its name. Refused, with what is there, where none is meant. */
function savedViewMeant(c: Context, scope: Scope, reference: string): SavedView {
  const views = scope.content.views
  const view = views.find((v) => v.id === reference) ?? views.find((v) => normal(v.name) === normal(reference))
  return (
    view ??
    c.fail(
      `"view" ${show(reference)} is not a saved view of ${scope.where}.` +
        (views.length > 0 ? ` Saved views: ${listed(views.map((v) => `${show(v.name)} (${v.id})`))}.` : ' There are no saved views.'),
    )
  )
}

/** Refused: a saveView that names a view and nothing to change of it. */
const VIEW_ALONE = '"view" names the saved view to change: send with it "name" (its new name), a camera ("look", or "position" and "target"), "start" or "slowTurn".'

/** Names a view anew, by the model's one rename, and answers the sentence for it: none where that was its name already. */
function renameAsAsked(views: readonly SavedView[], view: SavedView, name: string): string | undefined {
  const old = view.name
  renameSavedView(views, view.id, name)
  return view.name === old ? undefined : `Renamed the saved view ${view.id} from ${show(old)} to ${show(view.name)}.`
}

/** What a saveView sends of the camera. */
type CameraSent = Partial<CameraPose> & { look?: ViewLook }

/** The camera that a saveView asks for: its position and target, or a look at the whole diagram, "iso" where it names none. */
function poseAsked(c: Context, scope: Scope, { look, position, target, projection, zoom }: CameraSent): CameraPose {
  if (position || target) {
    if (look) c.fail('give either "look" or "position" and "target", not both.')
    if (!position || !target) return c.fail('"position" and "target" go together: where the camera is and what it looks at, each as [x, y, z].')
    if (position.every((n, i) => n === target[i])) c.fail('"position" and "target" are the same point: the camera needs something to look at.')
    return { position, target, projection: projection ?? 'perspective', zoom: zoom ?? 1 }
  }
  const pose = lookAt(c, scope, look ?? 'iso')
  return { ...pose, projection: projection ?? pose.projection, zoom: zoom ?? pose.zoom }
}

const saveView: Handler = (c, f, scope) => {
  const views = scope.content.views
  const reference = f.text('view', { empty: false })
  const written = f.text('name', { max: NAME_MAX, empty: false, kept: 'name' })?.replace(/\s+/g, ' ').trim()
  const look = f.oneOf('look', VIEW_LOOKS)
  const position = readTriple(c, f, 'position')
  const target = readTriple(c, f, 'target')
  const projection = f.oneOf('projection', PROJECTIONS)
  const zoom = f.number('zoom', 0.0001, WORLD)
  const start = f.boolean('start')
  const slowTurn = f.boolean('slowTurn')
  f.finish()

  const camera: CameraSent = { look, position, target, projection, zoom }
  const cameraSent = Object.values(camera).some((field) => field !== undefined)
  const aboutMark = (start ?? slowTurn) !== undefined
  const meant = reference === undefined ? undefined : savedViewMeant(c, scope, reference)
  if (meant && written === undefined && !cameraSent && !aboutMark) c.fail(VIEW_ALONE)
  const asked = cameraSent ? poseAsked(c, scope, camera) : undefined
  const name = written ?? (look ? `${look[0].toUpperCase()}${look.slice(1)}` : `View ${views.length + 1}`)
  let view = meant ?? views.find((v) => normal(v.name) === normal(name))
  const was = turnOf(views)
  if (slowTurn !== undefined && !(start ?? (view !== undefined && view === was.start))) c.fail(TURN_SAID.needsStart)
  if (!view) {
    if (views.length >= LIMITS.views) c.fail(`a diagram keeps ${LIMITS.views} saved views at most.`)
    view = { id: c.ids.make('v'), name, pose: asked ?? poseAsked(c, scope, camera) }
    views.push(view)
  } else if (asked) view.pose = asked
  // With nothing of the camera, a new name, "start" and "slowTurn" are about the view alone: it keeps the camera it has.
  else if (!meant && !aboutMark) view.pose = poseAsked(c, scope, camera)
  const renamed = meant && written !== undefined ? renameAsAsked(views, meant, written) : undefined
  const marked = start === undefined ? undefined : markAsAsked(scope, view, start).say
  if (slowTurn !== undefined) turnStartView(views, slowTurn)
  const say = [renamed, marked, turnSaid(c, scope, was, slowTurn, start === true)].filter(Boolean).join(' ')
  return { op: 'saveView', id: view.id, ...(say ? { say } : {}) }
}

const removeView: Handler = (c, f, scope) => {
  const reference = f.requiredText('view', 'the id or name of a saved view')
  f.finish()
  const views = scope.content.views
  const view = savedViewMeant(c, scope, reference)
  const was = turnOf(views)
  views.splice(views.indexOf(view), 1)
  const say = turnSaid(c, scope, was, undefined, false)
  return { op: 'removeView', id: view.id, ...(say ? { say } : {}) }
}

/** The count by which a part of a layout tells the budget of its batch the work that it does. */
const budgetOf = (c: Context): Count => (units) => void (c.arranging.work += units)

/** Tells the budget of the batch's layouts what one check of `content` holds against what: asked before the check runs. */
function tellCheck(c: Context, content: Pick<DiagramContent, 'nodes' | 'edges'>): void {
  c.arranging.work += checkWork(content)
}

/**
 * Where connectors of the drawing loop over themselves `layout` says, in the check's one clause, that arranging
 * does not straighten them. The budget of the batch is told one check for each diagram that is looked through:
 * the one arranged, and each of the others once while one layout follows another.
 */
function warnOfLoops(c: Context, arranged: ID | null): void {
  const clause = loopsLeft(c.doc, arranged, { found: c.loopsFound, looking: (open) => tellCheck(c, open) })
  if (clause) c.warn(clause)
}

/** How many findings, and how many connectors set back to automatic sides, a layout spells out; the rest are counted. */
const FINDINGS_SHOWN = 8

/** What an operation that moves named shapes warns where none of them may move. */
const NONE_FREE_TO_MOVE = 'moved nothing: none of the shapes named is free to move.'

const LAYOUT_SHAPES_EXAMPLE = '{ "op": "layout", "shapes": ["Lint", "Unit tests"] }'

/**
 * The shapes that `shapes` of a layout names, in the order of the drawing whatever the order of the list, and
 * the zones among them apart: an arrangement of some shapes moves and resizes no zone.
 */
function shapesToArrange(c: Context, scope: Scope, written: unknown): { shapes: NodeItem[]; zones: NodeItem[] } {
  if (!Array.isArray(written) || written.length === 0) return c.fail(`"shapes" must be a list of the shapes to arrange, two or more of them by id or label, like ${LAYOUT_SHAPES_EXAMPLE}.`)
  const named = shapesListed(c, scope, written)
  const inDrawing = Object.values(scope.content.nodes).filter((node) => named.has(node))
  const zones = inDrawing.filter((node) => node.kind === 'zone')
  const shapes = inDrawing.filter((node) => node.kind !== 'zone')
  if (shapes.length < 2) {
    const noZone = zones.length > 0 ? ' that is not a zone' : ''
    return c.fail(
      `"shapes" names ${shapes.length === 1 ? `one shape${noZone}, ${nameShape(shapes[0])}` : `no shape${noZone}`}: ` +
        `arranging takes two or more different shapes of ${scope.where}${zones.length > 0 ? ', zones aside' : ''}, like ${LAYOUT_SHAPES_EXAMPLE}.`,
    )
  }
  return { shapes, zones }
}

/**
 * Why the shapes `asked` for have no room. Where shapes stand in their zones that no operation put there, it says first
 * to take those out, and a size of the zone only where the shapes have no room without them either.
 */
function noRoomSaid(c: Context, content: DiagramContent, asked: ShapesAsked, why: NoRoom, leftToFix: LeftToFix): string {
  const zoneOf = zoneFinder(content)
  const zones = new Set(asked.shapes.flatMap((id) => zoneOf(content.nodes[id])?.id ?? []))
  const strangers = strangersOf(c.grownOver, content, zones).filter(({ id }) => !asked.shapes.includes(id))
  if (strangers.length === 0) return noRoom(why, asked.direction)
  const nodes = { ...content.nodes }
  for (const { id } of strangers) delete nodes[id]
  const edges = Object.fromEntries(Object.entries(content.edges).filter(([, { source, target }]) => nodes[source.nodeId] && nodes[target.nodeId]))
  const without = placeShapes({ ...content, nodes, edges }, asked, leftToFix, ROOM_WORK_AT_MOST, budgetOf(c))
  return noRoom({ ...why, enough: without.noRoom?.enough }, asked.direction, listedShapes(strangers))
}

/**
 * Arranges the shapes named among themselves and sets them down clear of what stays (./layoutShapes.ts): only
 * their places are written. Where the drawing does not allow it, or the search for room ends at its bound of
 * work, nothing moves and a warning says why: the list was well written, and a refusal would take the whole
 * batch with it. A layout refuses only after the layouts of its batch used their budget of work up
 * (`BATCH_LAYOUT_WORK_AT_MOST`: the search tells that budget what it counts) or where its places are ones a drawing
 * file cannot hold (`pastWhatAFileHolds`). `tooLong`: the search ended at its
 * bound.
 */
function arrangeNamed(c: Context, scope: Scope, written: unknown, options: Omit<LayoutOptions, 'layerIds'>, leftToFix: LeftToFix): { outcome: LayoutOutcome; layers: Layer[]; say: string; tooLong: boolean } {
  const { shapes, zones } = shapesToArrange(c, scope, written)
  const left = `Left the ${shapes.length} shapes where they are.`
  if (zones.length > 0) c.warn(`left ${zones.length} ${zones.length === 1 ? 'zone' : 'zones'} of "shapes" out (${listed(zones.map(nameShape))}): arranging shapes moves and resizes no zone.`)
  const onLayers = new Set(shapes.map((node) => node.layerId))
  const layers = scope.content.layers.filter((layer) => onLayers.has(layer.id))
  // A shape can move that a layout of layers moves: one that is not locked and is no bar of a Sankey.
  const sankeys = sankeysStanding(scope.content)
  const free = shapes.filter((node) => !node.locked && !sankeys.isBar(node.id))
  const bars = sankeys.barsAmong(shapes.map((node) => node.id))
  const stays = { locked: shapes.filter((node) => node.locked).map((node) => node.id), ...(bars && { bars }) }
  if (free.length < 2) {
    c.warn(free.length === 1 ? `moved nothing: only ${nameShape(free[0])} is free to move, and one shape alone is not arranged.` : NONE_FREE_TO_MOVE)
    return { outcome: { moved: [], ...stays }, layers, say: left, tooLong: false }
  }
  const asked = { ...options, shapes: shapes.map((node) => node.id), movable: new Set(free.map((node) => node.id)) }
  const placed = placeShapes(scope.content, asked, leftToFix, ROOM_WORK_AT_MOST, budgetOf(c))
  const why = placed.tooLong ? tooLong(placed.tooLong.shapes) : placed.noRoom ? noRoomSaid(c, scope.content, asked, placed.noRoom, leftToFix) : null
  if (why) c.warn(why)
  if (placed.close) c.warn(closeBy(nameShape(scope.content.nodes[placed.close.placed]), nameShape(scope.content.nodes[placed.close.stays]), placed.close.gap))
  const moved = free.filter((node) => placed.nodes[node.id]).map((node) => node.id)
  for (const id of moved) scope.content.nodes[id].position = placed.nodes[id].position
  // Bend points describe the old arrangement, of a connector that leaves the list too: they go, as after every layout.
  const among = new Set(moved)
  for (const edge of Object.values(scope.content.edges)) {
    if (!edge.waypoints || (!among.has(edge.source.nodeId) && !among.has(edge.target.nodeId))) continue
    // The place of the words was chosen along those bends.
    if (edge.waypoints.length > 0) delete edge.labelAlong
    delete edge.waypoints
  }
  return { outcome: { moved, ...stays }, layers, say: why ? left : `Arranged ${shapes.length} shapes.`, tooLong: !!placed.tooLong }
}

/**
 * What a layout says in place of arranging, where it worked out a place or a zone's side that a drawing file
 * cannot hold; null where a file holds them all. The arranger counts them (`pastAFile`, ./layout.ts), for the
 * shapes that the arrangement moved, whichever strategy and scope made it. It ends with one way out, by the
 * cause: smaller shapes where the shapes alone are wider than a drawing, else shapes nearer the middle; for a
 * zone alone, what stands in it.
 */
function pastWhatAFileHolds(content: DiagramContent, moved: readonly ID[]): string | null {
  const { shapes, zones, large } = pastAFile(moved.map((id) => content.nodes[id]))
  if (shapes + zones === 0) return null
  const wayOut =
    shapes === 0
      ? `Make the shapes in ${zones === 1 ? 'that zone' : 'those zones'} smaller, or take some out of ${zones === 1 ? 'it' : 'them'}, first.`
      : large
        ? 'Make the largest shapes smaller first.'
        : 'Move the shapes that stand far from the middle of the drawing nearer to it first.'
  const would = [
    ...(shapes > 0 ? [`set ${shapes} ${shapes === 1 ? 'shape' : 'shapes'} outside what a position may be (${-WORLD} to ${WORLD})`] : []),
    ...(zones > 0 ? [`make ${zones} ${zones === 1 ? 'zone' : 'zones'} larger than a side may be (${EXTENT})`] : []),
  ]
  return `this arrangement would ${would.join(' and would ')}, so nothing is arranged. ${wayOut}`
}

/** The fields of `layout` that say how shapes are arranged: none of them goes with "connectorsOnly". */
const SHAPES_ARE_ARRANGED_BY = ['layer', 'shapes', 'direction', 'strategy', 'spacing', 'force'] as const

/**
 * `layout` with "connectorsOnly": writes the plan of a tidy into the connectors of the scope and nothing else.
 * The plan ends at the bound that a choosing of sides has, and tells the budget of the batch its work; where
 * the connectors alone reach that bound there is no plan and nothing is written. `named`: those alone.
 */
function connectorsTidiedAlone(c: Context, scope: Scope, named?: readonly ID[]): OpResult {
  const { plan, changed, say } = tidyConnectorsAlone(drawnAsItStands(c, scope), SIDES_WORK_AT_MOST, budgetOf(c), named, scope.diagramId !== null)
  if (plan) for (const id of changed) writeRoute(scope.content.edges[id], plan.edges[id])
  return { op: 'layout', ids: [], rerouted: changed, say }
}

function spacingRead(f: Fields): { rankGap?: number; nodeGap?: number } {
  const [rankGap, nodeGap] = [f.number('rank', 0, 10_000), f.number('node', 0, 10_000)]
  f.finish()
  return { rankGap, nodeGap }
}

const layout: Handler = (c, f, scope) => {
  if (c.arranging.work >= BATCH_LAYOUT_WORK_AT_MOST) c.fail(TOO_MUCH_ARRANGING)
  const reference = f.peek('layer')
  const written = f.peek('shapes')
  const strategy = f.oneOf('strategy', LAYOUT_STRATEGY_NAMES)
  const direction = f.oneOf('direction', LAYOUT_STRATEGIES[strategy ?? DEFAULT_LAYOUT_STRATEGY].directions)
  const { rankGap, nodeGap } = f.inside('spacing', spacingRead) ?? {}
  const force = f.boolean('force')
  // A null is as left out for every field: here that would arrange the shapes, so it is refused as every value that is not true or false.
  if (f.isNull('connectorsOnly')) c.fail('"connectorsOnly" must be true or false, not null.')
  const connectorsOnly = f.boolean('connectorsOnly')
  const connectors = connectorsNamed(f, connectorsOnly, scope.content.edges, scope.where, c.fail)
  f.finish()
  if (connectorsOnly) {
    const beside = SHAPES_ARE_ARRANGED_BY.find((field) => f.wrote(field))
    if (beside) c.fail(`"connectorsOnly" moves no shape and "${beside}" says how shapes are arranged: send one of the two.`)
    return connectorsTidiedAlone(c, scope, connectors)
  }
  if (written !== undefined && reference !== undefined) {
    c.fail('"shapes" and "layer" both say what to arrange: give one of them ("layer" for a whole layer, "shapes" for those shapes alone).')
  }
  // The connectors are tidied where that leaves less. Its work is told with the tries: past their bound none is tidied.
  const kept: ArrangementsKept = new Map()
  const tellTries: Count = (units) => void (c.arranging.tries += units)
  const orders = ordersIn(c.doc, scope.diagramId, BATCH_ORDERS_WORK_AT_MOST - c.arranging.tries, tellTries, { cured: true, kept })
  const spaced = { grid: c.doc.settings.gridSize, direction, strategy, rankGap, nodeGap, orders, stacked: c.doc.settings.layersApart === true }
  // Gaps that somebody wrote are kept as they are, and so is what a layer or some shapes stand beside.
  const crowded = (arranged: DiagramContent): number => {
    c.arranging.work += Object.keys(arranged.nodes).length ** 2
    const view = { ...c.doc, ...contentOf(arranged), layers: [...arranged.layers], diagrams: undefined, openDiagramId: null, trail: [] }
    // The batch may take the empty first layer out at its end, and the layers over it then stand lower.
    const things = thingsOnLayers(view.nodes)
    const first = view.layers.find((layer) => !things[layer.id] && looksLikeFirstLayer(layer))
    if (first) dropFirstLayer(view, first)
    return crowdedIn3d(view)
  }
  const roomy = rankGap === undefined && nodeGap === undefined && (reference === undefined || reference === 'all')
  const answer = { op: 'layout' as const, ...(strategy && { strategy }) }
  // The layout cannot count what it leaves: that takes the document, and the sides the connectors get afterwards.
  const counted = leftToFixIn(c.doc, scope.diagramId, budgetOf(c), SIDES_WORK_AT_MOST, kept)
  const leftToFix: LeftToFix = (arranged, moved) => {
    tellCheck(c, arranged)
    return counted(arranged, moved)
  }
  // The crossings before are counted where that is no more work than the tidy of one arrangement may be.
  const pairs = leastWorkOf(Object.keys(scope.content.edges).length, 1)
  let crossed: number | null = null
  /** The diagram before the arrangement: its check is asked only where something is left that it may have found too. */
  let before: DiagramContent | null = null
  if (written !== undefined && pairs < TIDY_WORK_AT_MOST) {
    c.arranging.work += pairs
    crossed = crossingsIn(c.doc, scope.content)
    if (pairs > 0) before = ownCopy(contentOf(scope.content))
  }
  const inNone = standInNone(scope.content)
  const named = written === undefined ? undefined : arrangeNamed(c, scope, written, spaced, leftToFix)
  const layers = named?.layers ?? (reference === undefined || reference === 'all' ? scope.content.layers : [resolveLayer(c, scope, reference, 'layer')])
  const options = { ...spaced, nameReach, layerIds: layers.map((l) => l.id), stranger: (shape: ID, zone: ID) => isStranger(c.grownOver, scope.content, shape, zone), ...(roomy && { crowded }) }
  // The arranger says in a form of its own that zones stand too deep inside one another: here it is a refusal like every other.
  const arrangedIn = (content: DiagramContent): LayoutOutcome => {
    try {
      return layoutDiagram(content, options, leftToFix)
    } catch (error) {
      if (error instanceof ZonesTooDeep) c.fail(`${error.message} Take zones out of one another first, or arrange some shapes with "shapes".`)
      throw error
    }
  }

  // A diagram the check finds nothing wrong with is tidy already, most likely because someone arranged it by
  // hand: it is left as it is unless the op insists. Not so a first draft: shapes this very batch dropped in the
  // next free spot were never arranged by anyone, however clean the router makes their connectors look. Nor
  // where shapes are named: naming them is the asking.
  const draft = Object.keys(scope.content.nodes).some((id) => c.placedForYou.has(spotOf(scope.diagramId, id)))
  // A connector that loops over itself is not counted: arranging does not cure it, and a clause says so.
  const nothingToFix = (): boolean => {
    tellCheck(c, scope.content)
    return checkContent(c.doc, scope.content, scope.diagramId).filter(arrangingCures).length === 0
  }
  if (!named && !force && !draft && Object.keys(scope.content.nodes).length > 0 && nothingToFix()) {
    const tried = structuredClone(scope.content)
    const trial = arrangedIn(tried)
    if (trial.moved.length > 0) {
      // "force" is advised only where the layout with it would be carried out.
      const withForce = pastWhatAFileHolds(tried, trial.moved) ? '' : ' Add "force": true to arrange it anyway.'
      c.warn(
        `left the arrangement as it is: the check finds nothing to fix in it (no overlaps, no connector through a shape or along another), ` +
          `and arranging it would have moved ${trial.moved.length} ${trial.moved.length === 1 ? 'shape' : 'shapes'}.${withForce}`,
      )
      warnOfLoops(c, scope.diagramId)
      return { ...answer, ids: [], layers: layers.map((l) => l.id), kept: true, findings: 0 }
    }
  }

  const outcome = named?.outcome ?? arrangedIn(scope.content)
  // Before the check and the choosing of sides: a layout that is refused pays for neither.
  const past = pastWhatAFileHolds(scope.content, outcome.moved)
  if (past) c.fail(past)
  noteLaidOut(c.grownOver, scope.content, inNone)
  if (outcome.locked.length > 0) {
    c.warn(`left ${outcome.locked.length} locked ${outcome.locked.length === 1 ? 'shape' : 'shapes'} where ${outcome.locked.length === 1 ? 'it is' : 'they are'} (${listed(outcome.locked)}).`)
  }
  if (outcome.bars) c.warn(barsLeftSaid(outcome.bars))
  // A search for room that ended at its bound moved nothing: no check follows it, and the answer counts no findings.
  if (named?.tooLong) return { ...answer, ids: outcome.moved, layers: layers.map((l) => l.id), rerouted: [], say: named.say }
  tellCheck(c, scope.content)
  const onLayers = new Set(layers.map((layer) => layer.id))
  const arranged = new Set(named ? outcome.moved : Object.values(scope.content.nodes).flatMap((node) => (onLayers.has(node.layerId) ? [node.id] : [])))
  // The connectors of what was arranged are cured as `fix` cures them. No shape moves for it.
  const { rerouted, reset: freed, notLookedAt, cures: cured, crossings } = finishConnectors(c.doc, scope.content, scope.diagramId, outcome.moved, arranged, {
    steps: c.fixing,
    sides: { told: budgetOf(c), workAtMost: SIDES_WORK_AT_MOST, kept },
    tidy: { workAtMost: BATCH_ORDERS_WORK_AT_MOST - c.arranging.tries, told: tellTries },
  })
  for (const operation of cured.operations) carryOut(c, operation)
  // Labels that the cures could not part are told of too, though no other arrangement was sought for them.
  const findings = cured.left.filter(({ finding }) => arrangingCures(finding) || finding.kind === 'words-over')
  const { sided, bent, labelsMoved } = cured
  // A cure may have given a connector a side in the place of the one that went.
  const reset = freed.filter((id) => !sided.includes(id) || [scope.content.edges[id].source, scope.content.edges[id].target].some((end) => end.side === 'auto'))
  if (reset.length > 0) {
    c.warn(
      `${reset.length} ${reset.length === 1 ? 'connector of moved shapes starts' : 'connectors of moved shapes start'} again from automatic sides (${listed(reset, FINDINGS_SHOWN)}). ` +
        `Where you want a side, set it again after the layout with updateConnector fromSide / toSide.`,
    )
  }
  // The choosing ended at its bound: the layout stands, and whoever asked hears what was left and what to do.
  if (notLookedAt > 0) c.warn(sidesNotChosen(notLookedAt))
  warnOfLoops(c, scope.diagramId)
  c.leftByLayout.delete(scope.diagramId)
  if (cured.fixable > 0) c.leftByLayout.set(scope.diagramId, cured.fixable)
  if (findings.length > 0) {
    const leftBefore = (content: DiagramContent): number => {
      tellCheck(c, content)
      return leftAsTheyWere(checkContent(c.doc, content, scope.diagramId).filter(arrangingCures), content.edges, arranged)
    }
    c.warn(layoutLeavesSays(findings, before && findings.some(({ why }) => why === 'not-asked') ? leftBefore(before) : undefined))
    for (const { finding } of findings.slice(0, FINDINGS_SHOWN)) c.warn(finding.message)
    if (findings.length > FINDINGS_SHOWN) c.warn(`and ${findings.length - FINDINGS_SHOWN} more: the check lists them all.`)
  }
  // The arrangement itself says how many shapes; where their connectors cross more than before, both counts follow.
  const say = named && (crossed !== null && crossings !== null && crossings > crossed ? `${named.say.replace(/\.$/, '')}: ${crossingsNow(crossings, crossed)}` : named.say)
  const sidesReset = reset.length > 0 ? { sidesReset: reset.slice(0, FINDINGS_SHOWN), sidesResetCount: reset.length } : {}
  return { ...answer, ids: outcome.moved, layers: layers.map((l) => l.id), findings: findings.length, rerouted: [...new Set([...rerouted, ...sided])], ...(bent.length > 0 && { bent }), ...(labelsMoved.length > 0 && { labelsMoved }), ...sidesReset, ...(outcome.gaps && { spacing: outcome.gaps }), ...(say && { say }) }
}

/** Carries one operation of a plan out, as if the batch had sent it. */
function carryOut(c: Context, operation: CureOperation): void {
  const f = new Fields({ ...operation }, c.fail, '', ROADS)
  f.peek('op')
  HANDLERS[operation.op](c, f, scopeOf(c, f))
}

const fix: Handler = (c, f, scope) => {
  const asked = readFix(f, c.fail)
  if (asked.everywhere && scope.diagramId !== null) c.fail(EVERYWHERE_NAMES_NONE)
  if (c.fixing.spent) c.fail(TOO_MUCH_FIXING)
  const fixing = planFix(c.doc, asked, scope.diagramId, c.fixing)
  const { cures, operations, apart = [], left, before, ended } = fixing.plan
  for (const operation of [...operations, ...apart]) carryOut(c, operation)
  // What stays is said here, with its reason: the end of the batch does not name the operation again.
  if (asked.everywhere) c.leftByLayout.clear()
  else c.leftByLayout.delete(scope.diagramId)
  const said = fixSays(fixing, asked, scope.diagramId)
  const stays = staying(fixing, asked)
  for (const line of said.left) c.warn(line)
  const removedLayers = cures.flatMap((cure) => (cure.way === 'layer' ? [cure.layer] : []))
  const changed = new Set([...cures.flatMap((cure) => (cure.way === 'layer' ? [] : [cure.connector])), ...apart.map(({ connector }) => connector)])
  return { op: 'fix', ids: [...changed], ...(removedLayers.length > 0 && { removedLayers }), fixed: before - left.length, ...(stays !== undefined && { findings: stays }), ...(ended && { ended }), say: said.say }
}

/** What each way of `alignShapes` asks of the recipe: the axis, and the part of each shape that comes onto the line (none: equal gaps). */
const LINE_UP: Record<AlignWay, { axis: Axis; edge?: AlignEdge }> = {
  left: { axis: 'x', edge: 'min' },
  centre: { axis: 'x', edge: 'center' },
  right: { axis: 'x', edge: 'max' },
  top: { axis: 'z', edge: 'min' },
  middle: { axis: 'z', edge: 'center' },
  bottom: { axis: 'z', edge: 'max' },
  spreadAcross: { axis: 'x' },
  spreadDown: { axis: 'z' },
}

/** How many moved shapes are said one by one where they stand elsewhere from a later phase on; the rest are counted. */
const MOVED_BEFORE_SHOWN = 3

/**
 * The count of one `alignShapes`: it tells the budget of the batch, and refuses the operation the moment that budget is passed.
 * `saidAlone` makes the sentence of an operation that passes it with nothing told before it in its batch.
 */
function lineUpBudget(c: Context, saidAlone: () => string = () => TOO_MUCH_LINING_UP): Count {
  const alone = c.arranging.work === 0
  return (units) => {
    c.arranging.work += units
    if (c.arranging.work > BATCH_LAYOUT_WORK_AT_MOST) c.fail(alone ? saidAlone() : TOO_MUCH_ARRANGING)
  }
}

/** Why `alignShapes` has too few to line up; null where the way has the blocks that it takes. */
function tooFewToLineUp(named: readonly NodeItem[], blocks: number, spread: boolean): string | null {
  if (named.length === 1) return `"shapes" names one shape, ${nameShape(named[0])}: lining up takes two or more different shapes.`
  if (blocks === 1) return 'the shapes named are one group, which moves as one: name a shape outside it too, or ungroup it first with ungroupShapes.'
  if (!spread || blocks >= 3) return null
  const asOne = blocks < named.length ? `, which move as ${blocks} since a group moves as one` : ''
  return `"shapes" names ${counted(named.length)} shapes${asOne}: spacing evenly takes three or more, since the outer two stay where they are.`
}

/** The one warning of the shapes that `alignShapes` left: those of every block that may not be changed, by their ids. */
function warnLeftInPlace(c: Context, content: DiagramContent, stayed: readonly NodeItem[]): void {
  const one = stayed.length === 1
  // A group stays whole beside its one locked shape: the other shapes of it are named too, with why.
  const mates = stayed.some((node) => isNodeEditable(content, node))
  const why = one ? 'it is locked, or its layer is locked or hidden' : `they are locked, ${mates ? '' : 'or '}their layer is locked or hidden${mates ? ', or their group holds such a shape' : ''}`
  c.warn(`left ${one ? '1 shape where it is' : `${counted(stayed.length)} shapes where they are`} (${listed(stayed.map((node) => node.id))}): ${why}.`)
}

/** What `alignShapes` warns of the shapes that it moved: the phases that draw them elsewhere, and the bend points that did not travel (`kept`: the connectors that keep theirs). */
function warnOfMoved(c: Context, content: DiagramContent, moves: ReadonlyMap<ID, Vec2>, kept: readonly EdgeItem[]): void {
  const elsewhere = phasesOf(c.doc).length === 0 ? [] : [...moves.keys()].flatMap((id) => movedBeforeSays(c, content.nodes[id]) ?? [])
  for (const says of elsewhere.slice(0, MOVED_BEFORE_SHOWN)) c.warn(says)
  const more = elsewhere.length - MOVED_BEFORE_SHOWN
  if (more > 0) c.warn(`${counted(more)} more moved ${more === 1 ? 'shape stands' : 'shapes stand'} in another place from a later phase on.`)
  // Bend points follow only where both ends of their connector made the same move: the others stay as they were laid.
  if (kept.length === 0) return
  const one = kept.length === 1
  c.warn(
    `${one ? '1 connector of moved shapes keeps its' : `${counted(kept.length)} connectors of moved shapes keep their`} bend points (${listed(kept.map((edge) => edge.id))}): ` +
      `look at ${one ? 'it' : 'them'} in a picture, and set "waypoints" with updateConnector where a line now turns back.`,
  )
}

/** The one warning of the named shapes that `alignShapes` moved without the rest of their group: a group keeps its arrangement only where its shapes make one move. */
function warnOfGroupsParted(c: Context, content: DiagramContent, lined: readonly NodeItem[], moves: ReadonlyMap<ID, Vec2>): void {
  if (lined.length === 0) return
  const named = new Set(lined.map((node) => node.id))
  const asOne = (mates: readonly ID[]): boolean => {
    const first = moves.get(mates[0])
    return mates.every((id) => first !== undefined && moves.get(id)?.x === first.x && moves.get(id)?.z === first.z)
  }
  const apart = groupsOf(content).flatMap((mates) => (asOne(mates) ? [] : mates.filter((id) => named.has(id))))
  if (apart.length === 0) return
  const one = apart.length === 1
  c.warn(`moved ${one ? '1 shape without the rest of its group' : `${counted(apart.length)} shapes without the rest of their groups`} (${listed(apart)}): name every shape of a group to move it as one.`)
}

/** What the sentence of `alignShapes` adds of the shapes that were not named and went with a zone that moved: how many. Nothing where none did. */
function carriedSaid(lined: readonly NodeItem[], carried: number): string {
  if (carried === 0) return ''
  const one = lined.filter((node) => node.kind === 'zone').length === 1
  return `, and the ${counted(carried)} ${carried === 1 ? 'shape' : 'shapes'} inside ${one ? 'the zone' : 'the zones'} moved with ${one ? 'it' : 'them'}`
}

/** What these moves would set at a place that a drawing file cannot hold, in words: the shapes, and the bend points that travel with them (`travelling`). Null where nothing. */
function setOutside(content: DiagramContent, moves: ReadonlyMap<ID, Vec2>, travelling = bendsUnder(content.edges, moves)): string | null {
  const outside = (at: Vec2, by: Vec2): boolean => Math.abs(tidy(at.x + by.x)) > WORLD || Math.abs(tidy(at.z + by.z)) > WORLD
  const shapes = [...moves].filter(([id, by]) => outside(content.nodes[id].position, by)).length
  const bends = travelling.flatMap((travel) => travel.points.filter((point) => outside(point, travel.by))).length
  const said = [
    ...(shapes > 0 ? [`${counted(shapes)} ${shapes === 1 ? 'shape' : 'shapes'}`] : []),
    ...(bends > 0 ? [`${counted(bends)} bend ${bends === 1 ? 'point' : 'points'}`] : []),
  ]
  return said.length > 0 ? said.join(' and ') : null
}

/**
 * Lines the named shapes up or spaces them evenly. It holds no rule of its own: the blocks are those of the groups
 * (model/group.ts), the places and the moves those of the recipe that the commands of Arrange call
 * (model/lineUp.ts), in the order in which the commands call it. The places are those of the diagram, as a
 * "position" of updateShape is.
 */
const alignShapes: Handler = (c, f, scope) => {
  if (c.arranging.work >= BATCH_LAYOUT_WORK_AT_MOST) c.fail(TOO_MUCH_ARRANGING)
  const written = f.peek('shapes')
  if (!Array.isArray(written) || written.length === 0) return c.fail('"shapes" must be a list of the shapes to line up, two or more of them by id or label.')
  const how = f.oneOf('how', ALIGN_WAYS) ?? c.fail(`give "how": one of ${ALIGN_WAYS.join(', ')}.`)
  f.finish()
  const { content } = scope
  const named = [...shapesListed(c, scope, written)]
  const blocks = blocksOf(content, named.map((node) => node.id)).map((ids) => ids.map((id) => content.nodes[id]))
  const { axis, edge } = LINE_UP[how]
  const tooFew = tooFewToLineUp(named, blocks.length, edge === undefined)
  if (tooFew) return c.fail(tooFew)
  const answer = { op: 'alignShapes' as const }
  const fixed = blocks.filter((block) => !canChange(content, block))
  if (fixed.length === blocks.length) {
    c.warn(NONE_FREE_TO_MOVE)
    return { ...answer, ids: [], say: `Left the ${counted(named.length)} shapes where they are.` }
  }
  // Blocks that cannot move become the reference: the others line up with them.
  const positions = edge === undefined ? distributePositions(blocks, axis) : alignPositions(blocks, axis, edge, fixed.length > 0 ? fixed : blocks)
  const told = lineUpBudget(c)
  const moves = planMoves(content, fixedBlocksStay(content, positions, blocks), told)
  told(MOVED_SHAPE_WORK * moves.size)
  oneDistanceABlock(moves, blocks)
  const { travelling, kept } = bendsAtMoved(content.edges, moves)
  const outside = setOutside(content, moves, travelling)
  if (outside) return c.fail(`this would set ${outside} outside what a position may be (${-WORLD} to ${WORLD}), so nothing is moved.`)
  applyMoves(content, moves, travelling)
  if (fixed.length > 0) warnLeftInPlace(c, content, fixed.flat())
  warnOfMoved(c, content, moves, kept)
  const all = counted(named.length)
  const lined = named.filter((node) => moves.has(node.id))
  warnOfGroupsParted(c, content, lined, moves)
  const say =
    moves.size > 0
      ? `Moved ${counted(lined.length)} of the ${all} shapes ${edge === undefined ? 'to even gaps' : 'into line'}${carriedSaid(lined, moves.size - lined.length)}.`
      : Object.keys(positions).length > 0
        ? `Left the ${all} shapes where they are.`
        : `The ${all} shapes ${edge === undefined ? 'have even gaps' : 'are in line'} already.`
  return { ...answer, ids: [...moves.keys()], say }
}

/* --------------------------------------------- scenarios, kinds, office hours */

/** Scenarios, kinds of work and office hours belong to the whole document. */
function wholeDocument(c: Context, scope: Scope, what: string): void {
  if (scope.diagramId !== null) c.fail(`${what} belong to the whole document, not to one sub-diagram: remove "diagram".`)
}

function nameScenario(scenario: Scenario): string {
  return `${quoted(scenario.name)} (${scenario.id})`
}

/** The document's own scenario, or the built-in one, that an id or a name means; undefined when there is none. */
function findScenario(c: Context, reference: string): { scenario: Scenario; builtIn: boolean } | undefined {
  const own = c.doc.factory?.scenarios
  const mine = Array.isArray(own) ? own : []
  const byId = mine.find((scenario) => scenario.id === reference)
  if (byId) return { scenario: byId, builtIn: false }
  const exact = mine.filter((scenario) => scenario.name === reference)
  const named = exact.length > 0 ? exact : mine.filter((scenario) => normal(scenario.name) === normal(reference))
  if (named.length === 1) return { scenario: named[0], builtIn: false }
  if (named.length > 1) {
    return c.fail(`"scenario" ${show(reference)} is ambiguous: ${named.length} scenarios have that name (${named.map((scenario) => scenario.id).join(', ')}). Use the id.`)
  }
  // "builtin:one" was a built-in scenario for a while: its id is read as "builtin:day" (ai-factory-spec.md, 3.2).
  const id = scenarioIdFromOutside(reference)
  const builtIn = BUILT_IN_SCENARIOS.find((scenario) => scenario.id === id) ?? BUILT_IN_SCENARIOS.find((scenario) => normal(scenario.name) === normal(reference))
  return builtIn ? { scenario: builtIn, builtIn: true } : undefined
}

/* ---- where a reference of a scenario is looked for */

/**
 * A scenario is of the whole document, so what it names may be in any diagram: the main one, or the diagram
 * inside a shape. A reference is looked for in the diagrams it could mean, the most particular first (the one
 * it names itself, the one its step names, the operation's), and, when it is in none of them, in the one other
 * diagram of the document where it is. Then that diagram is written down with it and the answer says so. It is
 * refused only when it is in several diagrams or in none, and the sentence shows how it must be written: never
 * `add "diagram" to the op`, which would send every other step of a story to be looked for inside.
 */
type Places = readonly Scope[]

/** The diagrams given, without repeats and without the ones that were not named. */
function placesOf(...scopes: ReadonlyArray<Scope | undefined>): Scope[] {
  const out: Scope[] = []
  for (const scope of scopes) if (scope && !out.some((one) => one.diagramId === scope.diagramId)) out.push(scope)
  return out
}

/** The diagram a step, a hop, a start, a change or an expectation names for itself, if it names one: a sub-diagram by id or name, "root" for the main one. */
function ownScope(c: Context, f: Fields): Scope | undefined {
  const reference = f.text('diagram')
  if (reference === undefined) return undefined
  return reference === 'root' ? rootScope(c.doc) : subScope(findSubDiagram(c, reference, f.path('diagram')))
}

/** A diagram as a sentence about a scenario names it: `inside "Inside CI pipeline" (g1)`, `in the main diagram`. */
function insideWords(scope: Scope): string {
  return scope.diagramId === null ? 'in the main diagram' : `inside ${show((scope.content as SubDiagram).name)} (${scope.diagramId})`
}

/** A reference as it is written in JSON, with the spaces the sentences of this file write: `{ "from": "Build", "to": "Lint", "diagram": "g1" }`. */
function shown(fields: Record<string, unknown>): string {
  return `{ ${Object.entries(fields)
    .map(([key, value]) => `${JSON.stringify(key)}: ${isRecord(value) ? shown(value) : typeof value === 'string' ? show(value) : JSON.stringify(value)}`)
    .join(', ')} }`
}

/** What a look-up was refused with, when it was only asked. */
class NotThere extends Error {
  readonly several: boolean

  constructor(message: string, several: boolean) {
    super(message)
    this.several = several
  }
}

/** Looks something up without refusing the batch: the thing, or the sentence it would have been refused with. */
function asked<T>(c: Context, read: (quiet: Context) => T, elsewhere: Context['elsewhere']): { found: T } | { refused: string; several: boolean } {
  const quiet: Context = {
    ...c,
    fail: (message) => {
      throw new NotThere(message, false)
    },
    several: (message) => {
      throw new NotThere(message, true)
    },
    elsewhere,
  }
  try {
    return { found: read(quiet) }
  } catch (error) {
    if (error instanceof NotThere) return { refused: error.message, several: error.several }
    throw error
  }
}

interface LookUp<T> {
  /** Reads it in one diagram, refusing through the context it is handed. */
  read: (c: Context, scope: Scope) => T
  /** The reference as it must be written to mean that diagram: `{ "from": "Build", "to": "Lint", "diagram": "g1" }`. */
  written: (scope: Scope) => string
  /** Told when it was found in a diagram nobody named: that diagram is written down with it, and the answer says so. */
  found?: (scope: Scope) => void
  /** How such a reference is written, for a refusal that could not say it of a diagram. */
  form?: string
  /** A hop written by its two shapes: so that a refusal can say where each of them is, and what is there. */
  ends?: { from: unknown; to: unknown }
}

/** The shape a diagram is inside: the first that opens it, in the order of the document. */
function doorOf(c: Context, scope: Scope): NodeItem | undefined {
  if (scope.diagramId === null) return undefined
  for (const each of allScopes(c.doc)) for (const node of Object.values(each.content.nodes)) if (node.explodesTo === scope.diagramId) return node
  return undefined
}

/**
 * Why a hop between a shape of one diagram and a shape of another cannot be written, and what to write instead:
 * a story goes into a shape's diagram with the step that arrives at the shape, goes on inside from the shape the
 * work comes in at, and comes out with a step that leaves the shape.
 */
function acrossDiagrams(c: Context, field: string, ends: { from: string; to: string }, from: Scope, to: Scope): string {
  const whereIs = (scope: Scope): string => {
    const door = doorOf(c, scope)
    return `${insideWords(scope)}${door ? `, the diagram inside ${nameShape(door)}` : ''}`
  }
  const inner = to.diagramId !== null ? to : from
  const door = doorOf(c, inner)
  const first = Object.values(inner.content.edges)[0]
  const example = first
    ? ` (a step like ${shown({ hop: { from: inner.content.nodes[first.source.nodeId]?.label || first.source.nodeId, to: inner.content.nodes[first.target.nodeId]?.label || first.target.nodeId, diagram: inner.diagramId ?? 'root' } })})`
    : ''
  return (
    `"${field}": ${show(ends.from)} is ${whereIs(from)} and ${show(ends.to)} is ${whereIs(to)}. A connector joins two shapes of one diagram, so no step goes from one to the other. ` +
    `A story goes inside with the step that arrives at ${door ? nameShape(door) : 'the shape the diagram is inside'}: the work then comes in at the first shape inside by itself. ` +
    `The steps after it are hops between the shapes inside${example}, and the story comes out with a step that leaves ${door ? nameShape(door) : 'that shape'}.`
  )
}

function lookUp<T>(c: Context, where: Places, field: string, look: LookUp<T>): { scope: Scope; value: T } {
  const hint: Context['elsewhere'] = (other) => ` A shape like that exists in ${other.where}: to mean that one, write ${look.written(other)}.`
  let first: string | undefined
  // Every diagram it was looked for in, in that order, with what each refused it with.
  const refusals: Array<{ scope: Scope; refused: string }> = []
  for (const scope of where) {
    const tried = asked(c, (quiet) => look.read(quiet, scope), hint)
    if ('found' in tried) return { scope, value: tried.found }
    if (tried.several) return c.fail(tried.refused)
    first ??= tried.refused
    refusals.push({ scope, refused: tried.refused })
  }
  const hits: Array<{ scope: Scope; value: T }> = []
  for (const scope of allScopes(c.doc)) {
    if (where.some((one) => one.diagramId === scope.diagramId)) continue
    const tried = asked(c, (quiet) => look.read(quiet, scope), hint)
    if ('found' in tried) hits.push({ scope, value: tried.found })
    else refusals.push({ scope, refused: tried.refused })
  }
  if (hits.length === 1) {
    look.found?.(hits[0].scope)
    return hits[0]
  }
  if (hits.length > 1) {
    return c.fail(
      `"${field}" is in ${hits.length} diagrams of this document (${listed(hits.map((hit) => (hit.scope.diagramId === null ? 'the main diagram' : hit.scope.where)), 6)}), and nothing says which is meant. ` +
        `Write it with its diagram: ${hits.slice(0, 3).map((hit) => look.written(hit.scope)).join(', or ')}.`,
    )
  }
  // A hop written by its two shapes that is in no diagram. The first diagram tried knows one end of it at
  // the most, and its hint ("to mean that one, write …") would show a way of writing that is refused in turn.
  // So the sentence is made from where both ends are: the diagram that has both says what is there; two
  // diagrams say that no connector joins them; one end that is nowhere is said where the other one is.
  const { ends } = look
  if (ends && typeof ends.from === 'string' && typeof ends.to === 'string') {
    const names = { from: ends.from, to: ends.to }
    const has = (scope: Scope, reference: string): boolean => matchShapes(scope.content, reference).length > 0
    const both = refusals.find(({ scope }) => has(scope, names.from) && has(scope, names.to))
    const from = refusals.find(({ scope }) => has(scope, names.from))
    const to = refusals.find(({ scope }) => has(scope, names.to))
    const there = both ?? (from && to ? undefined : (from ?? to))
    if (!both && from && to) return c.fail(acrossDiagrams(c, field, names, from.scope, to.scope))
    if (there && there !== refusals[0]) {
      const said = both ? 'both shapes are' : `${show(there === from ? names.from : names.to)} is`
      return c.fail(`"${field}": ${said} ${insideWords(there.scope)}, and there ${there.refused}${look.form ? ` ${look.form}` : ''}`)
    }
  }
  const refused = first ?? `"${field}" is not in any diagram of this document.`
  return c.fail(look.form && !refused.includes('to mean that one, write') ? `${refused} ${look.form}` : refused)
}

/**
 * What a `setScenario` found in a diagram nobody named, said once the scenario is read:
 * `Step 9 is inside "Inside CI pipeline" (g1).`, `Steps 9, 10 and 11 are inside "Inside CI pipeline" (g1).`
 */
class Inside {
  private readonly steps = new Map<ID | null, { scope: Scope; numbers: number[] }>()
  private readonly rest: string[] = []

  /** A hop of step `number` (1 for the first). */
  step(number: number, scope: Scope): void {
    const entry = this.steps.get(scope.diagramId) ?? { scope, numbers: [] }
    if (!entry.numbers.includes(number)) entry.numbers.push(number)
    this.steps.set(scope.diagramId, entry)
  }

  /** Anything else: a start's shape, what a change is about, what a caption points at. */
  other(field: string, reference: unknown, scope: Scope): void {
    const line = `"${field}" ${show(reference)} is ${insideWords(scope)}.`
    if (!this.rest.includes(line)) this.rest.push(line)
  }

  say(): string[] {
    const lines: string[] = []
    for (const { scope, numbers } of this.steps.values()) {
      const list = numbers.length <= MOST_IDS_SHOWN ? numbers.join(', ').replace(/, (?=[^,]*$)/, ' and ') : `${numbers.slice(0, MOST_IDS_SHOWN).join(', ')} and ${numbers.length - MOST_IDS_SHOWN} more`
      lines.push(numbers.length === 1 ? `Step ${list} is ${insideWords(scope)}.` : `Steps ${list} are ${insideWords(scope)}.`)
    }
    return [...lines, ...this.rest]
  }
}

function nodeRef(scope: Scope, node: NodeItem): NodeRef {
  return scope.diagramId === null ? { node: node.id } : { node: node.id, diagram: scope.diagramId }
}

function edgeRef(scope: Scope, edge: EdgeItem): EdgeRef {
  return scope.diagramId === null ? { edge: edge.id } : { edge: edge.id, diagram: scope.diagramId }
}

/** The fields of an entry of a list of the operation in hand (`Fields.entry`), by its path: `steps[0]`. */
const entryOf = (c: Context, raw: Record<string, unknown>, path: string): Fields => c.whole?.entry(raw, path, c.fail) ?? new Fields(raw, c.fail, `${path}.`)

/** A shape of a scenario: its id or label, or the stored form `{ node, diagram }`, looked for in `where` and then wherever it is. */
function readNodeRef(c: Context, value: unknown, field: string, where: Places, inside: Inside): NodeRef {
  let own: Scope | undefined
  let reference = value
  let at = field
  if (isRecord(value)) {
    const f = entryOf(c, value, field)
    own = ownScope(c, f)
    reference = f.peek('node')
    at = `${field}.node`
    f.finish()
  }
  const { scope, value: node } = lookUp(c, placesOf(own, ...where), at, {
    read: (quiet, place) => resolveShape(quiet, place, reference, at),
    written: (place) => shown({ node: reference, diagram: place.diagramId ?? 'root' }),
    found: (place) => inside.other(at, reference, place),
  })
  return nodeRef(scope, node)
}

/** What a look of a step holds, in the words of a refusal. */
const LOOK_SAYS = 'a name ("label"), a state ("state": "closed"), a fill colour ("style": { "fill": "#8a8f98" }) or several of them, or "asDrawn": true alone'

/**
 * One look of a step, as a file holds it: the shape that it is of, then its name, its state, its fill colour or
 * several of them, or "asDrawn" alone. The name and the fill are read as a shape's own are, and nothing is
 * mended: a name that the cleaning of a label would change is refused, so that the drawing holds at once what
 * its file keeps. The state is read as the state of a shape is (`readState`): kept on one line, and said where
 * it is kept as another text than the one sent. Null takes the state off the look: the look then says nothing
 * of the state. "forThisStep" is a flag beside a name, a state or a colour: true says it, false and null are
 * taken as left out.
 */
function readLook(c: Context, written: unknown, field: string, where: Places, inside: Inside): StepLook {
  if (!isRecord(written)) return c.fail(`"${field}" must be a look: an object that names its shape under "node" and says ${LOOK_SAYS}, not ${show(written)}.`)
  const f = entryOf(c, written, field)
  const [node, diagram] = [f.peek('node'), f.peek('diagram')]
  const ref = readNodeRef(c, diagram === undefined ? { node } : { node, diagram }, field, where, inside)
  const label = f.text('label', { max: LABEL_MAX })
  if (label !== undefined && cleanText(label, 'label') !== label) c.fail(`"${field}.label" holds a character that a name does not keep (a control character, or a line end that is not a line feed). Send the name without it.`)
  if (label !== undefined && emptyName(label)) c.fail(`"${field}.label" is empty: a look says a name of at least one letter, or no name. Leave "label" out to keep the name that the shape has.`)
  const noState = f.isNull('state')
  const state = readState(c, f, 'leave "state" out to keep the state that the shape has')
  const fill = f.inside('style', (style) => {
    const read = style.color('fill', { names: PALETTE })
    style.finish()
    return read
  })
  const drawn = f.wrote('asDrawn')
  const once = f.isNull('forThisStep') ? false : f.boolean('forThisStep') === true
  f.finish()
  if (drawn && written.asDrawn !== true) c.fail(`"${field}.asDrawn" must be true (the shape is drawn as the drawing has it again from this step on), not ${show(written.asDrawn)}. Leave it out of a look that says a name, a state or a colour.`)
  if (drawn && (f.wrote('label') || f.wrote('state') || f.wrote('style'))) c.fail(`"${field}" says "asDrawn" and a name, a state or a colour: "asDrawn": true stands alone. Send one or the other.`)
  if (drawn && once) c.fail(`"${field}" says "asDrawn" and "forThisStep": "asDrawn": true stands alone. Leave "forThisStep" out.`)
  const look = lookWritten({ ...ref, ...(label === undefined ? {} : { label }), ...(state === undefined ? {} : { state }), ...(fill === undefined ? {} : { style: { fill } }), ...(drawn ? { asDrawn: true } : {}), ...(once ? { forThisStep: true } : {}) })
  if (look === undefined && noState) c.fail(`"${field}" says nothing: "state": null takes the state off this look, and the look says nothing else. Leave the look out of the list, or send "asDrawn": true alone to show the shape as drawn again from this step on.`)
  return look ?? c.fail(`"${field}" says nothing: give ${LOOK_SAYS}.`)
}

const ARROW = /^(.+?)\s*(?:->|=>|→)\s*(.+)$/

const HOP_FORM = 'A hop is written "From -> To" (the two shapes by label or id), a connector\'s id or label, or { "from": …, "to": …, "diagram": … } for one inside a shape\'s own diagram.'

/**
 * One hop of a step: `"A -> B"`, a connector id or label, `{ from, to }`, `{ connector }` or the stored `{ edge }`.
 * `bare`: the step was written as the hop's text alone, so a refusal shows the whole step as it must be written
 * (`{ "hop": { "from": …, "to": …, "diagram": … } }`): the hop's own fields are not fields of a step.
 */
function readHop(c: Context, value: unknown, field: string, where: Places, found: (scope: Scope) => void, bare = false): StepHop {
  let own: Scope | undefined
  let read: (quiet: Context, place: Scope) => EdgeItem
  let naming: Record<string, unknown>
  let back: boolean | undefined
  let label: string | undefined
  let ends: LookUp<EdgeItem>['ends']
  if (typeof value === 'string') {
    const arrow = ARROW.exec(value.trim())
    naming = arrow ? { from: arrow[1].trim(), to: arrow[2].trim() } : { connector: value }
    if (arrow) ends = { from: arrow[1].trim(), to: arrow[2].trim() }
    read = (quiet, place) => {
      // A connector's own id or label first: a label may well hold an arrow.
      const named = Object.hasOwn(place.content.edges, value) || Object.values(place.content.edges).some((e) => e.label.trim() !== '' && normal(e.label) === normal(value))
      return arrow && !named ? resolveConnector(quiet, place, { from: arrow[1].trim(), to: arrow[2].trim() }, field) : resolveConnector(quiet, place, value, field)
    }
  } else if (isRecord(value)) {
    const f = entryOf(c, value, field)
    own = ownScope(c, f)
    const forms = ['edge', 'connector', 'from'].filter((key) => f.wrote(key))
    if (forms.length !== 1 || f.wrote('from') !== f.wrote('to')) {
      c.fail(`"${field}" names its connector one way: "connector" (an id, a label or { "from", "to" }), or "from" and "to" (the shapes it joins), or "edge" (its id), not ${show(value)}.`)
    }
    if (f.wrote('edge')) {
      const edge = f.peek('edge')
      naming = { edge }
      read = (quiet, place) => resolveConnector(quiet, place, edge, `${field}.edge`)
    } else if (f.wrote('connector')) {
      const connector = f.peek('connector')
      naming = { connector }
      read = (quiet, place) => resolveConnector(quiet, place, connector, `${field}.connector`)
      if (isRecord(connector)) ends = { from: connector.from, to: connector.to }
    } else {
      const written = { from: f.peek('from'), to: f.peek('to') }
      naming = written
      ends = written
      read = (quiet, place) => resolveConnector(quiet, place, written, field)
    }
    back = f.boolean('back')
    label = f.text('label', { max: NAME_MAX, kept: 'line' })
    f.finish()
  } else {
    return c.fail(`"${field}" must be a hop: "Ticket -> Coding agent", a connector id or label, or { "from": …, "to": … }, not ${show(value)}.`)
  }
  const { scope, value: edge } = lookUp(c, placesOf(own, ...where), field, {
    read,
    written: (place) => (bare ? shown({ hop: { ...naming, diagram: place.diagramId ?? 'root' } }) : shown({ ...naming, diagram: place.diagramId ?? 'root' })),
    found,
    form: HOP_FORM,
    ends,
  })
  const hop: StepHop = edgeRef(scope, edge)
  if (back) hop.back = true
  if (label !== undefined && label.trim() !== '') hop.label = label
  return hop
}

/** How an entry of the lights of a step is written, in the words of a refusal. */
const LIGHT_FORM =
  'an object that names ONE thing: a shape under "node" (its id or what is written on it), or a connector under "connector" (its id, its label, "A -> B" or { "from": …, "to": … }) or under "edge" (its id), like { "node": "Controller" } or { "connector": "Controller -> Account A" }'

/**
 * The context that the connector of a light is read in: a refusal that does not name the field begins with it.
 * A connector written by two shapes is refused as that of a hop is, and where no connector joins the two, or
 * several do, that sentence names no field: an agent that sent a hop and lights could not tell which was meant.
 */
function namingField(c: Context, field: string): Context {
  return { ...c, fail: (message) => c.fail(message.includes(`"${field}`) ? message : `"${field}": ${message}`) }
}

/**
 * One entry of the lights of a step, as a file holds it: the one shape or the one connector that it names, in
 * its diagram. The shape is found as the shape of a look is, the connector as the connector of a hop is: under
 * "connector" by the text of a hop or by its two ends, under "edge" as a hop takes it.
 */
function readLight(c: Context, written: unknown, field: string, where: Places, inside: Inside): StepLight {
  if (!isRecord(written)) return c.fail(`"${field}" must be ${LIGHT_FORM}, not ${show(written)}.`)
  const f = entryOf(c, written, field)
  const forms = ['node', 'connector', 'edge'].filter((key) => f.wrote(key))
  if (forms.length !== 1) c.fail(`"${field}" names ${forms.length === 0 ? 'nothing' : `${forms.map((key) => `"${key}"`).join(' and ')} at once`}: it must be ${LIGHT_FORM}.`)
  const [node, connector, edge, diagram] = [f.peek('node'), f.peek('connector'), f.peek('edge'), f.peek('diagram')]
  const own = ownScope(c, f)
  f.finish()
  const inDiagram = diagram === undefined ? {} : { diagram }
  if (node !== undefined) return readNodeRef(c, { node, ...inDiagram }, field, where, inside)
  const told = (under: string, reference: unknown) => (place: Scope): void => inside.other(under, reference, place)
  if (edge !== undefined) return readHop(c, { edge, ...inDiagram }, field, where, told(`${field}.edge`, edge))
  const at = `${field}.connector`
  const naming = namingField(c, at)
  if (typeof connector === 'string') return readHop(naming, connector, at, placesOf(own, ...where), told(at, connector))
  if (!isRecord(connector)) return c.fail(`"${at}" must be a connector's id, its label, "A -> B" or { "from": …, "to": … }, not ${show(connector)}.`)
  const ends = entryOf(c, connector, at)
  const [from, to] = [ends.peek('from'), ends.peek('to')]
  ends.finish()
  return readHop(naming, { from, to, ...inDiagram }, at, where, told(at, `${String(from)} -> ${String(to)}`))
}

/** The camera of a step as a file keeps it: "whole", or a pose. Nothing writes one yet; a scenario that has one is taken back as it is. */
function readShot(c: Context, f: Fields, field: string, key = 'shot'): ScenarioStep['shot'] | undefined {
  const written = f.peek(key)
  if (written === undefined || written === 'whole') return written
  const form = `"${field}.${key}" must be "whole" or a camera: { "position": [x, y, z], "target": [x, y, z] } (two different points; y is up), with "projection" and "zoom" if they differ`
  if (!isRecord(written)) return c.fail(`${form}, not ${show(written)}.`)
  const pose = f.object(key)
  if (!pose) return undefined
  const position = readTriple(c, pose, 'position')
  const target = readTriple(c, pose, 'target')
  const projection = pose.oneOf('projection', PROJECTIONS)
  const zoom = pose.number('zoom', 0.0001, WORLD)
  pose.finish()
  if (!position || !target || position.every((n, i) => n === target[i])) return c.fail(`${form}.`)
  return { position, target, projection: projection ?? 'perspective', zoom: zoom ?? 1 }
}

/** `alone`: the list is ONE step of "addStep" or "setStep" (./steps.ts): how a refusal names its field, and its number in the story. */
function readSteps(c: Context, value: unknown, scope: Scope, inside: Inside, alone?: { field: string; number: number }): ScenarioStep[] {
  if (!Array.isArray(value)) return c.fail(`"steps" must be a list of steps, like [{ "hop": "Ticket -> Coding agent", "say": "The ticket is picked up." }], not ${show(value)}.`)
  if (value.length > MAX_STEPS) c.fail(`"steps" holds ${value.length} steps; a scenario takes ${MAX_STEPS} at most. Tell a longer story as several scenarios.`)
  const taken = new Set<ID>()
  const read = value.map((raw, index): { step: Omit<ScenarioStep, 'id'>; id?: ID } => {
    const field = alone?.field ?? `steps[${index}]`
    const told = (place: Scope): void => inside.step(alone?.number ?? index + 1, place)
    if (typeof raw === 'string') return { step: { hops: [readHop(c, raw, field, [scope], told, true)], say: '' } }
    if (!isRecord(raw)) return c.fail(`"${field}" must be a step: a hop as text ("Ticket -> Coding agent"), or { "hop": …, "say": … }, not ${show(raw)}.`)
    const f = entryOf(c, raw, field)
    // The diagram the step is in: where its hops, what its caption points at and what it shows are looked for first.
    const where = placesOf(ownScope(c, f), scope)
    const one = f.peek('hop')
    const many = f.peek('hops')
    if (one !== undefined && many !== undefined) c.fail(`"${field}" has both "hop" and "hops": give one connector as "hop", or several travelled at once (a split, a join) as "hops".`)
    if (many !== undefined && !Array.isArray(many)) c.fail(`"${field}.hops" must be a list of hops, not ${show(many)}.`)
    const written: unknown[] = one !== undefined ? [one] : ((many as unknown[] | undefined) ?? [])
    if (written.length > MAX_HOPS) c.fail(`"${field}.hops" holds ${written.length} hops; a step takes ${MAX_HOPS} at most.`)
    const hops = written.map((hop, i) => readHop(c, hop, one !== undefined ? `${field}.hop` : `${field}.hops[${i}]`, where, told))
    const say = f.text('say', { max: SAY_MAX, kept: 'label' }) ?? ''
    const title = f.text('title', { max: NAME_MAX, kept: 'line' })
    const at = f.peek('at')
    const notes = f.text('notes', { max: SAY_MAX, kept: 'label' })
    const again = f.peek('startsAgain')
    if (again !== undefined && typeof again !== 'boolean') c.fail(`"${field}.startsAgain" must be true (${STARTS_AGAIN_MEANS}), or false or null to take it off, not ${show(again)}.`)
    // Of a step's lists of shapes and connectors an operation gives these. Any other is not asked for, so it is refused as a field that is not known.
    const asked = ['shows', 'looks', 'lights'] as const satisfies readonly StepRefList[]
    const lists = new Map<StepRefList, unknown>(asked.map((key) => [key, f.peek(key)]))
    const shot = readShot(c, f, field)
    const id = f.text('id')
    f.finish()
    if (hops.length === 0 && say.trim() === '') c.fail(`"${field}" has neither a hop nor anything to say: give "hop" (a connector the work travels), or "say" for a caption with nothing moving.`)
    if (id !== undefined) {
      if (!isUsableId(id)) c.fail(`"${field}.id" ${show(id)} cannot be used: an id starts with a letter and holds only letters, digits, "_", "-", "." and ":" (64 at most).`)
      if (taken.has(id)) c.fail(`"${field}.id" ${show(id)} is the id of an earlier step of this scenario: step ids are unique within a scenario. Leave "id" out to get a fresh one.`)
      taken.add(id)
    }
    const step: Omit<ScenarioStep, 'id'> = { hops, say }
    if (title !== undefined && title.trim() !== '') step.title = title
    if (at !== undefined) step.at = readNodeRef(c, at, `${field}.at`, where, inside)
    if (notes !== undefined && notes.trim() !== '') step.notes = notes
    if (again === true) step.startsAgain = true
    // A step of a whole list is held here; one laid alone where it is laid, with the connectors it keeps (./steps.ts).
    const refused = alone ? null : startsAgainRefused(step, field)
    if (refused) c.fail(refused)
    // What reads each list of shapes or connectors of a step: the list to lay, or nothing where it names none.
    const listReaders: { [K in (typeof asked)[number]]: (written: unknown) => ScenarioStep[K] | undefined } = {
      shows: (showing) => {
        if (!Array.isArray(showing)) return c.fail(`"${field}.shows" must be a list of the shapes that come onto the stage with this step (ids, or what is written on them), not ${show(showing)}.`)
        if (showing.length > MAX_SHOWS) c.fail(`"${field}.shows" holds ${showing.length} shapes; a step brings ${MAX_SHOWS} onto the stage at most.`)
        const shows: NodeRef[] = []
        showing.forEach((reference, i) => {
          const ref = readNodeRef(c, reference, `${field}.shows[${i}]`, where, inside)
          if (!shows.some((one) => one.node === ref.node && one.diagram === ref.diagram)) shows.push(ref)
        })
        return shows.length > 0 ? shows : undefined
      },
      looks: (given) => {
        if (!Array.isArray(given)) return c.fail(`"${field}.looks" must be a list of looks, like [{ "node": "Account A", "label": "A: closed", "state": "closed", "style": { "fill": "#8a8f98" } }], not ${show(given)}.`)
        if (given.length > MAX_LOOKS) c.fail(`"${field}.looks" holds ${given.length} looks; a step takes ${MAX_LOOKS} at most.`)
        const looks = given.map((look, i) => readLook(c, look, `${field}.looks[${i}]`, where, inside))
        return looks.length > 0 ? looks : undefined
      },
      lights: (given) => {
        if (!Array.isArray(given)) return c.fail(`"${field}.lights" must be a list of the shapes and connectors that take part in this step beside the work, like [{ "node": "Controller" }, { "connector": "Controller -> Account A" }], not ${show(given)}.`)
        if (given.length > MAX_LIGHTS) c.fail(`"${field}.lights" holds ${given.length} entries; a step takes ${MAX_LIGHTS} at most.`)
        const lights: StepLight[] = []
        given.forEach((entry, i) => {
          const light = readLight(c, entry, `${field}.lights[${i}]`, where, inside)
          const same = (one: StepLight): boolean => one.diagram === light.diagram && (namesShape(one) ? namesShape(light) && one.node === light.node : !namesShape(light) && one.edge === light.edge)
          if (!lights.some(same)) lights.push(light)
        })
        return lights.length > 0 ? lights : undefined
      },
    }
    const readList = <K extends (typeof asked)[number]>(key: K): void => {
      const written = lists.get(key)
      const list = written === undefined ? undefined : listReaders[key](written)
      if (list !== undefined) step[key] = list
    }
    asked.forEach((key) => readList(key))
    if (shot !== undefined) step.shot = shot
    return { step, id }
  })
  let next = 1
  return read.map(({ step, id }) => {
    let own = id
    while (own === undefined) {
      const candidate = `st${next++}`
      if (!taken.has(candidate)) own = candidate
    }
    taken.add(own)
    return { id: own, ...step }
  })
}

function readStarts(c: Context, value: unknown, scope: Scope, inside: Inside): ScenarioStart[] {
  if (!Array.isArray(value)) return c.fail(`"starts" must be a list of the work to send, like [{ "at": "Ticket", "when": 0 }], not ${show(value)}.`)
  if (value.length > MAX_STARTS) c.fail(`"starts" holds ${value.length} entries; a scenario takes ${MAX_STARTS} at most. Use "count" to send several pieces of work together, or "load": "stream".`)
  return value.map((raw, index): ScenarioStart => {
    const field = `starts[${index}]`
    if (typeof raw === 'string') return { at: readNodeRef(c, raw, field, [scope], inside), when: 0 }
    if (!isRecord(raw)) return c.fail(`"${field}" must be a shape (its id or label) or { "at": …, "when": …, "count": …, "kind": …, "label": … }, not ${show(raw)}.`)
    const f = entryOf(c, raw, field)
    const where = placesOf(ownScope(c, f), scope)
    if (!f.wrote('at')) c.fail(`"${field}.at" is required: the shape the work enters at (its id or label).`)
    const at = readNodeRef(c, f.peek('at'), `${field}.at`, where, inside)
    const when = f.number('when', 0, YEAR) ?? 0
    const count = f.integer('count', 1, MAX_WORK)
    const kind = readKind(c, f, 'kind')
    // What the piece of work is called, on one line: the name tag, the lists and the traces say it.
    const label = f.text('label', { max: START_LABEL_MAX, kept: 'line' })?.replace(/\s+/g, ' ').trim()
    f.finish()
    const start: ScenarioStart = { at, when }
    if (count !== undefined && count !== 1) start.count = count
    if (kind !== undefined && kind !== '') start.kind = kind
    if (label !== undefined && label !== '') start.label = label
    return start
  })
}

const CHANGE_EXAMPLE = '{ "shape": "Reviewer", "set": { "workers": 6 }, "say": "Six reviewers" }'

/** One change: what it is about (a shape, a connector, every shape of a concept) and the run properties that are different. */
function readChange(c: Context, raw: unknown, field: string, scope: Scope, inside: Inside): ScenarioChange {
  if (!isRecord(raw)) return c.fail(`"${field}" must be a change like ${CHANGE_EXAMPLE}, not ${show(raw)}.`)
  const f = entryOf(c, raw, field)
  const own = ownScope(c, f)
  const forms = ['shape', 'connector', 'concept', 'target'].filter((key) => f.wrote(key))
  if (forms.length !== 1) c.fail(`"${field}" says what it changes one way: "shape" (an id or label), "connector" (an id, a label or { "from", "to" }) or "concept" (every shape of that concept), like ${CHANGE_EXAMPLE}.`)
  const shapeAt = (reference: unknown, at: string, where: Places, key: string): NodeRef => {
    const { scope: place, value: node } = lookUp(c, where, at, {
      read: (quiet, each) => resolveShape(quiet, each, reference, at),
      written: (each) => shown({ [key]: reference, diagram: each.diagramId ?? 'root' }).replace(/ }$/, ', "set": … }'),
      found: (each) => inside.other(at, reference, each),
    })
    return nodeRef(place, node)
  }
  const connectorAt = (reference: unknown, at: string, where: Places, key: string): EdgeRef => {
    const { scope: place, value: edge } = lookUp(c, where, at, {
      read: (quiet, each) => resolveConnector(quiet, each, reference, at),
      written: (each) => shown({ [key]: reference, diagram: each.diagramId ?? 'root' }).replace(/ }$/, ', "set": … }'),
      found: (each) => inside.other(at, isRecord(reference) ? `${String(reference.from)} -> ${String(reference.to)}` : reference, each),
    })
    return edgeRef(place, edge)
  }
  let target: ScenarioChange['target']
  if (f.wrote('target')) {
    const written = f.object('target')
    if (!written) return c.fail(`"${field}.target" must be { "node": … }, { "edge": … } or { "concept": … }.`)
    const where = placesOf(ownScope(c, written), own, scope)
    const kinds = ['node', 'edge', 'concept'].filter((key) => written.wrote(key))
    if (kinds.length !== 1) c.fail(`"${field}.target" must be { "node": … }, { "edge": … } or { "concept": … }: exactly one of the three.`)
    if (written.wrote('node')) target = shapeAt(written.peek('node'), `${field}.target.node`, where, 'shape')
    else if (written.wrote('edge')) target = connectorAt(written.peek('edge'), `${field}.target.edge`, where, 'connector')
    else target = { concept: findConcept(c.fail, written.requiredText('concept', 'a concept id from the catalogue')).id }
    written.finish()
  } else if (f.wrote('shape')) target = shapeAt(f.peek('shape'), `${field}.shape`, placesOf(own, scope), 'shape')
  else if (f.wrote('connector')) target = connectorAt(f.peek('connector'), `${field}.connector`, placesOf(own, scope), 'connector')
  else target = { concept: findConcept(c.fail, f.requiredText('concept', 'a concept id from the catalogue')).id }
  f.holds('set', (run) => ('edge' in target ? readEdgeFactory(c, run, false) : readNodeFactory(c, run, false)))
  const fields = f.object('set')
  if (!fields) {
    // A run property that was sent beside "set" is named with its place before "set" is asked for.
    for (const key of ['from', 'until', 'say']) f.peek(key)
    f.finish()
    return c.fail(`"${field}.set" is required: the run properties that are different, like { "workers": 6 }.`)
  }
  const set = 'edge' in target ? readEdgeFactory(c, fields, false) : readNodeFactory(c, fields, false)
  if (!set || Object.keys(set).length === 0) c.fail(`"${field}.set" changes nothing: give at least one run property, like { "workers": 6 }.`)
  if ('edge' in target) {
    // A share above 1 is a weight: held against what the connector is in the scenario (the role the change sets, else what it is on the drawing).
    const content = target.diagram === undefined ? c.doc : c.doc.diagrams?.[target.diagram]
    if (content && Object.hasOwn(content.edges, target.edge)) shareFits(c, content, content.edges[target.edge], set?.share, set?.role, fields.path('share'))
  }
  const from = f.number('from', 0, YEAR)
  const until = f.number('until', 0, YEAR)
  const say = f.text('say', { max: SAY_MAX, kept: 'label' })
  f.finish()
  if (from !== undefined && until !== undefined && until <= from) c.fail(`"${field}": "until" (${until}) must be later than "from" (${from}); both are seconds after the start of the run.`)
  const change: ScenarioChange = { target, set: set as ScenarioChange['set'] }
  if (from !== undefined) change.from = from
  if (until !== undefined) change.until = until
  if (say !== undefined && say.trim() !== '') change.say = say
  return change
}

function readChanges(c: Context, value: unknown, scope: Scope, inside: Inside): ScenarioChange[] {
  if (!Array.isArray(value)) return c.fail(`"changes" must be a list of what is different in this scenario, like [${CHANGE_EXAMPLE}], not ${show(value)}.`)
  if (value.length > MAX_CHANGES) c.fail(`"changes" holds ${value.length} changes; a scenario takes ${MAX_CHANGES} at most.`)
  return value.map((raw, index) => readChange(c, raw, `changes[${index}]`, scope, inside))
}

function readExpects(c: Context, value: unknown, scope: Scope, inside: Inside): ScenarioCheck[] {
  const example = '{ "measure": "leadTime", "is": "under", "value": 3600, "say": "Done within the hour" }'
  if (!Array.isArray(value)) return c.fail(`"expects" must be a list of what should be true at the end of a run, like [${example}], not ${show(value)}.`)
  if (value.length > MAX_EXPECTS) c.fail(`"expects" holds ${value.length} checks; a scenario takes ${MAX_EXPECTS} at most.`)
  return value.map((raw, index): ScenarioCheck => {
    const field = `expects[${index}]`
    if (!isRecord(raw)) return c.fail(`"${field}" must be a check like ${example}, not ${show(raw)}.`)
    const f = entryOf(c, raw, field)
    const where = placesOf(ownScope(c, f), scope)
    const measure = f.oneOf('measure', MEASURE_IDS)
    const is = f.oneOf('is', ['under', 'over'] as const)
    const amount = f.number('value', 0, 1e12)
    const at = f.peek('at')
    const say = f.text('say', { max: SAY_MAX, kept: 'label' })
    f.finish()
    if (measure === undefined || is === undefined || amount === undefined) {
      return c.fail(`"${field}" needs "measure", "is" ("under" or "over") and "value", like ${example}. Times are in seconds, money in dollars, a share is 0 to 1.`)
    }
    const check: ScenarioCheck = { measure, is, value: amount }
    if (at !== undefined) check.at = readNodeRef(c, at, `${field}.at`, where, inside)
    if (say !== undefined && say.trim() !== '') check.say = say
    return check
  })
}

/* ---- how much the scenarios of a document hold in all */

/**
 * The hops, the looks and the lights of every step and the starts of every scenario, as the validator counts them before it
 * reads a file (`checkFactoryTotals`), and the letters of the names that the looks say (`lookNames`).
 */
function scenarioTotals(scenarios: readonly Scenario[]): { hops: number; starts: number; looks: number; lights: number; lookNames: number } {
  let hops = 0
  let starts = 0
  let looks = 0
  let lights = 0
  let lookNames = 0
  for (const scenario of scenarios) {
    if (Array.isArray(scenario?.starts)) starts += scenario.starts.length
    if (!Array.isArray(scenario?.steps)) continue
    for (const step of scenario.steps) {
      if (Array.isArray(step?.hops)) hops += step.hops.length
      if (Array.isArray(step?.lights)) lights += step.lights.length
      if (!Array.isArray(step?.looks)) continue
      looks += step.looks.length
      for (const look of step.looks) if (typeof look?.label === 'string') lookNames += look.label.length
    }
  }
  return { hops, starts, looks, lights, lookNames }
}

/**
 * The sentence that refuses what an operation wrote into `scenario` where the document would then hold more than
 * its file may, or null. `wrote` is the field that brought its steps (null where none did), `starts` whether its
 * starts were written, `lookNamesWere` the letters of the names of its looks before the operation.
 */
function pastTotals(own: readonly Scenario[], scenario: Scenario, wrote: 'steps' | 'addStep' | 'setStep' | null, starts: boolean, lookNamesWere: number): string | null {
  const all = scenarioTotals(own)
  const mine = scenarioTotals([scenario])
  if (wrote !== null && all.hops > MAX_HOPS_IN_ALL) {
    return (
      `"${wrote}" would bring the scenarios of this document to ${counted(all.hops)} hops in all (${counted(mine.hops)} of them in ${nameScenario(scenario)}); a document holds ${counted(MAX_HOPS_IN_ALL)} at most, ` +
      'or its file could not be opened again. Tell the story in fewer hops, or remove a scenario first ({ "op": "removeScenario", "scenario": … }).'
    )
  }
  if (wrote !== null && all.looks > MAX_LOOKS_IN_ALL) {
    return (
      `"${wrote}" would bring the scenarios of this document to ${counted(all.looks)} looks of shapes in all (${counted(mine.looks)} of them in ${nameScenario(scenario)}); a document holds ${counted(MAX_LOOKS_IN_ALL)} at most, ` +
      'or its file could not be opened again. Give fewer looks, or remove a scenario first ({ "op": "removeScenario", "scenario": … }).'
    )
  }
  if (wrote !== null && all.lights > MAX_LIGHTS_IN_ALL) {
    return (
      `"${wrote}" would bring the scenarios of this document to ${counted(all.lights)} entries of "lights" in all (${counted(mine.lights)} of them in ${nameScenario(scenario)}); a document holds ${counted(MAX_LIGHTS_IN_ALL)} at most, ` +
      'or its file could not be opened again. Name fewer under "lights", or remove a scenario first ({ "op": "removeScenario", "scenario": … }).'
    )
  }
  // Only this scenario is written here: the letters are held against an operation that brings more of them.
  if (wrote !== null && all.lookNames > MAX_LOOK_NAMES_IN_ALL && mine.lookNames > lookNamesWere) {
    return (
      `"${wrote}" would bring the names of the looks of shapes in this document to ${counted(all.lookNames)} characters in all (${counted(mine.lookNames)} of them in ${nameScenario(scenario)}); ` +
      `a document holds ${counted(MAX_LOOK_NAMES_IN_ALL)} at most. Give shorter names or fewer looks, or remove a scenario first ({ "op": "removeScenario", "scenario": … }).`
    )
  }
  if (starts && all.starts > MAX_STARTS_IN_ALL) {
    return (
      `"starts" would bring the scenarios of this document to ${counted(all.starts)} starts in all (${counted(mine.starts)} of them in ${nameScenario(scenario)}); a document holds ${counted(MAX_STARTS_IN_ALL)} at most, ` +
      'or its file could not be opened again. Send several pieces of work together with "count", or use "load": "stream"; or remove a scenario first.'
    )
  }
  return null
}

/* ---- what-ifs */

const WHAT_IF_EXAMPLE = '{ "name": "A second reviewer", "changes": [{ "shape": "Reviewer", "set": { "workers": 2 } }] }'

/** What is in force where a ready-made change is put: the scenario as the operation leaves it, and the what-if as far as it is written. */
interface InForceThere {
  scenario: Scenario
  whatIf: WhatIf | null
}

const IN_FORCE = 'A ready-made change is worked out from the numbers in force where it is put: the changes before it in its what-if, else the scenario\'s own "changes", else what is drawn.'

/**
 * The changes a ready-made change makes where it is put, from the number in force there (10.6, rule 7: the
 * what-if's, else the scenario's own change, else what is drawn), as the card's "+" makes them in that scenario:
 * "Twice the work" halves the gap a source has there and leaves alone one the scenario has stopped; "A second
 * reviewer" is one more than the scenario has. `expand` of Simulate's pure half is the one that knows them.
 * With `at`: a row for that shape, else the part of a row for the whole factory that is at it, else "Skip it"
 * where the card offers it.
 */
function readyMade(preset: string, graph: FactoryGraph, at: NodeRef | undefined, there: InForceThere): ScenarioChange[] {
  if (!at) return expand(preset, graph, [], there)
  const here = (changes: readonly ScenarioChange[]): ScenarioChange[] => changes.filter(({ target }) => 'node' in target && target.node === at.node && target.diagram === at.diagram)
  const forIt = here(expand(preset, graph, [at], there))
  if (forIt.length > 0) return forIt
  const whole = FACTORY_PRESETS.find((row) => row.id === preset) ?? FACTORY_PRESETS.find((row) => normal(row.name) === normal(preset))
  const part = whole ? here(expand(whole.id, graph, [], there)) : []
  if (part.length > 0 || normal(preset) !== 'skip it') return part
  // "Skip it" at a shape no row is for (one worked by an agent): the same set whatever is in force (rule 9),
  // so it is taken as the drawing gives it, unless every number of it is in force there already.
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
  return here(expandPreset(preset, graph, at.node)).filter((change) => Object.entries(change.set).some(([field, value]) => !same(inForce(graph, there.scenario, there.whatIf, at, field)?.value, value)))
}

/**
 * A ready-made change, written out into the changes it makes where it is put (10.6), with the name it goes by.
 * One that fits nothing on the drawing is refused with the reason its own row gives ("This diagram has no
 * reviewer."), and with the ones that would have been taken. One that fits the drawing and changes nothing
 * where it is put is taken, with `unfit` for the answer to say: nothing is written
 * for it, since by the numbers in force there is nothing to change; only "Twice the work" where the scenario
 * lists its work is written all the same, as it will hold once the scenario is a stream.
 */
function readPreset(
  c: Context,
  raw: Record<string, unknown>,
  field: string,
  scope: Scope,
  graph: FactoryGraph,
  inside: Inside,
  there: InForceThere,
): { changes: ScenarioChange[]; name: string; unfit?: string } {
  const f = entryOf(c, raw, field)
  const preset = f.requiredText('preset', 'the name of a ready-made change, like "A second reviewer"', { max: 80 }).replace(/\s+/g, ' ').trim()
  const where = placesOf(ownScope(c, f), scope)
  const reference = f.peek('at')
  const at = reference === undefined ? undefined : readNodeRef(c, reference, `${field}.at`, where, inside)
  f.finish()
  // The row it is, for the name it goes by: one for the shape named, else one for the whole factory.
  const row = offerOf(preset, graph, at ? [at] : [])
  const name = row?.preset.name ?? preset
  const changes = readyMade(preset, graph, at, there)
  if (changes.length > 0) return { changes: structuredClone(changes), name }
  const named = (offer: { preset: { id: string; name: string } }): boolean => offer.preset.id === preset || normal(offer.preset.name) === normal(preset)
  if (expandPreset(preset, graph, at?.node).length > 0) {
    // As drawn it would change something: it is the numbers in force where it is put that leave it nothing.
    const why = (at ? offersFor(graph, [at], there).find(named)?.unfit : offerOf(preset, graph, [], there)?.unfit) ?? 'It would change nothing here.'
    // No source sends in a scenario that only lists its work, so a change of what the sources send changes
    // nothing there (10.6). It is written as it holds once the scenario is a stream.
    const asStream = !at && there.scenario.load !== 'stream' ? readyMade(preset, graph, undefined, { ...there, scenario: { ...there.scenario, load: 'stream' } }) : []
    if (asStream.length > 0) return { changes: structuredClone(asStream), name, unfit: `${why} In an operation that is "starts" with a larger "count", or "load": "stream".` }
    return { changes: [], name, unfit: `${why} Nothing is written for it. ${IN_FORCE}` }
  }

  const said = `"${field}.preset" ${show(preset)}`
  const others =
    `Ready-made changes for the whole factory: ${PRESET_NAMES.map((name) => `"${name}"`).join(', ')}; for one shape, "Skip it" with "at": the shape to skip. ` +
    `Or write the change out, like ${CHANGE_EXAMPLE}.`
  if (!at) {
    if (row?.unfit) return c.fail(`${said} changes nothing on this drawing: ${row.unfit} ${others}`)
    if (row) return c.fail(`${said} gave no changes on this drawing. ${others}`)
    if (normal(preset) === 'skip it') return c.fail(`${said} needs "at": the shape to skip, like { "preset": "Skip it", "at": "Reviewer" }. ${others}`)
    return c.fail(`${said} is not a ready-made change. ${others}`)
  }
  // For one shape: the rows that are for it, so that the refusal says what would have been taken there.
  const content = at.diagram === undefined ? c.doc : c.doc.diagrams?.[at.diagram]
  const shape = content && Object.hasOwn(content.nodes, at.node) ? nameShape(content.nodes[at.node]) : show(reference)
  const rows = offersFor(graph, [at])
  const fitting = [...new Set(rows.filter((offer) => !offer.unfit).map((offer) => `"${offer.preset.name}"`))]
  const forIt = fitting.length > 0 ? ` Ready-made changes for ${shape}: ${listed(fitting, 10)}.` : ` There is no ready-made change for ${shape}.`
  const here = rows.find(named)
  if (here?.unfit) return c.fail(`${said} changes nothing at ${shape}: ${here.unfit}${forIt} ${others}`)
  if (row && !here) return c.fail(`${said} changes nothing at ${shape}: it is a change for the whole factory, and no part of it is at this shape.${forIt} ${others}`)
  return c.fail(`${said} is not a ready-made change for ${shape}.${forIt} ${others}`)
}

/**
 * The what-ifs of a scenario as an op wrote them: the whole list. One whose name stays keeps the id it had (so
 * what a tab has on its stage is still there), one that brings an `id` keeps that, a new one gets a fresh id.
 */
function readWhatIfs(c: Context, value: unknown, scope: Scope, had: readonly WhatIf[], inside: Inside, asLeft: Scenario, moot: Array<{ field: string; name: string; unfit: string }>): WhatIf[] {
  if (!Array.isArray(value)) return c.fail(`"whatIfs" must be a list of named sets of changes to try, like [${WHAT_IF_EXAMPLE}], not ${show(value)}.`)
  if (value.length > MAX_WHAT_IFS) c.fail(`"whatIfs" holds ${value.length} what-ifs; a scenario takes ${MAX_WHAT_IFS} at most.`)
  const there: WhatIfThere = { scope, inside, asLeft, moot }
  const names: string[] = []
  const ids = new Set<ID>()
  const read = value.map((raw, index): { whatIf: WhatIf; id?: ID } => {
    const field = `whatIfs[${index}]`
    const one = readWhatIf(c, raw, field, there, {
      named: (name) => {
        const twin = names.findIndex((other) => normal(other) === normal(name))
        if (twin >= 0) c.fail(`"${field}.name" ${show(name)} is also the name of whatIfs[${twin}]: the what-ifs of a scenario have different names, so that one can be named by its name.`)
        names.push(name)
      },
    })
    if (one.id !== undefined) {
      if (ids.has(one.id)) c.fail(`"${field}.id" ${show(one.id)} is the id of an earlier what-if of this scenario. Leave "id" out to keep the id of the what-if of that name, or to get a fresh one.`)
      ids.add(one.id)
    }
    const whatIf = createWhatIf({ name: one.name, changes: one.changes })
    if (one.about !== undefined) whatIf.about = one.about
    return { whatIf, id: one.id }
  })
  return read.map(({ whatIf, id }) => {
    // The id it brought, else the id of the what-if that had this name, else a new one.
    const before = id !== undefined ? had.find((one) => one.id === id) : had.find((one) => normal(one.name) === normal(whatIf.name) && !ids.has(one.id))
    let own = id ?? before?.id
    if (own === undefined) {
      do own = c.ids.make('w')
      while (ids.has(own))
    }
    ids.add(own)
    c.ids.claim(own)
    // The what-if it was keeps the thing to try that made it and who made it (`WhatIf.play` stays when a number
    // of it is changed afterwards): a list given anew "with the ones it has" loses neither.
    const kept: WhatIf = { ...whatIf, id: own }
    if (before?.play !== undefined) kept.play = before.play
    if (before?.by !== undefined) kept.by = before.by
    return kept
  })
}

/** Where a what-if is read: the diagram the operation is in, what it found in diagrams nobody named, the scenario as the operation leaves it, and what to say afterwards. */
interface WhatIfThere {
  scope: Scope
  inside: Inside
  asLeft: Scenario
  moot: Array<{ field: string; name: string; unfit: string }>
  /** The factory as the batch has drawn it so far, read once, and only when a ready-made change asks. */
  graph?: FactoryGraph
}

/**
 * One what-if as an operation wrote it, at `field` ("whatIfs[2]", "addWhatIf"): its name (a ready-made change
 * brings one: 10.6, rule 5), why, the id it asks to keep, and its changes written out. `named`: called with the
 * name as soon as it is read, for what the list checks of it. `play`: it may say the thing to try that made it,
 * and goes by that thing's name when it has none of its own.
 */
function readWhatIf(
  c: Context,
  raw: unknown,
  field: string,
  there: WhatIfThere,
  opts: { named?: (name: string) => void; play?: boolean } = {},
): { name: string; about?: string; play?: string; id?: ID; changes: ScenarioChange[] } {
  if (!isRecord(raw)) return c.fail(`"${field}" must be a what-if like ${WHAT_IF_EXAMPLE}, not ${show(raw)}.`)
  const f = entryOf(c, raw, field)
  const written = f.peek('changes')
  if (!Array.isArray(written)) {
    return c.fail(`"${field}.changes" is required: the list of changes to try (it may be empty), each a change like ${CHANGE_EXAMPLE} or a ready-made one like { "preset": "A second reviewer" }.`)
  }
  const changes: ScenarioChange[] = []
  let brought: string | undefined
  written.forEach((entry, i) => {
    const at = `${field}.changes[${i}]`
    if (isRecord(entry) && Object.hasOwn(entry, 'preset')) {
      there.graph ??= factoryAsItStands(c.doc)
      // From the numbers in force there (10.6, rule 7): the what-if's as far as it is written, else the scenario's own, else what is drawn.
      const made = readPreset(c, entry, at, there.scope, there.graph, there.inside, { scenario: there.asLeft, whatIf: changes.length > 0 ? { id: '', name: '', changes } : null })
      changes.push(...made.changes)
      if (i === 0) brought = made.name
      // It fits the drawing and changes nothing where it is put: said once the scenario has its name.
      if (made.unfit !== undefined) there.moot.push({ field: at, name: made.name, unfit: made.unfit })
    } else {
      const change = readChange(c, entry, at, there.scope, there.inside)
      // A what-if holds for the whole run (3.1): a moment written in it would be kept and never read.
      if (change.from !== undefined || change.until !== undefined) c.warn(`"${at}": "from" and "until" are not read in a what-if, which holds for the whole run. For a change at a moment, use the scenario's own "changes".`)
      changes.push(change)
    }
  })
  if (changes.length > MAX_WHAT_IF_CHANGES) c.fail(`"${field}.changes" comes to ${changes.length} changes; a what-if takes ${MAX_WHAT_IF_CHANGES} at most.`)
  // The thing to try that made it: an id as a file keeps one, also one this build's playbook does not have.
  const play = opts.play ? f.text('play', { max: 80 }) : undefined
  if (play !== undefined && !isUsableId(play)) c.fail(`"${field}.play" ${show(play)} cannot be used: it is the id of the thing to try that made the what-if, as the text of a run gives it (like "oneMore"). Leave it out for a what-if of your own.`)
  const known = play === undefined ? undefined : PLAYS.find((one) => one.id === play)
  // A ready-made what-if brings its name (10.6, rule 5); one made by a thing to try goes by that thing's name.
  const name = (f.text('name', { max: WHAT_IF_NAME_MAX, kept: 'name' }) ?? known?.name ?? brought ?? '').replace(/\s+/g, ' ').trim()
  if (name === '' || name.length > WHAT_IF_NAME_MAX) c.fail(`"${field}.name" is required: what the what-if is called, 1 to ${WHAT_IF_NAME_MAX} characters, like "A second reviewer".`)
  opts.named?.(name)
  const about = f.text('about', { max: SAY_MAX, kept: 'label' })
  const id = f.text('id')
  f.finish()
  if (id !== undefined && !isUsableId(id)) c.fail(`"${field}.id" ${show(id)} cannot be used: an id starts with a letter and holds only letters, digits, "_", "-", "." and ":" (64 at most).`)
  // A playbook that is there and does not have it: the what-if is kept as written, and the answer says where it will stand.
  if (play !== undefined && !known && PLAYS.length > 0) {
    c.warn(`"${field}.play" ${show(play)} is not a thing to try of this build's playbook${didYouMean(play, PLAYS.map((one) => one.id))}: the what-if is kept, and the tab Bottleneck lists it under "Other what-ifs".`)
  }
  const one: { name: string; about?: string; play?: string; id?: ID; changes: ScenarioChange[] } = { name, changes }
  if (about !== undefined && about.trim() !== '') one.about = about
  if (play !== undefined) one.play = play
  if (id !== undefined) one.id = id
  return one
}

/** What a what-if says of itself, beside its changes: the fields that stay the what-if's when it is written as one change. */
const WHAT_IF_OWN = ['name', 'about', 'play', 'id'] as const

const ADD_WHAT_IF_EXAMPLE = '{ "name": "A second reviewer", "play": "oneMore", "changes": [{ "shape": "Reviewer", "set": { "workers": 2 } }] }'

/**
 * "addWhatIf" as it was written (ai-factory-toc.md, T8.2): a what-if whole, or ONE change with what the what-if
 * says of itself beside it, which is how the text of a run gives a thing to try
 * (`{ "preset": "Works all hours", "at": "Reviewers", "play": "allHours" }`).
 */
function readAddWhatIf(c: Context, raw: unknown, there: WhatIfThere): { name: string; about?: string; play?: string; id?: ID; changes: ScenarioChange[] } {
  if (!isRecord(raw)) return c.fail(`"addWhatIf" must be one what-if like ${ADD_WHAT_IF_EXAMPLE}, or one change with "play" beside it as the text of a run gives it, not ${show(raw)}.`)
  let whole: Record<string, unknown> = raw
  if (!Object.hasOwn(raw, 'changes') && ['preset', 'shape', 'connector', 'concept', 'target', 'set'].some((key) => Object.hasOwn(raw, key))) {
    // One change: what is the what-if's own stays beside it, the rest is the change.
    const change: Record<string, unknown> = {}
    whole = {}
    for (const [key, value] of Object.entries(raw)) {
      if ((WHAT_IF_OWN as readonly string[]).includes(key)) whole[key] = value
      else change[key] = value
    }
    whole.changes = [change]
  }
  return readWhatIf(c, whole, 'addWhatIf', there, { play: true })
}

/**
 * Puts one what-if into a scenario and leaves its others alone (ai-factory-toc.md, T8.2). The one of that id,
 * else the one of that name, is changed: its changes, and its why and the thing to try that made it where the
 * operation says them; it keeps its id, its place in the list and who made it. Any other is added last, marked
 * as made by an agent: an operation is what a program sends, and a person makes theirs in the app. A scenario
 * that is full takes no more, in the words its whole list is refused in, and nothing of it is dropped.
 */
function addWhatIf(c: Context, scenario: Scenario, one: { name: string; about?: string; play?: string; id?: ID; changes: ScenarioChange[] }): void {
  const list = Array.isArray(scenario.whatIfs) ? scenario.whatIfs : []
  const was = one.id !== undefined ? list.find((each) => each.id === one.id) : list.find((each) => normal(each.name) === normal(one.name))
  const twin = list.find((each) => each !== was && normal(each.name) === normal(one.name))
  if (twin) {
    c.fail(
      `"addWhatIf.name" ${show(one.name)} is also the name of another what-if of ${nameScenario(scenario)} (${twin.id}): the what-ifs of a scenario have different names, so that one can be named by its name. ` +
        'Leave "id" out to change the one of that name.',
    )
  }
  if (was) {
    // By its id it may be renamed; by its name it keeps the name as it is written in the scenario.
    if (one.id !== undefined) was.name = one.name
    was.changes = one.changes
    if (one.about !== undefined) was.about = one.about
    if (one.play !== undefined) was.play = one.play
    return
  }
  if (list.length >= MAX_WHAT_IFS) {
    c.fail(
      `"addWhatIf" would bring ${nameScenario(scenario)} to ${list.length + 1} what-ifs; a scenario takes ${MAX_WHAT_IFS} at most. Nothing was added and nothing was dropped: say that it is full. ` +
        `To change one it has, send "addWhatIf" with its name: ${listed(list.map((each) => quoted(each.name)), MAX_WHAT_IFS)}.`,
    )
  }
  const id = one.id ?? c.ids.make('w')
  c.ids.claim(id)
  const whatIf: WhatIf = { ...createWhatIf({ name: one.name, changes: one.changes }), id }
  if (one.about !== undefined) whatIf.about = one.about
  if (one.play !== undefined) whatIf.play = one.play
  whatIf.by = 'agent'
  scenario.whatIfs = [...list, whatIf]
}

function clockRead(f: Fields): Partial<Scenario['clock']> {
  const clock = {
    day: f.integer('day', 0, 6),
    hour: f.number('hour', 0, 24),
    lasts: f.number('lasts', 0, YEAR),
    seed: f.integer('seed', -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
  }
  f.finish()
  return clock
}

const setScenario: Handler = (c, f, scope) => {
  const reference = f.requiredText('scenario', 'the id or the name of the scenario to make or to change', { max: NAME_MAX, kept: 'name' })
  const name = f.text('name', { max: NAME_MAX, empty: false, kept: 'name' })?.replace(/\s+/g, ' ').trim()
  const about = f.text('about', { max: SAY_MAX, kept: 'label' })
  const load = f.oneOf('load', ['one', 'stream'] as const)

  let found = findScenario(c, reference)
  // Once a built-in scenario has been copied into the document (below), its id means the copy, as its name
  // does: setting "builtin:day" a second time changes that one scenario, and does not ask for another of the
  // same name.
  if (found?.builtIn) {
    const copy = findScenario(c, found.scenario.name)
    if (copy && !copy.builtIn) found = copy
  }
  const inside = new Inside()
  const starts = f.wrote('starts') ? readStarts(c, f.peek('starts') ?? [], scope, inside) : undefined
  const steps = f.wrote('steps') ? readSteps(c, f.peek('steps') ?? [], scope, inside) : undefined
  // One step added, changed or removed and one what-if taken away, as they were written (./steps.ts): carried out below, beside "addWhatIf".
  const oneAtATime = readOneAtATime(f, c.fail)
  const changes = f.wrote('changes') ? readChanges(c, f.peek('changes') ?? [], scope, inside) : undefined
  const expects = f.wrote('expects') ? readExpects(c, f.peek('expects') ?? [], scope, inside) : undefined
  const had = found && Array.isArray(found.scenario.whatIfs) ? found.scenario.whatIfs : []
  // The scenario as this operation leaves it, as far as a ready-made change reads it: how its work arrives and
  // its own changes, which are the numbers in force for its what-ifs (10.6, rule 7).
  const kept = found && !found.builtIn && Array.isArray(found.scenario.changes) ? found.scenario.changes : []
  const asLeft: Scenario = {
    id: found?.scenario.id ?? '',
    name: name ?? found?.scenario.name ?? reference,
    about: '',
    load: load ?? found?.scenario.load ?? 'one',
    starts: [],
    steps: [],
    changes: changes ?? kept,
    expects: [],
    clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
  }
  const moot: Array<{ field: string; name: string; unfit: string }> = []
  const whatIfs = f.wrote('whatIfs') ? readWhatIfs(c, f.peek('whatIfs') ?? [], scope, had, inside, asLeft, moot) : undefined
  // One what-if more, the scenario's others left alone (ai-factory-toc.md, T8.2); null is "not said".
  const written = f.peek('addWhatIf')
  const adding = written === undefined ? undefined : readAddWhatIf(c, written, { scope, inside, asLeft, moot })
  if (adding && whatIfs) c.fail('"addWhatIf" adds one what-if and leaves the others as they are, and "whatIfs" gives the whole list anew: send one of the two.')
  // ("addStep", "setStep", "removeSteps" and "removeWhatIf" are refused beside their whole lists in the same words, where they are carried out.)
  const clock = f.inside('clock', clockRead)
  const { day, hour, lasts, seed } = clock ?? {}
  const index = f.integer('index', 0, MAX_SCENARIOS - 1)
  f.finish()

  const own = ownFactory(c).scenarios
  let scenario: Scenario
  const created = !found || found.builtIn
  if (found && !found.builtIn) scenario = found.scenario
  else {
    if (own.length >= MAX_SCENARIOS) c.fail(`a document holds ${MAX_SCENARIOS} scenarios at most.`)
    // A built-in scenario is not in the document: changing one makes a copy there, as in the app.
    const from = found?.scenario
    scenario = {
      id: c.ids.make('s'),
      name: from?.name ?? reference.replace(/\s+/g, ' ').trim(),
      about: from?.about ?? '',
      load: from?.load ?? 'one',
      starts: [],
      steps: [],
      changes: [],
      expects: [],
      clock: from ? { ...from.clock } : { day: 0, hour: 9, lasts: 0, seed: 1 },
    }
    own.push(scenario)
    // A movie of the built-in scenario plays its copy from here on, as after a first edit in the app.
    if (from && c.doc.factory?.movies) c.doc.factory.movies = playingInstead(c.doc.factory.movies, from.id, scenario.id)
  }
  // A step's words as they stood, by its id: a step this operation writes is warned of where its caption or title will be cut.
  const wordsOf = (step: ScenarioStep): string => `${step.title ?? ''}\n${step.say}`
  const wordsWere = new Map(scenario.steps.map((step) => [step.id, wordsOf(step)]))
  const startedAgain = startsAgainOf(c.doc, scenario.steps)
  const looksWere = looksOf(scenario.steps)
  const lookNamesWere = scenarioTotals([scenario]).lookNames
  if (name !== undefined) scenario.name = name
  const clash = own.find((other) => other !== scenario && normal(other.name) === normal(scenario.name))
  if (clash) c.fail(`a scenario named ${show(clash.name)} already exists (${clash.id}). Scenario names are unique, so that a scenario can be named by its name.`)
  if (about !== undefined) scenario.about = about
  if (load !== undefined) scenario.load = load
  if (starts) scenario.starts = starts
  if (steps) scenario.steps = steps
  if (changes) scenario.changes = changes
  if (expects) scenario.expects = expects
  // A scenario that has no what-ifs has no list of them (`Scenario.whatIfs` is optional: 3.1).
  if (whatIfs && whatIfs.length > 0) scenario.whatIfs = whatIfs
  else if (whatIfs) delete scenario.whatIfs
  const told =
    oneAtATime &&
    layOneAtATime(scenario, oneAtATime, { doc: c.doc, fail: c.fail, copied: found?.builtIn === true, whole: { steps: steps !== undefined, whatIfs: whatIfs !== undefined }, readStep: (raw, field, number) => readSteps(c, [raw], scope, inside, { field, number })[0] })
  if (adding) addWhatIf(c, scenario, adding)
  if (clock) {
    const now = isRecord(scenario.clock) ? scenario.clock : { day: 0, hour: 9, lasts: 0, seed: 1 }
    scenario.clock = { day: day ?? now.day, hour: hour ?? now.hour, lasts: lasts ?? now.lasts, seed: seed ?? now.seed }
  }
  if (index !== undefined) {
    own.splice(own.indexOf(scenario), 1)
    own.splice(Math.min(index, own.length), 0, scenario)
  }
  // A document past these totals is refused when its file is read: an operation must not write one.
  if (steps || starts || told) {
    const wrote = steps ? 'steps' : !told ? null : oneAtATime?.addStep !== undefined ? 'addStep' : 'setStep'
    const past = pastTotals(own, scenario, wrote, starts !== undefined, lookNamesWere)
    if (past !== null) c.fail(past)
  }
  // The caption's rule is the stage's (src/factory/story/captionFit.ts): of the story as it stands now, for each step this operation wrote.
  // The warning is the stage's own sentence, which quotes the last words that a picture shows as they are drawn: their marks are written out here.
  for (const line of cutWarnings(scenario.steps, (step) => steps !== undefined || wordsWere.get(step.id) !== wordsOf(step))) c.warn(showLines(line))
  c.scenariosSet.add(scenario.id)
  // A ready-made change that fits the drawing and changes nothing in this scenario ("Twice the work" where the
  // scenario only lists its work, or has stopped every source: 10.6): the answer says so in its row's own words.
  for (const { field, name, unfit } of moot) c.warn(`"${field}": "${name}" changes nothing in ${nameScenario(scenario)}: ${unfit}`)
  // What was found in a diagram nobody named was written down with its diagram: the answer says which.
  for (const line of inside.say()) c.warn(line)
  // Camera marks of a movie whose step this operation took away are kept and not played: the answer ends with that (./movies.ts).
  const say = [told, startsAgainSaid(c.doc, scenario.steps, startedAgain), steps || told ? marksOnGoneSteps(c.doc, scenario.id) : '', steps ? statesOfStepsSaid(scenario.steps) : '', steps ? looksWentSaid(scenario.steps, looksWere) : ''].filter((sentence) => sentence).join(' ')
  return { op: 'setScenario', id: scenario.id, created, ...(say ? { say } : {}) }
}

const removeScenario: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'scenarios')
  const reference = f.requiredText('scenario', 'the id or the name of the scenario to remove', { max: NAME_MAX })
  f.finish()
  const found = findScenario(c, reference)
  const own = Array.isArray(c.doc.factory?.scenarios) ? c.doc.factory.scenarios : []
  if (!found) {
    return c.fail(
      `"scenario" ${show(reference)} is not the id or the name of a scenario of this document.${didYouMean(reference, own.flatMap((scenario) => [scenario.name, scenario.id]))} ` +
        (own.length > 0 ? `Scenarios: ${listed(own.map(nameScenario))}.` : 'It has no scenarios of its own: make one with { "op": "setScenario", "scenario": … }.'),
    )
  }
  if (found.builtIn) return c.fail(`${nameScenario(found.scenario)} is a built-in scenario: every document has it and it is not part of the document, so there is nothing to remove.`)
  own.splice(own.indexOf(found.scenario), 1)
  c.scenariosSet.delete(found.scenario.id)
  const say = moviesOfGoneScenario(c.doc, found.scenario.id)
  return { op: 'removeScenario', id: found.scenario.id, ...(say ? { say } : {}) }
}

/** The shapes and connectors of the document that a list of changes names, by id: what writing a what-if into the drawing writes to. */
function namedBy(c: Context, changes: readonly ScenarioChange[]): ID[] {
  const ids: ID[] = []
  const note = (id: ID): void => {
    if (!ids.includes(id)) ids.push(id)
  }
  const contentOf = (diagram: ID | undefined): DiagramContent | undefined => (diagram === undefined ? c.doc : c.doc.diagrams?.[diagram])
  for (const change of changes) {
    const target = change?.target
    if (!target || typeof target !== 'object') continue
    if ('node' in target) {
      if (Object.hasOwn(contentOf(target.diagram)?.nodes ?? {}, target.node)) note(target.node)
    } else if ('edge' in target) {
      if (Object.hasOwn(contentOf(target.diagram)?.edges ?? {}, target.edge)) note(target.edge)
    } else {
      for (const each of allScopes(c.doc)) for (const node of Object.values(each.content.nodes)) if (runsFrom(node).concept === target.concept) note(node.id)
    }
  }
  return ids
}

const adoptWhatIf: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'scenarios and their what-ifs')
  const reference = f.requiredText('scenario', 'the id or the name of the scenario the what-if is in', { max: NAME_MAX })
  const named = f.requiredText('whatIf', 'the id or the name of the what-if to write into the drawing', { max: NAME_MAX })
  f.finish()
  const found = findScenario(c, reference)
  const own = Array.isArray(c.doc.factory?.scenarios) ? c.doc.factory.scenarios : []
  if (!found) {
    return c.fail(
      `"scenario" ${show(reference)} is not the id or the name of a scenario of this document.${didYouMean(reference, own.flatMap((scenario) => [scenario.name, scenario.id]))} ` +
        (own.length > 0 ? `Scenarios: ${listed(own.map(nameScenario))}.` : 'It has no scenarios of its own: make one with { "op": "setScenario", "scenario": … }.'),
    )
  }
  const { scenario } = found
  const whatIfs = Array.isArray(scenario.whatIfs) ? scenario.whatIfs : []
  const byId = whatIfs.find((one) => one.id === named)
  const exact = whatIfs.filter((one) => one.name === named)
  const typed = exact.length > 0 ? exact : whatIfs.filter((one) => normal(one.name) === normal(named))
  // A what-if the app has renamed is still found by the name a script learned for it.
  const byName = typed.length > 0 ? typed : whatIfs.filter((one) => normal(one.name) === normal(nameNow(named)))
  if (!byId && byName.length > 1) c.fail(`"whatIf" ${show(named)} is ambiguous: ${byName.length} what-ifs of ${nameScenario(scenario)} have that name (${byName.map((one) => one.id).join(', ')}). Use the id.`)
  const whatIf = byId ?? byName[0]
  if (!whatIf) {
    return c.fail(
      `"whatIf" ${show(named)} is not the id or the name of a what-if of ${nameScenario(scenario)}.${didYouMean(named, whatIfs.flatMap((one) => [one.name, one.id]))} ` +
        (whatIfs.length > 0
          ? `Its what-ifs: ${listed(whatIfs.map((one) => `${quoted(one.name)} (${one.id})`))}.`
          : `It has no what-ifs: add one with { "op": "setScenario", "scenario": ${showWhole(scenario.name)}, "addWhatIf": ${WHAT_IF_EXAMPLE} }.`),
    )
  }
  const changes = Array.isArray(whatIf.changes) ? whatIf.changes : []
  // What was written is said by the function that says it in the app's toast (10.6, rule 8; 15.3: a sentence
  // is said by one function), of the drawing as it is before the changes are written into it. It is handed the
  // shapes' names as an answer may say them.
  const { nodes, edges, say } = adoptPatches({ ...whatIf, changes }, withNamesToSay(factoryAsItStands(c.doc)))
  // Nothing in it, or nothing it names is in the diagram any more: nothing is written and it stays, as in the app.
  if (nodes.length + edges.length === 0) return { op: 'adoptWhatIf', id: scenario.id, ids: [], say }
  const ids = namedBy(c, changes)
  // The one implementation of writing a what-if into the drawing (src/model/factory.ts), then the what-if goes, as in the app.
  adoptChanges(c.doc, changes)
  const left = whatIfs.filter((one) => one !== whatIf)
  if (left.length > 0) scenario.whatIfs = left
  else delete scenario.whatIfs
  return { op: 'adoptWhatIf', id: scenario.id, ids, say }
}

const setWorkKind: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'kinds of work')
  const id = f.requiredText('id', 'the id of the kind of work, such as "tax-form"', { max: 60 })
  const name = f.text('name', { max: 60, empty: false, kept: 'name' })?.replace(/\s+/g, ' ').trim()
  const color = f.color('color', { names: PALETTE })
  const glyph = f.text('glyph', { max: 80, empty: false })
  f.finish()
  if (!KIND_ID.test(id) || id in Object.prototype) c.fail(`"id" ${show(id)} cannot be the id of a kind of work: lower-case letters, digits and dashes, starting with a letter (40 at most), like "tax-form".`)
  knownGlyph(c, f.path('glyph'), glyph)
  const { kinds } = ownFactory(c)
  const at = kinds.findIndex((kind) => kind.id === id)
  // A kind of the document's with a built-in id replaces the built-in one: it starts from that one's name and look.
  const base = at >= 0 ? kinds[at] : (WORK_KINDS.find((kind) => kind.id === id) ?? { id, name: id.replace(/-/g, ' '), color: '#8a94a6', glyph: 'square-check' })
  const kind = { id, name: name ?? base.name, color: color ?? base.color, glyph: glyph ?? base.glyph }
  if (at >= 0) kinds[at] = kind
  else {
    if (kinds.length >= MAX_KINDS) c.fail(`a document holds ${MAX_KINDS} kinds of work of its own at most.`)
    kinds.push(kind)
  }
  return { op: 'setWorkKind', id, created: at < 0 }
}

const removeWorkKind: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'kinds of work')
  const id = f.requiredText('id', 'the id of the kind of work to remove', { max: 60 })
  f.finish()
  const kinds = Array.isArray(c.doc.factory?.kinds) ? c.doc.factory.kinds : []
  const at = kinds.findIndex((kind) => kind.id === id)
  const builtIn = WORK_KINDS.some((kind) => kind.id === id)
  if (at < 0) {
    return c.fail(
      builtIn
        ? `"id" ${show(id)} is a built-in kind of work: every document has it, so there is nothing to remove.`
        : `"id" ${show(id)} is not one of this document's own kinds of work.${didYouMean(id, kinds.map((kind) => kind.id))} ${kinds.length > 0 ? `Its own kinds: ${listed(kinds.map((kind) => kind.id))}.` : 'It has none of its own.'}`,
    )
  }
  kinds.splice(at, 1)
  // With a built-in kind of the same id behind it, what named the kind still names one: nothing else changes.
  const ids: ID[] = []
  if (!builtIn) {
    // Nothing goes on naming a kind that is gone: what a connector carries and the only kind it takes (3.3:
    // "only" is a known kind, else ''), what a shape makes, a start's kind, and the same three in the changes
    // of every scenario and of each of its what-ifs.
    for (const each of allScopes(c.doc)) {
      for (const edge of Object.values(each.content.edges)) {
        if (edge.factory?.carries !== id && edge.factory?.only !== id) continue
        mergeFactory(edge, { ...(edge.factory.carries === id ? { carries: undefined } : {}), ...(edge.factory.only === id ? { only: undefined } : {}) })
        ids.push(edge.id)
      }
      for (const node of Object.values(each.content.nodes)) {
        if (node.factory?.makes !== id) continue
        mergeFactory(node, { makes: undefined })
        ids.push(node.id)
      }
    }
    const without = (changes: ScenarioChange[]): ScenarioChange[] =>
      changes.filter((change) => {
        const set = change.set as Record<string, unknown>
        for (const field of ['carries', 'only', 'makes']) if (set[field] === id) delete set[field]
        return Object.keys(set).length > 0
      })
    for (const scenario of ownFactory(c).scenarios) {
      for (const start of scenario.starts) if (start.kind === id) delete start.kind
      scenario.changes = without(scenario.changes)
      // A what-if left with no change stays in the list (10.6, rule 3).
      if (Array.isArray(scenario.whatIfs)) for (const whatIf of scenario.whatIfs) if (Array.isArray(whatIf.changes)) whatIf.changes = without(whatIf.changes)
    }
  }
  return { op: 'removeWorkKind', id, ids }
}

function officeRead(f: Fields): { from?: number; to?: number; weekends?: boolean } {
  const hours = { from: f.number('from', 0, 24), to: f.number('to', 0, 24), weekends: f.boolean('weekends') }
  f.finish()
  return hours
}

const setFactory: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'office hours and the first page of the design document')
  const office = f.inside('office', officeRead)
  const { from, to, weekends } = office ?? {}
  const firstPage = writeCover(f, c)
  const picture = f.boolean('picture')
  f.finish()
  const hours = office !== undefined && (from !== undefined || to !== undefined || weekends !== undefined)
  if (!hours && firstPage === undefined && picture === undefined) {
    return c.fail(
      '"office" is required: it is when shapes whose hours are "office" work, like { "office": { "from": 9, "to": 17, "weekends": false } } (hours of the day, 0 to 24). ' +
        '"cover" does too: it is the first page of the design document, like { "cover": { "for": "The team", "by": "Design", "intro": "What we build first." } }.',
    )
  }
  // The factory part is made where hours are set: the key of an older script alone lays nothing on the drawing.
  if (hours) {
    const own = ownFactory(c)
    const next = { from: from ?? own.office.from, to: to ?? own.office.to, weekends: weekends ?? own.office.weekends }
    if (!(next.from < next.to)) c.fail(`"office" must open before it closes: "from" ${next.from} is not earlier than "to" ${next.to}. Hours are of one day, 0 to 24.`)
    own.office = next
  }
  if (firstPage === undefined && picture === undefined) return { op: 'setFactory' }
  // The key of an older script is taken and written nowhere; the answer's line says that it decides nothing.
  const taken = picture === undefined ? undefined : 'took "picture" as an older script sends it, which changes nothing now: whether the findings about running a drawing are listed is read from what it holds'
  return { op: 'setFactory', say: [hours ? 'set the office hours' : undefined, firstPage, taken].filter(Boolean).join(', and ') }
}

/**
 * What one `markIntended` reads, as its batch counts it: the shapes and the connectors of every diagram, and the
 * steps of every scenario, a step once for each connector that it travels and a caption once. Nothing else that a
 * document holds makes the reading of the factory and of its findings longer by much.
 */
function intendedWork(doc: ArchDocument): number {
  const drawn = everyStack(doc).reduce((sum, diagram) => sum + Object.keys(diagram.nodes).length + Object.keys(diagram.edges).length, 0)
  const scenarios = doc.factory?.scenarios
  if (!Array.isArray(scenarios)) return drawn
  return scenarios.reduce((sum, scenario) => sum + (scenario.steps ?? []).reduce((told, step) => told + Math.max(1, (step.hops ?? []).length), 0), drawn)
}

/**
 * The marks are laid by ./markEveryIntended.ts. A marking tells the count of the work of its batch each thing that
 * it reads. An unknown field, and a later marking of a batch that takes the marking or the work past what one
 * batch may do, is refused before the factory is read: the bound of marking speaks first.
 */
const markIntended: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'marks as intended')
  f.finish()
  const work = intendedWork(c.doc)
  const later = c.intended.work > 0
  if (later && c.intended.work + work > INTENDED_WORK_AT_MOST) c.fail(TOO_MUCH_MARKING)
  c.intended.work += work
  c.walking.work += MARKING_THING_WORK * work
  // The first marking of a batch always runs: what it told is asked of the operation behind it.
  if (later) c.askTheCount()
  const doc = documentAsItStands(c.doc)
  return { op: 'markIntended', ...markEveryIntended({ doc, graph: readFactory(doc) }) }
}

/** What the operations on movies are handed (./movies.ts): the document, and what this file alone finds or makes. */
function movieDoor(c: Context, scope: Scope): MovieDoor {
  return {
    doc: c.doc,
    factory: () => ownFactory(c),
    fail: c.fail,
    newId: () => c.ids.make('m'),
    scenario: (reference) => findScenario(c, reference)?.scenario,
    pose: (f, field, key) => readShot(c, f, field, key),
    shape: (reference, field, inside) => {
      const level = inside === undefined ? undefined : c.doc.diagrams?.[inside]
      const there = level && typeof reference === 'string' && shapesCalled(c, level, reference).length > 0
      const found = resolveShape(c, there ? subScope(level) : scope, reference, field)
      // The film looks for the id in the diagram of the mark: a shape of the main diagram is never taken for the one inside that wears its id.
      if (level && !there && Object.hasOwn(level.nodes, found.id)) c.fail(`"${field}" ${show(reference)} is a shape of the main diagram, and the step of this camera mark is in ${subScope(level).where}: name a shape there.`)
      return found.id
    },
  }
}

const setMovie: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'movies')
  return { op: 'setMovie', ...setMovieBy(f, movieDoor(c, scope)) }
}

const removeMovie: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'movies')
  return { op: 'removeMovie', ...removeMovieBy(f, movieDoor(c, scope)) }
}

/** What the operations on decisions are handed (./decisions.ts): the document, and the shape or the connector of the operation's diagram that a reference means. */
function decisionDoor(c: Context, scope: Scope): DecisionDoor {
  const inside = scope.diagramId === null ? {} : { diagram: scope.diagramId }
  return {
    doc: c.doc,
    fail: c.fail,
    about: (kind, reference, field) => {
      const item = kind === 'shape' ? { ...inside, node: resolveShape(c, scope, reference, field).id } : { ...inside, edge: resolveConnector(c, scope, reference, field).id }
      return { ...item, name: nameIn(scope.content, item) ?? '' }
    },
  }
}

const setDecision: Handler = (c, f, scope) => ({ op: 'setDecision', ...setDecisionBy(f, decisionDoor(c, scope)) })

const removeDecision: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'decisions')
  return { op: 'removeDecision', ...removeDecisionNamed(f, decisionDoor(c, scope)) }
}

const setPhase: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'phases')
  return { op: 'setPhase', ...setPhaseBy(f, phaseDoor(c)) }
}

const removePhase: Handler = (c, f, scope) => {
  wholeDocument(c, scope, 'phases')
  return { op: 'removePhase', ...removePhaseBy(f, phaseDoor(c)) }
}

const HANDLERS: Record<OpName, Handler> = {
  addLayer,
  updateLayer,
  removeLayer: takingBarsToo(removeLayer),
  mergeLayers,
  splitLayer,
  addShape,
  updateShape: updateShapeFromPhase,
  updateWhere,
  removeShape: takingBarsToo(removeShape),
  moveToLayer,
  connect,
  updateConnector,
  removeConnector: removeConnectorOrBand,
  addLegend,
  addLoop,
  updateLoop,
  removeLoop,
  setSankey,
  removeSankey,
  setSettings,
  setNotation,
  rename,
  createSubDiagram,
  insertDiagram,
  updateFromOriginal,
  linkSubDiagram,
  wrapShapes,
  unwrapShape,
  moveInto,
  copyShapes,
  groupShapes,
  ungroupShapes,
  saveView,
  removeView,
  layout,
  fix,
  alignShapes,
  setScenario,
  removeScenario,
  setMovie,
  removeMovie,
  adoptWhatIf,
  setWorkKind,
  removeWorkKind,
  setFactory,
  markIntended,
  setDecision,
  removeDecision,
  setPhase,
  removePhase,
}

/**
 * Names that are no operation and by which one is asked for: each says the operation that does it, where the
 * nearest name by its letters would lead away ("addPhase" is two letters from addShape).
 */
const OPERATION_ROADS: Roads = {
  ...Object.fromEntries(['addPhase', 'setPhases', 'renamePhase', 'movePhase'].map((name) => [name, PHASES_BY_SET_PHASE])),
  ...Object.fromEntries(['nestDiagram', 'addDiagram', 'importDiagram', 'embedDiagram'].map((name) => [name, INSERT_DOES_THAT])),
}

/** What is said of a field that an operation does not take, where that operation has roads of its own. */
const ROADS_OF: Partial<Record<OpName, Roads>> = {
  setScenario: SCENARIO_ROADS,
  updateWhere: UPDATE_WHERE_ROADS,
  setSettings: SETTINGS_ROADS,
  connect: LINE_ROADS,
  updateConnector: LINE_ROADS,
  createSubDiagram: { ...ROADS, from: FIELD_OF_INSERT('from'), document: FIELD_OF_INSERT('document') },
}

/** What is said after "there is no operation called …": the road of that name, or the nearest names of operations; nothing for a text that is no slip of a name. */
function operationMeant(name: string): string {
  if (Object.hasOwn(OPERATION_ROADS, name)) return ` ${OPERATION_ROADS[name]}`
  // A text of more than a message says back is no slip of a name: it is not measured against the operations' names.
  return name.length > LONGEST_SHOWN ? '' : didYouMean(name, OP_NAMES)
}

/* ------------------------------------------------------------------- apply */

/** Removes sub-diagrams no shape points at any more (repeating: removing one can orphan what it pointed at). */
function pruneSubDiagrams(doc: ArchDocument): SubDiagram[] {
  const removed: SubDiagram[] = []
  for (;;) {
    const subs = Object.values(doc.diagrams ?? {})
    const used = new Set<ID>()
    for (const scope of [doc as DiagramContent, ...subs]) {
      for (const node of Object.values(scope.nodes)) if (node.explodesTo) used.add(node.explodesTo)
    }
    const orphans = subs.filter((s) => !used.has(s.id))
    if (orphans.length === 0) break
    for (const orphan of orphans) {
      delete (doc.diagrams as Record<ID, SubDiagram>)[orphan.id]
      removed.push(orphan)
    }
  }
  if (doc.diagrams && Object.keys(doc.diagrams).length === 0) delete doc.diagrams
  return removed
}

/**
 * What cannot happen in the scenarios a batch made or changed, on the drawing as the batch leaves it, in words:
 * "Step 5 starts at Pull request, but the work is at CI then". Such a scenario is accepted (the drawing may be
 * what changes next); the sentences come back among the warnings, each with the id of its scenario.
 */
function scenarioWarnings(doc: ArchDocument, ids: ReadonlySet<ID>): Map<string, ID> {
  const scenarios = (doc.factory?.scenarios ?? []).filter((scenario) => ids.has(scenario.id))
  if (scenarios.length === 0) return new Map()
  const graph = readFactory(doc)
  // The sentences name a shape and a what-if with no marks of their own: they are worded on a copy that names each
  // as `plainly` says it, short, on one line and in letters alone.
  const named = withShapesSaid(graph, (shape) => plainly(shape.label))
  const worded = (scenario: Scenario): Scenario =>
    scenario.whatIfs ? { ...scenario, whatIfs: scenario.whatIfs.map((whatIf) => (typeof whatIf?.name === 'string' ? { ...whatIf, name: plainly(whatIf.name) } : whatIf)) } : scenario
  // A call alone that cannot happen is said as the advice says it (its cause), at every door alike; every other problem in the engine's words,
  // with the operation that starts the work again where that would cure the step, that lets work travel along the
  // relation that the step names, or that lets the shape where the story starts take part.
  const said = (scenario: Scenario, problem: ReturnType<typeof checkScenario>[number]): string => {
    const step = problem.code === 'stepCannotHappen' && 'scenario' in problem.at ? problem.at.step : undefined
    const along = problem.code === 'stepWithoutConnector' && 'scenario' in problem.at ? stepOnRelationSays(doc, graph, scenario, problem.at.step) : ''
    const place = step === undefined ? -1 : scenario.steps.findIndex((one) => one.id === step)
    const again = place >= 0 && startsAgainAt(graph, scenario.steps[place]) ? startsAgainBy(scenario.id, scenario.steps[place].id) : ''
    return (step === undefined ? null : callAloneWords(named, scenario, place)) ?? [problem.say, again, behindSays(doc, graph, scenario.id, step), along, problem.code === 'noSource' ? startOutSays(doc, scenario) : ''].filter(Boolean).join(' ')
  }
  return new Map(scenarios.flatMap((scenario) => checkScenario(named, worded(scenario)).map((problem) => [`Scenario ${quoted(scenario.name)}: ${said(scenario, problem)}`, scenario.id] as const)))
}

/** The story that a story which came along with a copy was made from. */
interface StoryCopied {
  original: ArchDocument
  id: ID
}

/**
 * The scenarios a batch did not set and left with more steps that cannot happen than they had, each by its name
 * with its count now; one that came along with a copy is held against the story that it was made from. Removing or pointing elsewhere what a step takes answers "done" with no word of the story,
 * and an agent that reads nothing back learns of it here alone. What a scenario the batch set cannot do is said
 * by `scenarioWarnings`, step by step.
 */
function scenariosLeftBroken(given: ArchDocument, left: ArchDocument, set: ReadonlySet<ID>, copied: ReadonlyMap<ID, StoryCopied>): string[] {
  const now = stepsThatCannot(left)
  if (![...now.values()].some((steps) => steps > 0)) return []
  const read = new Map<ArchDocument, ReturnType<typeof stepsThatCannot>>()
  const hadBefore = (id: ID): number => {
    const { original, id: before } = copied.get(id) ?? { original: given, id }
    const had = read.get(original) ?? stepsThatCannot(flattenToRoot(original))
    read.set(original, had)
    return had.get(before) ?? 0
  }
  return (left.factory?.scenarios ?? []).flatMap((scenario) => {
    const steps = now.get(scenario?.id) ?? 0
    return set.has(scenario?.id) || steps === 0 || steps <= hadBefore(scenario.id) ? [] : [`Scenario ${quoted(scenario.name)}: ${steps} of its steps cannot happen now.`]
  })
}

/** Every diagram of a document in its root-open form, the root first. */
function everyStack(doc: ArchDocument): Array<ArchDocument | SubDiagram> {
  return [doc, ...Object.values(doc.diagrams ?? {})]
}

/** How many things stand on each layer of every diagram: read before an operation is applied. */
function thingsStanding(doc: ArchDocument): Map<Stack, Record<ID, number>> {
  return new Map(everyStack(doc).map((diagram) => [diagram, thingsOnLayers(diagram.nodes)]))
}

/** The operations that take shapes out of one diagram into another and keep their ids (src/api/saidByEveryOperation.test.ts walks every operation's examples for them). */
export const MOVES_BETWEEN_DIAGRAMS: readonly string[] = ['wrapShapes', 'unwrapShape', 'moveInto'] satisfies OpName[]

/**
 * The operations that add to a diagram or change a thing where it stands: none of them can take the last thing off
 * a layer, so the layers are not counted around them. An updateShape that names "layer" or "in" may move its shape.
 * A copyShapes lays its copies, and layers for their storeys, and takes no shape from where it stands. An insertDiagram
 * lays whole diagrams, and takes none away but whole.
 * An updateConnector writes its connector and nothing of a shape, a fix takes only a layer that was empty, and a markIntended writes facts on shapes. A
 * setSankey lays new bars and takes shapes away only under "replace": one that names it, whatever it says, is counted
 * (src/api/saidByEveryOperation.test.ts walks every operation's examples for it).
 */
export function takesNothingOffALayer(name: string, raw: Readonly<Record<string, unknown>>): boolean {
  if (name === 'addShape' || name === 'copyShapes' || name === 'insertDiagram' || name === 'connect' || name === 'updateConnector' || name === 'fix' || name === 'markIntended') return true
  if (name === 'setSankey') return !Object.hasOwn(raw, 'replace')
  return name === 'updateShape' && !Object.hasOwn(raw, 'layer') && !Object.hasOwn(raw, 'in')
}

/**
 * Where every shape and connector stands before an operation is applied, as a document that `followDecisions`
 * reads beside the one that the operation leaves: the maps of each diagram are copied, their items are not.
 */
function whereThingsStand(doc: ArchDocument): ArchDocument {
  const maps = <Diagram extends Pick<DiagramContent, 'nodes' | 'edges'>>(diagram: Diagram): Diagram => ({ ...diagram, nodes: { ...diagram.nodes }, edges: { ...diagram.edges } })
  return { ...maps(doc), diagrams: Object.fromEntries(Object.entries(doc.diagrams ?? {}).map(([id, sub]) => [id, maps(sub)])) }
}

/**
 * The layers an operation took the last thing off go right after it, as they do for a person (the owner's
 * eighty-fourth message; model/layersLeft.ts says which), and the operation's own answer says so.
 */
function withoutLayersLeft(c: Context, stood: ReadonlyMap<Stack, Record<ID, number>>, result: OpResult): OpResult {
  const said: string[] = []
  for (const diagram of everyStack(c.doc)) {
    const before = stood.get(diagram)
    if (!before) continue
    const left = layersLeftEmpty(before, diagram)
    const gone = left.gone.map((layer) => layer.id)
    dropEmptyLayers(diagram, gone)
    // The sentence is the model's, which the app says too: here it is handed each layer's name as an answer may say it.
    const toSay = (layer: Layer): Layer => ({ ...layer, name: insideCurly(layer.name) })
    const sentence = leftEmptySentence({ ...left, gone: left.gone.map(toSay), locked: left.locked.map(toSay) })
    if (sentence) said.push(sentence)
  }
  return said.length === 0 ? result : { ...result, say: [result.say, ...said].filter(Boolean).join(' ') }
}

/** The one empty layer of a diagram that holds nothing else: the first layer that a batch meets there. */
function firstLayerAlone(diagram: Stack | undefined): ID | undefined {
  return diagram?.layers.length === 1 && Object.keys(diagram.nodes).length === 0 ? diagram.layers[0].id : undefined
}

/**
 * The end of a batch for the first layer of each diagram that held nothing before it, or that the batch made
 * (`isNew`: the main diagram too): where an addLayer gave the diagram a layer of its own and nobody used the
 * first one, that one goes (model/layersLeft.ts says when). It is said once a diagram, by the operation that
 * made the diagram or else by the first layer that was added.
 */
function withoutFirstLayers({ doc, start, diagramsMade, layersUpdated, layersAdded }: Pick<Context, 'doc' | 'start' | 'diagramsMade' | 'layersUpdated' | 'layersAdded'>, isNew: boolean, results: OpResult[]): void {
  if (layersAdded.size === 0) return
  for (const { diagramId, content } of allScopes(doc)) {
    const made = diagramId === null ? undefined : diagramsMade.get(diagramId)
    const first = made?.first ?? firstLayerAlone(diagramId === null ? start : start.diagrams?.[diagramId])
    if (first === undefined || layersUpdated.has(spotOf(diagramId, first))) continue
    const given = content.layers.flatMap((layer) => layersAdded.get(spotOf(diagramId, layer.id)) ?? [])
    const unneeded = given.length === 0 ? undefined : firstLayerUnneeded(content, first, made !== undefined || (isNew && diagramId === null))
    if (!unneeded) continue
    dropFirstLayer(content, unneeded)
    const notNeeded = `empty first layer ${show(unneeded.name)} was not needed and is gone.`
    const at = made?.index ?? Math.min(...given)
    results[at] = { ...results[at], say: made ? `Created sub-diagram ${diagramId}; its ${notNeeded}` : `The ${notNeeded}` }
  }
}

/** What createSubDiagram says of the empty layer that a diagram starts with; taken back at the end of a batch that used that layer, named it or took it out (`emptyLayersTrue`). */
const startsWithOneLayer = (id: ID, layer: Layer): string => `Created sub-diagram ${id}. It starts with one empty layer, ${show(layer.name)}: use it, or rename it.`

/** Leaves the sentence of an empty first layer only on the answers whose diagram still has that layer, empty and as it was made. */
function emptyLayersTrue({ doc, diagramsMade, layersUpdated }: Pick<Context, 'doc' | 'diagramsMade' | 'layersUpdated'>, results: OpResult[]): void {
  for (const [id, { index, first }] of diagramsMade) {
    const content = doc.diagrams?.[id]
    const stands = content?.layers.some((layer) => layer.id === first) && !layersUpdated.has(spotOf(id, first)) && !thingsOnLayers(content.nodes)[first]
    if (stands) continue
    const { say: _said, ...rest } = results[index]
    results[index] = rest
  }
}

/** How many loops stand in each diagram of a document, by the diagram's id (null: the main diagram). */
function loopsStanding(doc: ArchDocument): Map<ID | null, number> {
  return new Map(liveDiagrams(doc).map(({ id, content }) => [id, homeLoopsOf(content).length]))
}

const inAll = (standing: Map<ID | null, number>): number => [...standing.values()].reduce((sum, held) => sum + held, 0)

/** Said to a batch that would leave a drawing with more shapes or connectors in all than the file of a drawing may hold. */
const batchHoldsTooMany = ({ of, found, limit }: TooManyInAll): string =>
  `this batch would leave the drawing with ${counted(found)} ${of}, and a drawing holds ${counted(limit)} at the most, so nothing was changed. Remove some first, or put part of it into another drawing.`

/**
 * Whether a batch left more loops than a file keeps, in one diagram or in all of them together, and more than
 * stood there before it: the next reading of the file would leave the rest out. What stood before is counted
 * only where a bound is passed; a drawing that came with more than a bound is not locked.
 */
function leftTooManyLoops(before: ArchDocument, left: ArchDocument): boolean {
  const { loops: aDiagramKeeps, loopsInAll: aDocumentKeeps } = LIMITS
  const now = loopsStanding(left)
  const over = [...now].filter(([, held]) => held > aDiagramKeeps)
  if (over.length === 0 && inAll(now) <= aDocumentKeeps) return false
  const stood = loopsStanding(before)
  return over.some(([id, held]) => held > (stood.get(id) ?? 0)) || (inAll(now) > aDocumentKeeps && inAll(now) > inAll(stood))
}

/**
 * The answers of a batch as its end leaves the drawing: no answer of copyShapes names a copy that a later
 * operation of the batch took away again (a removeShape, or the diagram it stood in going with its last link).
 * Its lists keep what stands, and its sentence says so.
 */
function copiesThatStand(doc: ArchDocument, results: OpResult[]): OpResult[] {
  if (!results.some((result) => result.op === 'copyShapes')) return results
  const stands = new Set<ID>()
  for (const { content } of allScopes(doc)) for (const id of [...Object.keys(content.nodes), ...Object.keys(content.edges)]) stands.add(id)
  return results.map((result) => {
    if (result.op !== 'copyShapes') return result
    const made = [...(result.ids ?? []), ...(result.connectors ?? [])]
    const left = made.filter((id) => stands.has(id))
    if (left.length === made.length) return result
    const still = left.length === 0 ? 'none stands' : `${listed(left)} ${left.length === 1 ? 'stands' : 'stand'}`
    return {
      ...result,
      ids: (result.ids ?? []).filter((id) => stands.has(id)),
      connectors: (result.connectors ?? []).filter((id) => stands.has(id)),
      say: `A later operation of this batch took ${left.length === 0 ? 'the copies made here' : 'some of the copies made here'} away again: ${still} at its end.`,
    }
  })
}

/** Whether a copy lies exactly on its original, both in one diagram: on its layer, at its x and its z. */
const liesOn = (copy: NodeItem, original: NodeItem): boolean => copy.layerId === original.layerId && copy.position.x === original.position.x && copy.position.z === original.position.z

/** What an answer of copyShapes says of copies that lie exactly on their originals, with the way on: the same operation without a position lays them beside. */
const lieOnOriginals = (count: number): string => `Of these, ${count === 1 ? '1 copy lies exactly on its original' : `${count} copies lie exactly on their originals`}. Without "position" the copies stand beside their originals.`

/**
 * The answers of a batch with the copies that lie exactly on their originals counted as its end leaves the
 * drawing: a copy that stands, on an original that stands, in one diagram, on one layer, at one place. A copy or
 * an original that a later operation of the batch moved or took away is not counted, and where none is left
 * the answer says nothing of it. The count is said after the first sentence of the answer.
 */
function copiesOnOriginalsSaid(doc: ArchDocument, results: OpResult[], laid: Context['laidOnOriginals']): OpResult[] {
  if (laid.size === 0) return results
  const diagrams = allScopes(doc).map((scope) => scope.content.nodes)
  const lies = ([original, copy]: [ID, ID]): boolean =>
    diagrams.some((nodes) => {
      if (!Object.hasOwn(nodes, original) || !Object.hasOwn(nodes, copy)) return false
      return liesOn(nodes[copy], nodes[original])
    })
  return results.map((result, index) => {
    const note = laid.get(index)
    const lying = note?.pairs.filter(lies).length ?? 0
    if (!note || lying === 0) return result
    const said = result.say ?? ''
    return { ...result, say: `${said.slice(0, note.first)} ${lieOnOriginals(lying)}${said.slice(note.first)}` }
  })
}

/** The name of an operation as it was sent, or '' where it has none. */
const opName = (raw: unknown): string => (isRecord(raw) && typeof raw.op === 'string' ? raw.op : '')

/**
 * Applies a batch of operations to a document and returns the new document. Pure: the document passed in is not
 * changed, and nothing is applied when any op fails.
 *
 * A document with a sub-diagram open on the stage is first brought back to its root-open form
 * (`flattenToRoot`), which is also the form of the result.
 *
 * `opts.interface` is the interface of the person the batch draws for ('factory' when absent): in AI factory
 * `connect` gives a connector the look and the data flow of what it is read as; in Basic it does what it did
 * before there was an AI factory (docs/design/ai-factory-spec.md, 12.1).
 *
 * @throws OpError naming the op (`ops[3] (connect): …`) when one cannot be applied
 */
export function applyOps(doc: ArchDocument, ops: readonly unknown[], opts: ApplyOptions = {}): ApplyResult {
  return applyBatch(doc, ops, opts, false)
}

/** `applyOps`, told whether the document was made for this batch (`isNew`). */
function applyBatch(doc: ArchDocument, ops: readonly unknown[], opts: ApplyOptions, isNew: boolean): ApplyResult {
  if (!Array.isArray(ops)) throw new OpError(0, 'batch', `expected a list of operations like [{ "op": "addShape", … }], not ${show(ops)}.`)
  if (ops.length > MAX_OPS) throw new OpError(0, 'batch', `${ops.length} operations is more than one batch may hold (${MAX_OPS}). Send them in several batches.`)
  // Anything but 'basic' is AI factory, the app's default: an interface nobody knows draws as the app does.
  const drawsFor = opts?.interface === 'basic' ? 'basic' : 'factory'
  // The icon sets of the workspace's packs are those that stand now, in a process that holds them.
  lookAtPackSets()
  // The shapes of the packs of the asker's workspace stand for the length of this body: it answers at once, and
  // nothing of it goes on afterwards. Operations that came over the wire were made by JSON.parse and hold plain data.
  const originalDocs = [...(opts?.originals?.read.values() ?? [])].flatMap((read) => ('doc' in read ? [read.doc] : []))
  return withPackShapesLaid(opts?.packsOf, doc, ops, () => {
    const start = flattenToRoot(doc)
    const work = structuredClone(start)
    const ids = new Ids(work)
    const warnings: string[] = []
    const results: OpResult[] = []
    const placedForYou = new Set<Spot>()
    const reachesOutSaid = new Set<string>()
    const grownOver: GrownOver = new Map()
    const turnsEnded = new Set<DiagramContent>()
    const scenariosSet = new Set<ID>()
    const connectorsNoted: ConnectorNoted[] = []
    const unexplained = new Map<Spot, Explanation>()
    const written = { explanations: 0 }
    const arranging = { work: 0, tries: 0 }
    const fixing = fixingSteps()
    const leftByLayout: Context['leftByLayout'] = new Map()
    const searching: Context['searching'] = { work: 0 }
    const walking: Context['walking'] = { work: 0 }
    const intended = { work: 0 }
    const svgWork = svgWorkOfBatch()
    const zonesCounted = { work: 0 }
    const loopsFound: LoopsKept['found'] = new Map()
    const laidOnOriginals: Context['laidOnOriginals'] = new Map()
    const diagramsMade: Context['diagramsMade'] = new Map()
    const madeEmpty: Context['madeEmpty'] = new Set()
    const brandHere: Context['brandHere'] = { read: brandsOfBatch() }
    const copyWithSaid: Context['copyWithSaid'] = { done: false }
    const storiesCopied: Context['storiesCopied'] = new Map()
    const layersUpdated: Context['layersUpdated'] = new Set()
    const layersAdded: Context['layersAdded'] = new Map()
    const hand = batchHand(start)
    let loopCounts: HomeLoopCounts | undefined
    const labelled: Context['labelled'] = new Map()
    const byName: Context['byName'] = new Map()
    const spots: Context['spots'] = new Map()
    const spotsSure: Context['spotsSure'] = new Set()
    const connectorsKept: ConnectorsKept = new Map()
    const barsSought: Context['barsSought'] = new Map()
    const barsNoted: BarNoted[] = []
    const barsMoved: Context['barsMoved'] = new Map()
    const barsTrue: Context['barsTrue'] = new Set()
    const barsBehind: Context['barsBehind'] = new Set()
    const laidNow: Context['sankeysLaid'] = new Map()
    const headsRead: NonNullable<Context['headsRead']> = new Map()
    // How long the answers are so far as JSON, and how many of the warnings are counted in it.
    let answered = 0
    let warned = 0

    ops.forEach((raw, index) => {
      const name = opName(raw)
      let whole: Fields | undefined
      const fail: Fail = (message) => {
        throw new OpError(index, name || 'unknown', withOtherConcepts(whole?.refusal(message) ?? message, ops, index))
      }
      if (!isRecord(raw)) fail(`an operation is an object like { "op": "addShape", … }, not ${show(raw)}.`)
      if (!Object.hasOwn(HANDLERS, name)) {
        fail(`${name ? `there is no operation called ${show(name)}.${operationMeant(name)}` : 'the "op" field is missing.'} Operations: ${OP_NAMES.join(', ')}.`)
      }
      // Counts of the loops are true only while nothing but addLoop ran since they were made: any other operation
      // may bring or take a shape, a loop or a diagram. They are made where a second addLoop follows: one count costs
      // more than one loop counted as it comes, so a loop alone among other operations asks for none.
      if (name !== 'addLoop') loopCounts = undefined
      else if (opName(ops[index + 1]) === 'addLoop') loopCounts ??= countHomeLoops(work)
      // What the layouts found of connectors that loop over themselves is true only while one layout follows another:
      // any other operation may bend a connector.
      if (name !== 'layout') loopsFound.clear()
      if (name !== 'addShape') labelled.clear()
      // The footprints kept for the searches for a free spot are sure only while nothing moves, sizes or takes a shape:
      // while one addShape follows another, with connectors drawn in between. A connect that sizes bars lets them go itself.
      // After any other operation the next search holds them against the shapes that stand.
      if (name !== 'addShape' && name !== 'connect') spotsSure.clear()
      // Which shapes are bars is true only while one updateShape follows another: any other operation may make a band or take one.
      if (name !== 'updateShape') barsSought.clear()
      // The copy that the heads given back are read in is true only while one restyle of a connector follows another:
      // a style changes nothing of what a connector is read as, and any other operation may (a shape, an end, a role,
      // a meaning, a data flow, a turn, a logic, a way through, a rule over many, a layout).
      const restyle = restylesAConnector(name, raw as Record<string, unknown>)
      if (!restyle) headsRead.clear()
      // What is in hand before an operation is asked before it: the one that takes the count past is not carried
      // out. Never the first operation: the rest of a batch that is cut here always gets on by one.
      const askTheCount = (): void => {
        if (walking.work > BATCH_WORK_AT_MOST && index > 0) fail(walking.cards ? `${TOO_MUCH_WORK} ${CARD_BY_ITS_ID}` : TOO_MUCH_WORK)
      }
      const firstMarking = name === 'markIntended' && intended.work === 0
      const warn = (message: string): void => {
        const line = `ops[${index}] (${name}): ${message}`
        warnings.push(line)
        if (name === 'layout' || name === 'fix') letPass(warnings, [line])
      }
      const c: Context = { doc: work, start, ids, placedForYou, reachesOutSaid, grownOver, turnsEnded, scenariosSet, connectorsNoted, unexplained, written, arranging, fixing, leftByLayout, searching, walking, askTheCount, intended, svgWork, zonesCounted, loopsFound, laidOnOriginals, diagramsMade, layersUpdated, layersAdded, hand, loopCounts, labelled, byName, spots, spotsSure, connectorsKept, barsSought, barsNoted, barsMoved, barsTrue, barsBehind, sankeysLaid: laidNow, headsRead: restyle ? headsRead : undefined, interface: drawsFor, hasDiagram: opts.hasDiagram, diagramCalled: opts.diagramCalled, originals: opts.originals, brands: opts.brands, brandHere, madeEmpty, copyWithSaid, storiesCopied, warnings, index, fail, several: fail, warn }
      // Where the operation before said a bar by hand or gave one a column, the bars follow now: this operation meets
      // the drawing that one operation a batch leaves. A diagram that the batch holds no more is left.
      for (const content of barsBehind) if (diagramIdIn(work, content) !== undefined) laySankeysNow(c, content)
      barsBehind.clear()
      // The bars lie as their records say only while one updateShape follows another: any other operation may change a record.
      if (name !== 'updateShape') barsTrue.clear()
      const f = Fields.ofOperation(raw as Record<string, unknown>, fail, ROADS_OF[name as OpName] ?? ROADS)
      whole = f
      c.whole = f
      f.peek('op')
      const stood = takesNothingOffALayer(name, f.source()) ? undefined : thingsStanding(work)
      // Each shape that is counted on its layer here is counted once more after the operation.
      if (stood) for (const onLayers of stood.values()) for (const things of Object.values(onLayers)) walking.work += 2 * things
      const before = work.decisions && MOVES_BETWEEN_DIAGRAMS.includes(name) ? whereThingsStand(work) : undefined
      const scope = scopeOf(c, f)
      const kind = BATCH_KINDS_TELL[name as OpName]
      walking.work += toldBeforehand(kind, scope.content) + toldOfDocument(kind, () => everyStack(work))
      // A later marking of its batch is asked at its own door, behind the bound of marking.
      if (name !== 'markIntended' || firstMarking) askTheCount()
      const answer = HANDLERS[name as OpName](c, f, scope)
      f.settle()
      const said = stood ? withoutLayersLeft(c, stood, answer) : answer
      results.push(said)
      labelsAfter(c, name as OpName, scope.content, said)
      connectorsAfter(connectorsKept, name as OpName, f.source(), scope.content, said.id)
      // Each answer is counted once, as it is made, with the warnings that came since the last: the batch ends here where they pass what one batch answers.
      answered += JSON.stringify(said).length
      for (; warned < warnings.length; warned++) answered += JSON.stringify(warnings[warned]).length
      if (answered > MAX_ANSWERS) fail(ANSWERS_TOO_LONG)
      // Asked again for what the operation told at the door of a walk of its own. What the first marking of a batch
      // told is asked of the operation behind it.
      if (!firstMarking) askTheCount()
      // A decision follows its shape into the diagram of a wrap and out of one that was unwrapped, as it does on the
      // page. At once: the batch's end cannot tell where a shape went that the batch itself added.
      if (before) work.decisions = followDecisions(before, work).decisions
      // What came along stays in use on its new level until the batch has ended, also where the batch removes it there.
      if (MOVES_BETWEEN_DIAGRAMS.includes(name)) for (const { diagramId, content } of allScopes(work)) for (const id of idsWithin(content)) c.ids.claimIn(diagramId, id)
    })

    for (const orphan of pruneSubDiagrams(work)) {
      warnings.push(`Removed the sub-diagram ${show(orphan.name)} (${orphan.id}): no shape explodes into it any more.`)
      // What a scenario said about that diagram goes with it.
      if (work.factory && Array.isArray(work.factory.scenarios) && work.factory.scenarios.length > 0) {
        work.factory = withoutRefs(work.factory, { nodes: new Set(Object.keys(orphan.nodes)), edges: new Set(Object.keys(orphan.edges)), diagram: orphan.id })
      }
    }
    emptyLayersTrue({ doc: work, diagramsMade, layersUpdated }, results)
    withoutFirstLayers({ doc: work, start, diagramsMade, layersUpdated, layersAdded }, isNew, results)
    // The net for what no operation counted (a diagram that was pruned): no end is left saying a shape that is not there. It says nothing.
    letGoOfWays(work)
    const fixable = leftToFix(work, leftByLayout)
    sayAsRead(work, results, connectorsNoted)
    const relations = relationsSay(work, connectorsNoted)
    if (relations !== null) warnings.push(relations)
    const noFlow = usualFlowIsNoneSays(work, connectorsNoted)
    if (noFlow !== null) warnings.push(noFlow)
    warnings.push(...madeEmptyButThere(madeEmpty))
    lookLinesAtEnd(warnings, work.settings.palette)
    letPass(warnings, movementLinesAtEnd(warnings, [work, ...Object.values(work.diagrams ?? {})]))
    letPass(warnings, packetsLineAtEnd(warnings))
    const unread = namesUnreadAtEnd(start, work, ops)
    if (unread) warnings.push(unread)
    // Where shapes lie over one another the drawing is right in 3D: a line that `strict` lets pass.
    const putOver = layersPutOver(start, work)
    if (putOver) {
      warnings.push(putOver)
      letPass(warnings, [putOver])
    }
    for (const { diagramId, content } of grownOver.size > 0 ? allScopes(work) : []) {
      const strangers = strangersSaid(grownOver, content, diagramId, nameShape)
      if (strangers) warnings.push(strangers)
    }
    const ofScenarios = scenarioWarnings(work, scenariosSet)
    warnings.push(...ofScenarios.keys())
    warnings.push(...scenariosLeftBroken(doc, work, scenariosSet, storiesCopied))
    warnings.push(...outlinesSaid(doc, work))
    // A loop goes with its shape, as on the page: no shape that a later batch adds under that id wears it. A loop
    // that stays without a shape that it passed is said, the first few one by one and the rest by their count: no
    // shape leaves a loop without a word, and the answer stays short.
    // An explanation lives as long as an item shows it: what this batch left shown by nothing goes with it.
    const leftLoops: LeftMember[] = []
    // And a shape that the batch left alone with the word of its group wears it no more, as on the page: said like the loops.
    const leftGroups: NodeItem[] = []
    const left = handWins(began(hand, work), withoutUnshown(settleGroups(start, withoutLostHomeLoops(start, work, (lost) => leftLoops.push(lost)), (shape) => leftGroups.push(shape))))
    warnings.push(...leftLoops.slice(0, MOST_LEFT_SAID).map(passesNoMore))
    if (leftLoops.length > MOST_LEFT_SAID) warnings.push(moreLeftHomeLoops(leftLoops.length - MOST_LEFT_SAID))
    warnings.push(...leftGroups.slice(0, MOST_LEFT_SAID).map(inNoGroupAnyMore))
    if (leftGroups.length > MOST_LEFT_SAID) warnings.push(moreInNoGroup(leftGroups.length - MOST_LEFT_SAID))
    // A file keeps so many explanations and leaves the rest out when it is read: a batch may not add past that.
    const explanations = Object.keys(left.explanations ?? {}).length
    if (explanations > LIMITS.explanations && explanations > Object.keys(doc.explanations ?? {}).length) {
      throw new OpError(0, 'batch', `this batch would leave the drawing with ${counted(explanations)} explanations, and a drawing holds ${counted(LIMITS.explanations)} at the most: the rest would be left out when its file is next read. ${SHARE_ONE_EXPLANATION}`)
    }
    // Nor does a file keep more loops than so many: a batch may not leave more than stood before it.
    if (leftTooManyLoops(start, left)) throw new OpError(0, 'batch', NO_MORE_LOOPS_FIT)
    // Nor is a file read that holds more shapes or connectors in all than so many: a batch may not grow a drawing past that.
    const tooMany = grewPastInAll(doc, left)
    if (tooMany) throw new OpError(0, 'batch', batchHoldsTooMany(tooMany))
    // Nor does a file keep more Sankeys than so many, in one diagram or in all: a batch may not leave more than stood before it.
    const tooManySankeys = grewPastSankeys(doc, left)
    if (tooManySankeys) throw new OpError(0, 'batch', holdsNoMore(tooManySankeys))
    // And a decision keeps the name that each thing it is about has now, as it does after every edit on the page. It has
    // followed each move already. Here an id that is gone from one diagram and new in another is no move: it is another thing.
    // A Sankey follows last, so that its places win: its bars and bands lie as its amounts say.
    // In a diagram whose Sankeys the batch laid itself, it carried what was carried until then: the last step takes a Sankey as carried from there on.
    const laidAs = new Map<ID | null, SankeyTables>()
    for (const [content, laid] of laidNow) {
      const id = diagramIdIn(work, content)
      if (id !== undefined) laidAs.set(id, laid)
    }
    const after = withSankeysSettled(start, followDecisions({ ...left }, left), false, laidAs)
    sayBarsCarried(start, work, after, results, barsNoted)
    // Nor is a file read that is longer than so many characters: a batch may not leave a drawing that is written longer.
    const tooLong = writtenTooLong(after)
    if (tooLong) throw new OpError(0, 'batch', batchTooLong(tooLong))
    if (opts.strict) {
      const counted = equalJoined(countedByStrict(warnings), results)
      if (counted.length > 0) {
        throw strictRefusal(counted, (warning) => {
          const index = results.findLastIndex(({ op, id }) => op === 'setScenario' && id !== undefined && id === ofScenarios.get(warning))
          return index < 0 ? undefined : { index, op: 'setScenario' }
        })
      }
    }
    const next = nextOfBatch({ before: start, after, ops, left: fixable })
    return { doc: after, results: copiesThatStand(left, copiesOnOriginalsSaid(left, results, laidOnOriginals)), warnings, ...(next && { next }) }
  }, originalDocs)
}

/**
 * A new document built from a batch of operations.
 *
 * A new document starts with one empty layer, "Layer 1". When the ops add layers of their own and leave that
 * first one as it was made, it is removed, so the diagram has exactly the layers that were asked for.
 */
export function createFromOps(name: string | undefined, ops: readonly unknown[], opts: ApplyOptions = {}): ApplyResult {
  const blank = createDocument(name?.replace(/\s+/g, ' ').trim() || undefined)
  const first = blank.layers[0]
  first.id = 'l1'
  blank.groundLayerId = first.id
  return applyBatch(blank, ops, opts, true)
}
