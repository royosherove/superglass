/**
 * What the build of the viewer leaves out of the stage, said once. The stage of the app reaches parts that a
 * still drawing never uses: the build cuts them by these two tables and fails where the stage asks for a part
 * that neither names, so a new part cannot enter the viewer's file unseen.
 */

/** What the build does with a part that the stage asks for late: it is left out, or it is laid into the file. */
export type LatePart = 'cut' | 'kept'

/**
 * Every part that the closure of the stage asks for late, as `<the file that asks> -> <what it asks for>`. A
 * name that ends in a slash stands for every part under it. What edits, reads a file of another tool or
 * teaches the app is cut; what a drawing is drawn with is kept.
 */
export const LATE_PARTS: Readonly<Record<string, LatePart>> = {
  'src/art/official/loader.ts -> ./resources': 'kept',
  'src/art/official/loader.ts -> ./rest': 'kept',
  'src/scene/nodes/stageModels.ts -> ./modelsHeld': 'kept',
  'src/factory/runStore.ts -> ../scene/diagramTransition': 'kept',
  'src/scene/miniature/make.ts -> ../../export/glb': 'kept',
  'src/export/glb.ts -> three/examples/jsm/exporters/GLTFExporter.js': 'cut',
  'src/export/glb.ts -> ./glbMonoFonts': 'cut',
  'src/persistence/files.ts -> ../drawio': 'cut',
  'src/persistence/pictureDrawing.ts -> ../drawio': 'cut',
  'src/scene/interaction/controller.ts -> ../../ui/fileShape/download': 'cut',
  'src/import/d2/format.ts -> ./index': 'cut',
  'src/import/definition/format.ts -> ./index': 'cut',
  'src/import/dot/format.ts -> ./index': 'cut',
  'src/import/excalidraw/format.ts -> ./index': 'cut',
  'src/import/gliffy/format.ts -> ./index': 'cut',
  'src/import/markdown/format.ts -> ./index': 'cut',
  'src/import/mermaid/format.ts -> ./index': 'cut',
  'src/import/plantuml/format.ts -> ./index': 'cut',
  'src/tutorials/doors.ts -> ./lessons/': 'cut',
  'src/extend/icons/kind.ts -> ./examples': 'cut',
  'src/extend/icons/kind.ts -> ./contract': 'cut',
  'src/extend/icons/kind.ts -> ./work': 'cut',
  'node_modules/@react-three/drei/core/VideoTexture.js -> hls.js': 'cut',
  'node_modules/@react-three/drei/web/FaceLandmarker.js -> @mediapipe/tasks-vision': 'cut',
}

/** What the tables say of a late part; nothing for a part that they do not name. */
export function latePart(asks: string, part: string): LatePart | undefined {
  const asked = `${asks} -> ${part}`
  if (Object.hasOwn(LATE_PARTS, asked)) return LATE_PARTS[asked]
  const family = Object.keys(LATE_PARTS).find((name) => name.endsWith('/') && asked.startsWith(name))
  return family === undefined ? undefined : LATE_PARTS[family]
}

/** The text of a part that was cut: whoever asks for it is told so, and nothing else of the stage stops. */
export const CUT_PART = `throw new Error('This part of the app is not in the viewer.')`

/**
 * What the build lays in the place of a file or of a package: the three that start a worker, each by a
 * stand-in that starts none, the one that writes a style element while the page runs, the one that takes the
 * window to another address, and what a still drawing never opens or calls: the examples of the app, its
 * talk with a server and with an agent, the engine of the runs with the reading of a run, the reader of a
 * brand, from which nothing is drawn, the sentences for whoever writes the parts of a figure, the controller
 * of the editor's stage, of which a still stage keeps the claim of a press and the hover, what a hand that
 * moves a shape writes and how the view follows it, the table of the outlines of the monospace font, read
 * only where a picture with words is sent, and the buttons at the end of the name of a layer, which a stage
 * that presents never draws. A file is named from the top of the repository, a package by its name.
 */
export const SWAPPED_OUT: Readonly<Record<string, string>> = {
  'troika-worker-utils': 'src/embed/build/pageThreadModules.ts',
  'src/factory/lucks/client.ts': 'src/embed/build/noLucksWorker.ts',
  'src/solid/model/client.ts': 'src/embed/build/noModelWorker.ts',
  'src/scene/handles/cursor.ts': 'src/embed/build/noHandleCursor.ts',
  'src/tutorials/address.ts': 'src/embed/build/noTutorialAddress.ts',
  'src/samples/index.ts': 'src/embed/build/noExamples.ts',
  'src/remote/sync.ts': 'src/embed/build/noServerTalk.ts',
  'src/remote/viewReach.ts': 'src/embed/build/noViewReach.ts',
  'src/ui/agent/asking.ts': 'src/embed/build/noAgentQuestion.ts',
  'src/factory/engine/simulate.ts': 'src/embed/build/noRunEngine.ts',
  'src/factory/engine/reader.ts': 'src/embed/build/noRunReader.ts',
  'src/factory/waits/chain.ts': 'src/embed/build/noWaitChain.ts',
  'src/look/brandRead.ts': 'src/embed/build/noBrandRead.ts',
  'src/solid/words.ts': 'src/embed/build/noFigureWords.ts',
  'src/model/apartEdit.ts': 'src/embed/build/noApartEdit.ts',
  'src/scene/viewGoesAlong.ts': 'src/embed/build/noViewAlong.ts',
  'src/scene/interaction/controller.ts': 'src/embed/build/noStageHands.ts',
  'src/assets/fonts/dejavu-sans-mono/monoOutlines.ts': 'src/embed/build/noMonoOutlines.ts',
  'src/scene/stage/sheets/TabEye.tsx': 'src/embed/build/noTabEye.ts',
  'src/scene/stage/sheets/TabPin.tsx': 'src/embed/build/noTabPin.ts',
  'src/scene/stage/sheets/TabTick.tsx': 'src/embed/build/noTabTick.ts',
}
