# Google Cloud services

Google Cloud's services as shapes drawn by Superglass: code, data, tasks, schedules, steps and what stands in front.

**When to use it.** When a system runs on Google Cloud. For the frames round it, see Cloud; for the general shapes, see Architecture.

**How the shapes go together.** A request comes through Cloud DNS, Cloud Load Balancing and Cloud CDN to Cloud Run, Kubernetes Engine or Compute Engine. The
code uses Cloud Storage, Cloud SQL and Firestore and sends messages by Pub/Sub. BigQuery holds data for reports.

- Pack `gcp`: 38 shapes, in the categories Triggers (`superglass catalogue --group Triggers`), Workflows (`--group Workflows`), Models (`--group Models`), CI/CD
  (`--group CI/CD`), Environments (`--group Environments`), Access and safety (`--group "Access and safety"`), Flow (`--group Flow`) and Architecture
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
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- A model here usually goes with: Gateway in front (`llm-gateway`). A trigger here usually goes with: Agent (`agent`), Guardrail (`guardrail`).
- Packs with shapes of the same categories: [Abstract bindings](../abstract/README.md), [Access and safety](../access-and-safety/README.md),
  [Architecture](../architecture/README.md), [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md),
  [CI/CD](../ci-cd/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md),
  [Data platforms](../data-platforms/README.md), [Environments](../environments/README.md), [Everyday things](../everyday/README.md), [Flow](../flow/README.md),
  [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md), [Models](../models/README.md), [Network](../network/README.md),
  [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md), [Text blocks](../text-blocks/README.md),
  [Threat modelling](../threat/README.md), [Triggers](../triggers/README.md), [Workflows](../workflows/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Google Cloud Run** (`gcp-cloud-run`): Containers that Google Cloud runs and scales when requests come in.
  - Outline: rounded box. Category: Architecture. Label: Cloud Run. Also found by: gcp.
- **Google Cloud Run functions** (`gcp-cloud-run-functions`): Code that runs on Google Cloud when an event or a request comes in.
  - Outline: rounded box. Category: Architecture. Label: Cloud Run functions. Also found by: gcp.
- **Google Kubernetes Engine** (`gcp-kubernetes-engine`): A Kubernetes cluster that Google Cloud runs: containers on a group of machines.
  - Outline: rounded box. Category: Architecture. Label: Kubernetes Engine. Also found by: gke gcp.
- **Google Cloud Compute Engine** (`gcp-compute-engine`): A virtual machine on Google Cloud.
  - Outline: box. Category: Environments. Label: Compute Engine. Also found by: gcp.
- **Google Cloud Storage** (`gcp-cloud-storage`): Object storage on Google Cloud: files of any size kept in buckets.
  - Outline: box. Category: Architecture. Label: Cloud Storage. Also found by: gcp.
- **Google Cloud SQL** (`gcp-cloud-sql`): A relational database on Google Cloud, queried with SQL.
  - Outline: cylinder. Category: Architecture. Label: Cloud SQL. Also found by: gcp.
- **Google Cloud Firestore** (`gcp-firestore`): A database of documents on Google Cloud, kept in collections.
  - Outline: cylinder. Category: Architecture. Label: Firestore. Also found by: gcp.
- **Google Cloud BigQuery** (`gcp-bigquery`): A data warehouse on Google Cloud for queries over very large tables.
  - Outline: cylinder. Category: Architecture. Label: BigQuery. Also found by: gcp.
- **Google Cloud Pub/Sub** (`gcp-pubsub`): Topics on Google Cloud that send each message to every subscriber.
  - Outline: pipe. Category: Architecture. Label: Pub/Sub. Also found by: gcp.
- **Google Cloud Load Balancing** (`gcp-cloud-load-balancing`): Spreads incoming traffic on Google Cloud over several servers.
  - Outline: hexagon. Category: Architecture. Label: Cloud Load Balancing. Also found by: gcp.
- **Google Cloud CDN** (`gcp-cloud-cdn`): Copies of your content kept near the people who ask for it, on Google's network.
  - Outline: hexagon. Category: Architecture. Label: Cloud CDN. Also found by: gcp.
- **Google Cloud DNS** (`gcp-cloud-dns`): Domain names on Google Cloud, answered as addresses.
  - Outline: hexagon. Category: Architecture. Label: Cloud DNS. Also found by: gcp.
- **Google Cloud App Engine** (`gcp-app-engine`): A web app or an API that Google Cloud runs and scales for you.
  - Outline: rounded box. Category: Architecture. Label: App Engine. Also found by: gcp.
- **Google Cloud Batch** (`gcp-batch`): Runs many jobs side by side on machines that Google Cloud starts and stops.
  - Outline: rounded box. Category: Flow. Label: Batch. Also found by: gcp.
- **Google Cloud Hyperdisk** (`gcp-hyperdisk`): Block storage on Google Cloud: disks for machines, each with the speed that you set.
  - Outline: box. Category: Architecture. Label: Hyperdisk. Also found by: gcp.
- **Google Cloud Filestore** (`gcp-filestore`): File shares on Google Cloud that several machines mount at once.
  - Outline: box. Category: Architecture. Label: Filestore. Also found by: gcp.
- **Google Cloud Spanner** (`gcp-spanner`): A relational database on Google Cloud that spreads over regions and stays consistent.
  - Outline: cylinder. Category: Architecture. Label: Spanner. Also found by: gcp.
- **Google Cloud AlloyDB** (`gcp-alloydb`): A relational database on Google Cloud for transactions, with answers over very large sets.
  - Outline: cylinder. Category: Architecture. Label: AlloyDB. Also found by: gcp.
- **Google Cloud Bigtable** (`gcp-bigtable`): A database on Google Cloud for very large sets of data: each row is asked for by its key.
  - Outline: cylinder. Category: Architecture. Label: Bigtable. Also found by: gcp.
- **Google Cloud Memorystore** (`gcp-memorystore`): An in-memory cache on Google Cloud that answers before the database is asked.
  - Outline: cylinder. Category: Architecture. Label: Memorystore. Also found by: gcp.
- **Google Cloud Dataflow** (`gcp-dataflow`): Works on data on Google Cloud as it streams in or in batches, step by step.
  - Outline: rounded box. Category: Architecture. Label: Dataflow. Also found by: gcp.
- **Google Cloud Dataproc** (`gcp-dataproc`): Clusters of machines on Google Cloud that work through very large sets of data.
  - Outline: rounded box. Category: Architecture. Label: Dataproc. Also found by: gcp.
- **Google Cloud Tasks** (`gcp-cloud-tasks`): A queue on Google Cloud: each task waits until a worker is called with it.
  - Outline: pipe. Category: Architecture. Label: Cloud Tasks. Also found by: gcp.
- **Google Cloud Scheduler** (`gcp-cloud-scheduler`): Calls a service on Google Cloud at the times that you set.
  - Outline: ellipse. Category: Triggers. Label: Cloud Scheduler. Starts work when a diagram runs. Also found by: gcp.
- **Google Cloud Workflows** (`gcp-workflows`): Steps on Google Cloud that call services, wait and try again.
  - Outline: rounded box. Category: Workflows. Label: Workflows. Also found by: gcp.
- **Google Cloud Apigee** (`gcp-apigee`): APIs on Google Cloud with keys, quotas and rules for every call.
  - Outline: hexagon. Category: Architecture. Label: Apigee. Also found by: gcp.
- **Google Cloud Armor** (`gcp-cloud-armor`): Filters requests on Google Cloud by rules before they reach an app.
  - Outline: hexagon. Category: Access and safety. Label: Cloud Armor. Ends as allowed or denied when a diagram runs. Also found by: gcp.
- **Google Cloud Interconnect** (`gcp-cloud-interconnect`): A direct line between your own network and Google Cloud.
  - Outline: rounded box. Category: Architecture. Label: Cloud Interconnect. Also found by: gcp.
- **Google Cloud VPN** (`gcp-cloud-vpn`): An encrypted tunnel between your own network and Google Cloud.
  - Outline: rounded box. Category: Architecture. Label: Cloud VPN. Also found by: gcp.
- **Google Cloud Secret Manager** (`gcp-secret-manager`): Keeps passwords, certificates and other secrets on Google Cloud.
  - Outline: cylinder. Category: Access and safety. Label: Secret Manager. Also found by: gcp.
- **Google Cloud KMS** (`gcp-cloud-kms`): Makes and keeps the keys that encrypt data on Google Cloud.
  - Outline: cylinder. Category: Access and safety. Label: Cloud KMS. Also found by: gcp.
- **Google Cloud Security Command Center** (`gcp-security-command-center`): Checks the security of everything that runs on Google Cloud.
  - Outline: box. Category: Access and safety. Label: Security Command Center. Also found by: gcp.
- **Google Cloud Monitoring** (`gcp-cloud-monitoring`): Metrics and alerts for everything that runs on Google Cloud.
  - Outline: box. Category: CI/CD. Label: Cloud Monitoring. Also found by: gcp.
- **Google Cloud Logging** (`gcp-cloud-logging`): Keeps the logs of everything that runs on Google Cloud.
  - Outline: box. Category: CI/CD. Label: Cloud Logging. Also found by: gcp.
- **Google Cloud Gemini platform** (`gcp-vertex-ai`): Runs and tunes AI models on Google Cloud, known before as Vertex AI.
  - Outline: rounded box. Category: Models. Label: Gemini platform. Also found by: gcp.
- **Google Cloud VPC** (`gcp-virtual-private-cloud`): A private network of your own on Google Cloud.
  - Outline: rounded box. Category: Architecture. Label: Cloud VPC. Also found by: gcp.
- **Google Cloud IAM** (`gcp-identity-and-access-management`): Says who may do what on Google Cloud, by their roles.
  - Outline: hexagon. Category: Access and safety. Label: Cloud IAM. Ends as allowed or denied when a diagram runs. Also found by: gcp.
- **Google Cloud NAT** (`gcp-cloud-nat`): The way out to the internet for private machines on Google Cloud.
  - Outline: rounded box. Category: Architecture. Label: Cloud NAT. Also found by: gcp.

Google Cloud and the names of its services are trademarks of Google. The shapes in this pack are Superglass's own drawings, not Google's icons. Superglass is
not affiliated with Google or endorsed by it.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
