# Data platforms

Shapes for data lakes and analytics: recordings, Parquet files, table formats, five platforms and eight general shapes.

**When to use it.** When a drawing shows how data gets from recordings or files into tables, or any other data lake or log analytics. It goes with AWS S3, AWS
Glue and AWS Athena.

**How the shapes go together.** A Signal catalog decodes MDF recordings into Parquet files in a Data lake. An Ingestion job loads them into a platform's tables;
a Query engine reads them in place, using a Data catalog. A Dashboard or a Notebook reads the tables.

- Pack `data-platforms`: 25 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Data platforms.
- In the advanced UI: the Library, under Data platforms.
- From a terminal: `superglass catalogue --pack data-platforms` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept data-catalog`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"data-catalog"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "data-platforms"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Everyday things](../everyday/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Data catalog** (`data-catalog`): Says where each table is and what its columns are: a metastore.
  - Outline: rounded box. Also found by: hive unity.
- **Ingestion job** (`ingestion-job`): A job of your own that loads or transforms data on a schedule.
  - Outline: rounded box. Also found by: airflow dbt etl.
- **Topic** (`topic`): A named stream that producers append to and consumers read in order.
  - Outline: pipe. Also found by: kafka.
- **Query engine** (`query-engine`): Runs SQL over files where they lie, without loading them.
  - Outline: rounded box. Also found by: trino duckdb.
- **Data warehouse** (`data-warehouse`): A database built for analytics over large tables.
  - Outline: cylinder. Also found by: dwh.
- **Dashboard** (`dashboard`): Charts and figures on one screen, where the analytics reach a person.
  - Outline: rounded box.
- **Notebook** (`notebook`): Where an analyst works on data: text, code and results in cells.
  - Outline: sticky note. Also found by: jupyter.
- **Data lake** (`data-lake`): A frame round the files and tables that one lake holds.
  - Outline: zone, which holds other shapes.
- **ClickHouse** (`clickhouse`): A column-store database built for analytics over very many rows.
  - Outline: cylinder. Also found by: olap column store.
- **ClickHouse table** (`clickhouse-table`): A table in ClickHouse (MergeTree): one shape for each table.
  - Outline: rounded box.
- **Databricks** (`databricks`): The lakehouse platform: one workspace.
  - Outline: cylinder. Also found by: spark.
- **Databricks managed table** (`databricks-managed-table`): A Delta table that Unity Catalog manages.
  - Outline: rounded box.
- **Databricks foreign catalog** (`databricks-foreign-catalog`): Tables of another catalog, such as Glue or Hive, that Unity Catalog reads in place.
  - Outline: rounded box.
- **Azure Data Explorer** (`azure-data-explorer`): A database for logs and time series, also called Kusto or ADX.
  - Outline: cylinder.
- **Azure Data Explorer table** (`azure-data-explorer-table`): A table in Azure Data Explorer (ADX): its own, or an external table over files.
  - Outline: rounded box.
- **Iceberg table** (`iceberg-table`): A table in Apache Iceberg: data files and metadata, read in place by many engines and platforms.
  - Outline: rounded box. Also found by: open format.
- **Delta table** (`delta-table`): A Delta Lake table: data files with a log of changes, an open table format.
  - Outline: rounded box.
- **Parquet files** (`parquet-files`): A folder or prefix of Apache Parquet files: one dataset kept in columns.
  - Outline: sticky note. Also found by: columnar.
- **MDF recording** (`mdf-recording`): Measurement recordings in ASAM MDF (MF4) from vehicles or test benches, such as CAN logs.
  - Outline: sticky note.
- **Signal catalog** (`signal-catalog`): A mapping from raw frames to named signals: a DBC, an ARXML or a list of signals.
  - Outline: sticky note. Also found by: database.
- **Dataset** (`dataset`): A data file or a set of files, where no shape for its format fits.
  - Outline: sticky note.
- **Edelbyte** (`edelbyte`): A unified data platform for real-time applications, AI and analytics.
  - Outline: cylinder.
- **Edelbyte table** (`edelbyte-table`): A table in Edelbyte that ingestion jobs fill.
  - Outline: rounded box.
- **Edelbyte lake table** (`edelbyte-lake-table`): A table in Edelbyte over lake data, read where it lies through a catalog entry, not loaded.
  - Outline: rounded box.
- **Snowflake** (`snowflake`): A cloud data platform: a warehouse for data, analytics and AI.
  - Outline: cylinder.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
