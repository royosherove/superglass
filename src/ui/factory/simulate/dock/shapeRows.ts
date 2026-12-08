/**
 * The rows of the table "Shapes", the product's one table of shapes (docs/design/ai-factory-spec.md, 10.4).
 * The table's pure half is src/factory/simulate/shapeRows.ts (no pure folder imports
 * a file under src/ui, and a view that is added from a description reads the same table: src/extend/view). This
 * file hands it on under the names it always had, so the dock, its test and every other reader stay as they are.
 */
export * from '../../../../factory/simulate/shapeRows'
export type { Ending, ShapeCells, ShapeColumn, ShapeColumnInfo, ShapeRow, ShapeWas } from '../../../../factory/simulate/shapeRows'
