/** Whether the still stage carries a part of the app's stage. */
type Carried = 'in the viewer' | 'not in the viewer'

const IN: Carried = 'in the viewer'
const OUT: Carried = 'not in the viewer'

/**
 * Every part that the app's stage mounts (scene/SceneCanvas.tsx), each said once: carried by the still stage
 * (./StillStage.tsx mounts it) or not. A part that the app's stage gains stands in no line here until somebody
 * says which it is, and a row fails with its name (./viewerParts.test.ts).
 *
 * In the viewer: what a drawing is made of, the data flow that Play plays, the small model of the diagram inside a shape, which answers a
 * pointer at rest and edits nothing, the dots that show which way the connectors of a shape carry while its
 * card is up, the mark of the neighbour that the small map of that card points at, and the scale and the veil of the move into a diagram and out of it (the
 * veil is the viewer's own, ./stillVeil.tsx, under the name of the app's). Not in the viewer: what edits (the
 * interaction layer and what is drawn over the canvas for it), what runs a scenario, what marks a place for a
 * person at work, the end marks and the rim arrows of the ways into a diagram inside a shape, and what speaks
 * of saving and reloading.
 */
export const STAGE_PARTS: Record<string, Carried> = {
  Canvas: IN,
  HooksKeepTheirPlace: IN,
  BridgeSync: IN,
  Stage: IN,
  StageFrameReader: IN,
  RoomPass: IN,
  LayerSheets: IN,
  Lanes: IN,
  EdgesView: IN,
  SankeyView: IN,
  HomeLoopsView: IN,
  CornerMarks: IN,
  NodesView: IN,
  StartEndFlags: IN,
  DecisionMarks: IN,
  // The dots and arrowheads that Play sets in motion (./playOfTheBar.ts): nothing of them is drawn before.
  PacketsView: IN,
  // What a pointer at rest is shown: the small model of the diagram inside a shape, and which way the connectors of the shape carry.
  Miniature: IN,
  HoverFlow: IN,
  // What the small map of the card points at: a band round that neighbour and its connectors lit.
  PeekMark: IN,

  // Editing by the pointer, and what it draws over the canvas.
  InteractionLayer: OUT,
  InteractionOverlay: OUT,
  SceneOverlay: OUT,
  // The run of a scenario and its legend, its breakpoints.
  RunView: OUT,
  PicturePlate: OUT,
  BreakMarks: OUT,
  // Marks for a person at work on the drawing.
  HereMarker: OUT,
  ReachMark: OUT,
  ChangeFlags: OUT,
  BoundSign: OUT,
  AwsLiveMarks: OUT,
  // The clock of the dashes that travel: an embedded diagram shows every line where its drawing lays it.
  MarchDriver: OUT,
  // The move into a diagram inside a shape and out of it: the group that it scales and the veil over the swap.
  StageContent: IN,
  DiagramVeil: IN,
  // The end marks and the rim arrows of the ways into a diagram inside a shape.
  InsideLayer: OUT,
  // The watch over the graphics and its notice, which says to save and to reload.
  GraphicsWatch: OUT,
  GraphicsNotice: OUT,
  // The small model as a recording lays it: only the app makes a recording.
  FilmModelDoor: OUT,
}
