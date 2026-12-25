# Google Cloud services

Google Cloud's services as shapes drawn by Superglass: code, where it keeps things and what stands in front.

**When to use it.** When a system runs on Google Cloud. For the frames round it, see Cloud; for the general shapes, see Architecture.

**How the shapes go together.** A request comes through Cloud DNS, Cloud Load Balancing and Cloud CDN to Cloud Run, Kubernetes Engine or Compute Engine. The
code uses Cloud Storage, Cloud SQL and Firestore and sends messages by Pub/Sub. BigQuery holds data for reports.

- Pack `gcp`: 22 shapes, in the categories Environments (`superglass catalogue --group Environments`), Flow (`--group Flow`) and Architecture
  (`--group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Google Cloud services.
- In the advanced UI: the Library, under Google Cloud services.
- From a terminal: `superglass catalogue --pack gcp` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept gcp-cloud-run`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"gcp-cloud-run"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "gcp"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same categories: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md), [Environments](../environments/README.md), [Flow](../flow/README.md),
  [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md), [Network](../network/README.md),
  [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md), [Text blocks](../text-blocks/README.md),
  [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Google Cloud Compute Engine and Google Cloud Batch is in the category Architecture.

- **Google Cloud Run** (`gcp-cloud-run`): Containers that Google Cloud runs and scales when requests come in.
  - Outline: rounded box. Label: Cloud Run. Also found by: gcp.
- **Google Cloud Run functions** (`gcp-cloud-run-functions`): Code that runs on Google Cloud when an event or a request comes in.
  - Outline: rounded box. Label: Cloud Run functions. Also found by: gcp.
- **Google Kubernetes Engine** (`gcp-kubernetes-engine`): A Kubernetes cluster that Google Cloud runs: containers on a group of machines.
  - Outline: rounded box. Label: Kubernetes Engine. Also found by: gke gcp.
- **Google Cloud Compute Engine** (`gcp-compute-engine`): A virtual machine on Google Cloud.
  - Outline: box. Category: Environments. Label: Compute Engine. Also found by: gcp.
- **Google Cloud Storage** (`gcp-cloud-storage`): Object storage on Google Cloud: files of any size kept in buckets.
  - Outline: box. Label: Cloud Storage. Also found by: gcp.
- **Google Cloud SQL** (`gcp-cloud-sql`): A relational database on Google Cloud, queried with SQL.
  - Outline: cylinder. Label: Cloud SQL. Also found by: gcp.
- **Google Cloud Firestore** (`gcp-firestore`): A database of documents on Google Cloud, kept in collections.
  - Outline: cylinder. Label: Firestore. Also found by: gcp.
- **Google Cloud BigQuery** (`gcp-bigquery`): A data warehouse on Google Cloud for queries over very large tables.
  - Outline: cylinder. Label: BigQuery. Also found by: gcp.
- **Google Cloud Pub/Sub** (`gcp-pubsub`): Topics on Google Cloud that send each message to every subscriber.
  - Outline: pipe. Label: Pub/Sub. Also found by: gcp.
- **Google Cloud Load Balancing** (`gcp-cloud-load-balancing`): Spreads incoming traffic on Google Cloud over several servers.
  - Outline: hexagon. Label: Cloud Load Balancing. Also found by: gcp.
- **Google Cloud CDN** (`gcp-cloud-cdn`): Copies of your content kept near the people who ask for it, on Google's network.
  - Outline: hexagon. Label: Cloud CDN. Also found by: gcp.
- **Google Cloud DNS** (`gcp-cloud-dns`): Domain names on Google Cloud, answered as addresses.
  - Outline: hexagon. Label: Cloud DNS. Also found by: gcp.
- **Google Cloud App Engine** (`gcp-app-engine`): A web app or an API that Google Cloud runs and scales for you.
  - Outline: rounded box. Label: App Engine. Also found by: gcp.
- **Google Cloud Batch** (`gcp-batch`): Runs many jobs side by side on machines that Google Cloud starts and stops.
  - Outline: rounded box. Category: Flow. Label: Batch. Also found by: gcp.
- **Google Cloud Hyperdisk** (`gcp-hyperdisk`): Block storage on Google Cloud: disks for machines, each with the speed that you set.
  - Outline: box. Label: Hyperdisk. Also found by: gcp.
- **Google Cloud Filestore** (`gcp-filestore`): File shares on Google Cloud that several machines mount at once.
  - Outline: box. Label: Filestore. Also found by: gcp.
- **Google Cloud Spanner** (`gcp-spanner`): A relational database on Google Cloud that spreads over regions and stays consistent.
  - Outline: cylinder. Label: Spanner. Also found by: gcp.
- **Google Cloud AlloyDB** (`gcp-alloydb`): A relational database on Google Cloud for transactions, with answers over very large sets.
  - Outline: cylinder. Label: AlloyDB. Also found by: gcp.
- **Google Cloud Bigtable** (`gcp-bigtable`): A database on Google Cloud for very large sets of data: each row is asked for by its key.
  - Outline: cylinder. Label: Bigtable. Also found by: gcp.
- **Google Cloud Memorystore** (`gcp-memorystore`): An in-memory cache on Google Cloud that answers before the database is asked.
  - Outline: cylinder. Label: Memorystore. Also found by: gcp.
- **Google Cloud Dataflow** (`gcp-dataflow`): Works on data on Google Cloud as it streams in or in batches, step by step.
  - Outline: rounded box. Label: Dataflow. Also found by: gcp.
- **Google Cloud Dataproc** (`gcp-dataproc`): Clusters of machines on Google Cloud that work through very large sets of data.
  - Outline: rounded box. Label: Dataproc. Also found by: gcp.

Google Cloud and the names of its services are trademarks of Google. The shapes in this pack are Superglass's own drawings, not Google's icons. Superglass is
not affiliated with Google or endorsed by it.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
