/**
 * The local Superglass server as a library: what the CLI and the MCP server build on.
 *
 *   const running = await startServer({ dir: './diagrams', port: 0 })
 *   await running.workspace.create({ name: 'Checkout', ops: [...] })
 *   const png = await running.exporter.export(doc, 'png', { view: 'iso' })
 *   await running.close()
 *
 * `Workspace` can also be used on its own (no HTTP) to read and change the diagram files of a folder.
 */
export { API_VERSION, DEFAULT_HOST, DEFAULT_MAX_BODY, DEFAULT_PORT, startServer } from './app'
export type { RunningServer, ServerOptions } from './app'
export type { UpdateCheck } from './updateCheck'
export { EXPORT_FORMATS, EXPORT_WHATS, Exporter, ExportError, isExportFormat, isExportWhat, isOfARun, notExportedAs, PARTS_OF_A_PICTURE, SHAPES_OF_A_PICTURE } from './render'
export type { ExportedFile, ExporterOptions, ExportFormat, ExportRequestOptions, ExportWhat } from './render'
export { readRunAsked } from './runs'
export { cameraAsSent, cameraRead } from './cameraRead'
export { NAMES_OF_THE_FLAT_VIEW } from './optionsUnused'
export { makeSheet, readSheetOptions, SHEET_CELLS_AT_MOST, SHEET_OPTIONS, viewsSaid } from './sheet'
export type { CellAsked, Sheet, SheetCell, SheetOptions } from './sheet'
export { diagramFile, diagramsAmong, refuseLyingTwice, refuseSecondFile, slugify, Workspace, WorkspaceError } from './workspace'
export type { ChangeEvent, DiagramInfo, NewDiagram, StoredDiagram, WorkspaceErrorCode, WriteOptions } from './workspace'
