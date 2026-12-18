# Azure services

Azure's services as shapes drawn by Superglass: code, where it keeps things and what stands in front.

**When to use it.** When a system runs on Azure. For the frames round it, see Cloud; for the general shapes, see Architecture.

**How the shapes go together.** A request comes through Front Door, API Management or a Load Balancer to App Service, Functions, Container Apps or Kubernetes
Service. The code uses Blob Storage, SQL Database, Cosmos DB and Service Bus and takes its secrets from Key Vault.

- Pack `azure`: 12 shapes, in the categories Access and safety (`superglass catalogue --group "Access and safety"`) and Architecture (`--group Architecture`).
  `--group` lists a whole category, from every pack.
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
- Packs with shapes of the same categories: [Abstract bindings](../abstract/README.md), [Access and safety](../access-and-safety/README.md),
  [Architecture](../architecture/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data platforms](../data-platforms/README.md), [Google Cloud services](../gcp/README.md), [Network](../network/README.md),
  [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Azure Key Vault is in the category Architecture.

- **Azure App Service** (`azure-app-service`): A web app or an API that Azure runs for you.
  - Outline: rounded box. Label: App Service.
- **Azure Functions** (`azure-functions`): Code that runs on Azure when an event or a request comes in.
  - Outline: rounded box. Label: Functions.
- **Azure Kubernetes Service** (`azure-kubernetes-service`): A Kubernetes cluster that Azure runs: containers on a group of machines.
  - Outline: rounded box. Label: Kubernetes Service. Also found by: aks.
- **Azure Container Apps** (`azure-container-apps`): Containers that Azure runs and scales without a cluster of your own.
  - Outline: rounded box. Label: Container Apps.
- **Azure Blob Storage** (`azure-blob-storage`): Object storage on Azure: files of any size kept in containers.
  - Outline: box. Label: Blob Storage.
- **Azure SQL Database** (`azure-sql-database`): A relational database on Azure, queried with SQL.
  - Outline: cylinder. Label: SQL Database.
- **Azure Cosmos DB** (`azure-cosmos-db`): A database of JSON documents on Azure, spread over regions.
  - Outline: cylinder. Label: Cosmos DB.
- **Azure Service Bus** (`azure-service-bus`): Queues and topics on Azure that pass messages between services.
  - Outline: pipe. Label: Service Bus.
- **Azure Front Door** (`azure-front-door`): A global entry point on Azure that sends each request to the nearest app that is up.
  - Outline: hexagon. Label: Front Door.
- **Azure Load Balancer** (`azure-load-balancer`): Spreads network traffic on Azure over several servers.
  - Outline: hexagon. Label: Load Balancer.
- **Azure API Management** (`azure-api-management`): A gateway on Azure in front of APIs: keys, limits and rules in one place.
  - Outline: hexagon. Label: API Management.
- **Azure Key Vault** (`azure-key-vault`): Secrets, keys and certificates kept safe on Azure.
  - Outline: cylinder. Category: Access and safety. Label: Key Vault.

Microsoft, Azure and the names of the Azure services are trademarks of the Microsoft group of companies. The shapes in this pack are Superglass's own drawings,
not Microsoft's icons. Superglass is not affiliated with Microsoft or endorsed by it.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
