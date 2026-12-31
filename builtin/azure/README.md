# Azure services

Azure's services as shapes drawn by Superglass: code, data, networks, identity, monitoring and AI.

**When to use it.** When a system runs on Azure. For the frames round it, see Cloud; for the general shapes, see Architecture.

**How the shapes go together.** A request comes through Front Door, API Management or a Load Balancer to App Service, Functions, Container Apps or Kubernetes
Service. The code uses Blob Storage, SQL Database, Cosmos DB and Service Bus and takes its secrets from Key Vault.

- Pack `azure`: 42 shapes, in the categories Triggers (`superglass catalogue --group Triggers`), Workflows (`--group Workflows`), Models (`--group Models`),
  Tools (`--group Tools`), CI/CD (`--group CI/CD`), Environments (`--group Environments`), Access and safety (`--group "Access and safety"`), Flow
  (`--group Flow`) and Architecture (`--group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Azure services.
- In the advanced UI: the Library, under Azure services.
- From a terminal: `superglass catalogue --pack azure` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept azure-app-service`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"azure-app-service"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "azure"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- A model here usually goes with: Gateway in front (`llm-gateway`). A trigger here usually goes with: Agent (`agent`), Guardrail (`guardrail`).
- Packs with shapes of the same categories: [Abstract bindings](../abstract/README.md), [Access and safety](../access-and-safety/README.md),
  [Architecture](../architecture/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [CI/CD](../ci-cd/README.md),
  [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md),
  [Data platforms](../data-platforms/README.md), [Environments](../environments/README.md), [Everyday things](../everyday/README.md), [Flow](../flow/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Models](../models/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Strands](../strands/README.md), [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md), [Tools](../tools/README.md),
  [Triggers](../triggers/README.md), [Workflows](../workflows/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Azure App Service** (`azure-app-service`): A web app or an API that Azure runs for you.
  - Outline: rounded box. Category: Architecture. Label: App Service.
- **Azure Functions** (`azure-functions`): Code that runs on Azure when an event or a request comes in.
  - Outline: rounded box. Category: Architecture. Label: Functions.
- **Azure Kubernetes Service** (`azure-kubernetes-service`): A Kubernetes cluster that Azure runs: containers on a group of machines.
  - Outline: rounded box. Category: Architecture. Label: Kubernetes Service. Also found by: aks.
- **Azure Container Apps** (`azure-container-apps`): Containers that Azure runs and scales without a cluster of your own.
  - Outline: rounded box. Category: Architecture. Label: Container Apps.
- **Azure Blob Storage** (`azure-blob-storage`): Object storage on Azure: files of any size kept in containers.
  - Outline: box. Category: Architecture. Label: Blob Storage.
- **Azure SQL Database** (`azure-sql-database`): A relational database on Azure, queried with SQL.
  - Outline: cylinder. Category: Architecture. Label: SQL Database.
- **Azure Cosmos DB** (`azure-cosmos-db`): A database of JSON documents on Azure, spread over regions.
  - Outline: cylinder. Category: Architecture. Label: Cosmos DB.
- **Azure Service Bus** (`azure-service-bus`): Queues and topics on Azure that pass messages between services.
  - Outline: pipe. Category: Architecture. Label: Service Bus.
- **Azure Front Door** (`azure-front-door`): A global entry point on Azure that sends each request to the nearest app that is up.
  - Outline: hexagon. Category: Architecture. Label: Front Door.
- **Azure Load Balancer** (`azure-load-balancer`): Spreads network traffic on Azure over several servers.
  - Outline: hexagon. Category: Architecture. Label: Load Balancer.
- **Azure API Management** (`azure-api-management`): A gateway on Azure in front of APIs: keys, limits and rules in one place.
  - Outline: hexagon. Category: Architecture. Label: API Management.
- **Azure Key Vault** (`azure-key-vault`): Secrets, keys and certificates kept safe on Azure.
  - Outline: cylinder. Category: Access and safety. Label: Key Vault.
- **Azure Virtual Machines** (`azure-virtual-machines`): A virtual machine on Azure.
  - Outline: box. Category: Environments. Label: Virtual Machines.
- **Azure Virtual Machine Scale Sets** (`azure-virtual-machine-scale-sets`): A group of identical virtual machines on Azure that grows and shrinks with load.
  - Outline: rounded box. Category: Architecture. Label: Virtual Machine Scale Sets. Also found by: vmss.
- **Azure Static Web Apps** (`azure-static-web-apps`): A website of static files on Azure, built and put up from a repository.
  - Outline: rounded box. Category: Architecture. Label: Static Web Apps. Starts work when a diagram runs.
- **Azure Container Instances** (`azure-container-instances`): A single container run on Azure with no cluster to manage.
  - Outline: box. Category: Environments. Label: Container Instances.
- **Azure Container Registry** (`azure-container-registry`): Keeps container images on Azure, by name and version.
  - Outline: cylinder. Category: CI/CD. Label: Container Registry.
- **Azure Batch** (`azure-batch`): Runs many jobs side by side on a pool of machines on Azure.
  - Outline: rounded box. Category: Flow. Label: Batch.
- **Azure Files** (`azure-files`): File shares on Azure that several machines mount at once.
  - Outline: box. Category: Architecture. Label: Files.
- **Azure Queue Storage** (`azure-queue-storage`): A simple queue on Azure: messages wait until a worker takes them.
  - Outline: pipe. Category: Architecture. Label: Queue Storage.
- **Azure Disk Storage** (`azure-disk-storage`): Managed disks on Azure for virtual machines, kept apart from the machine.
  - Outline: box. Category: Architecture. Label: Disk Storage.
- **Azure Database for PostgreSQL** (`azure-database-for-postgresql`): A PostgreSQL database that Azure runs for you.
  - Outline: cylinder. Category: Architecture. Label: Database for PostgreSQL.
- **Azure Database for MySQL** (`azure-database-for-mysql`): A MySQL database that Azure runs for you.
  - Outline: cylinder. Category: Architecture. Label: Database for MySQL.
- **Azure Managed Redis** (`azure-managed-redis`): An in-memory cache on Azure that answers before the database is asked.
  - Outline: cylinder. Category: Architecture. Label: Managed Redis.
- **Azure Event Hubs** (`azure-event-hubs`): A stream of events on Azure that many readers follow in order.
  - Outline: pipe. Category: Architecture. Label: Event Hubs.
- **Azure Event Grid** (`azure-event-grid`): Carries events on Azure from where each happens to whatever listens for them.
  - Outline: ellipse. Category: Triggers. Label: Event Grid. Starts work when a diagram runs.
- **Azure Logic Apps** (`azure-logic-apps`): A workflow on Azure: steps that run in order once an event starts them.
  - Outline: rounded box. Category: Workflows. Label: Logic Apps.
- **Azure Virtual Network** (`azure-virtual-network`): A private network of your own on Azure that your services join.
  - Outline: rounded box. Category: Architecture. Label: Virtual Network.
- **Azure Application Gateway** (`azure-application-gateway`): A gateway on Azure for web traffic that sends each request to the service that answers it.
  - Outline: hexagon. Category: Architecture. Label: Application Gateway.
- **Azure DNS** (`azure-dns`): Domain names on Azure and the addresses that they stand for.
  - Outline: hexagon. Category: Architecture. Label: DNS.
- **Azure Firewall** (`azure-firewall`): A managed firewall on Azure for the traffic of a virtual network.
  - Outline: hexagon. Category: Access and safety. Label: Firewall. Ends as allowed or denied when a diagram runs.
- **Azure VPN Gateway** (`azure-vpn-gateway`): Encrypted tunnels over the internet between your own network and Azure.
  - Outline: rounded box. Category: Architecture. Label: VPN Gateway.
- **Azure ExpressRoute** (`azure-expressroute`): A private line from your own network to Azure, not over the internet.
  - Outline: rounded box. Category: Architecture. Label: ExpressRoute.
- **Azure Private Link** (`azure-private-link`): Reaches a service on Azure from inside your network, not over the internet.
  - Outline: rounded box. Category: Architecture. Label: Private Link.
- **Microsoft Entra ID** (`azure-entra-id`): Sign-in and a directory for people and apps: who someone is and what they may reach.
  - Outline: hexagon. Category: Access and safety. Label: Entra ID. Ends as allowed or denied when a diagram runs.
- **Azure Managed Identities** (`azure-managed-identities`): An identity for a service on Azure, so that it needs no secret to reach another.
  - Outline: hexagon. Category: Access and safety. Label: Managed Identities. Ends as allowed or denied when a diagram runs.
- **Azure Monitor** (`azure-monitor`): Metrics, logs and alerts gathered from everything that runs on Azure.
  - Outline: box. Category: CI/CD. Label: Monitor.
- **Azure Application Insights** (`azure-application-insights`): Follows each request through an app on Azure to where it is slow or fails.
  - Outline: box. Category: Tools. Label: Application Insights.
- **Azure Log Analytics** (`azure-log-analytics`): A workspace on Azure that keeps logs and answers questions about them.
  - Outline: box. Category: CI/CD. Label: Log Analytics.
- **Microsoft Foundry** (`azure-foundry`): Where AI apps and agents are built on Azure, with models, tools and a record of each run.
  - Outline: rounded box. Category: Models. Label: Foundry.
- **Azure Machine Learning** (`azure-machine-learning`): Trains machine-learning models on Azure and deploys them.
  - Outline: rounded box. Category: Models. Label: Machine Learning.
- **Azure Data Factory** (`azure-data-factory`): Moves data between stores on Azure and reshapes it.
  - Outline: rounded box. Category: Architecture. Label: Data Factory.

Microsoft, Azure and the names of the Azure services are trademarks of the Microsoft group of companies. PostgreSQL and MySQL are names of others, trademarks of
their own owners. The shapes in this pack are Superglass's own drawings, not Microsoft's icons. Superglass is not affiliated with Microsoft or endorsed by it.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
