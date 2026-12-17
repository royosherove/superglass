# Data platforms

Shapes for data-lake and analytics drawings: recordings, Parquet files, open table formats and four data platforms.

**When to use it.** When a drawing shows how data gets from recordings or files into tables, or any other data lake or log analytics. It goes with AWS S3, AWS
Glue and AWS Athena.

**How the shapes go together.** A Signal catalog decodes MDF recordings into Parquet files. Edelbyte, ClickHouse, Databricks managed and Azure Data Explorer
tables load them. An Iceberg table reads them in place: Edelbyte lake table, Databricks foreign catalog, AWS Glue.

- Pack `data-platforms`: 16 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Data platforms.
- From a terminal: `superglass catalogue --pack data-platforms` prints this page.
- By id: `superglass add-shape <diagram> --concept clickhouse`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "clickhouse" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Google Cloud services](../gcp/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md),
  [Files and programs](../programs/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **ClickHouse** (`clickhouse`): A column-store database built for analytics over very many rows.
  - Outline: cylinder. Also found in the app by: olap column store.
- **ClickHouse table** (`clickhouse-table`): A table in ClickHouse (MergeTree): one shape for each table.
  - Outline: rounded box.
- **Databricks** (`databricks`): The lakehouse platform: one workspace.
  - Outline: cylinder. Also found in the app by: spark.
- **Databricks managed table** (`databricks-managed-table`): A Delta table that Unity Catalog manages.
  - Outline: rounded box.
- **Databricks foreign catalog** (`databricks-foreign-catalog`): Tables of another catalog, such as Glue or Hive, that Unity Catalog reads in place.
  - Outline: rounded box.
- **Azure Data Explorer** (`azure-data-explorer`): A database for logs and time series, also called Kusto or ADX.
  - Outline: cylinder.
- **Azure Data Explorer table** (`azure-data-explorer-table`): A table in Azure Data Explorer (ADX): its own, or an external table over files.
  - Outline: rounded box.
- **Iceberg table** (`iceberg-table`): A table in Apache Iceberg: data files and metadata, read in place by many engines and platforms.
  - Outline: rounded box. Also found in the app by: open format.
- **Delta table** (`delta-table`): A Delta Lake table: data files with a log of changes, an open table format.
  - Outline: rounded box.
- **Parquet files** (`parquet-files`): A folder or prefix of Apache Parquet files: one dataset kept in columns.
  - Outline: sticky note. Also found in the app by: columnar.
- **MDF recording** (`mdf-recording`): Measurement recordings in ASAM MDF (MF4) from vehicles or test benches, such as CAN logs.
  - Outline: sticky note.
- **Signal catalog** (`signal-catalog`): A mapping from raw frames to named signals: a DBC, an ARXML or a list of signals.
  - Outline: sticky note. Also found in the app by: database.
- **Dataset** (`dataset`): A data file or a set of files, where no shape for its format fits.
  - Outline: sticky note.
- **Edelbyte** (`edelbyte`): A unified data platform for real-time applications, AI and analytics.
  - Outline: cylinder.
- **Edelbyte table** (`edelbyte-table`): A table in Edelbyte that ingestion jobs fill.
  - Outline: rounded box.
- **Edelbyte lake table** (`edelbyte-lake-table`): A table in Edelbyte over lake data, read where it lies through a catalog entry, not loaded.
  - Outline: rounded box.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
