/**
 * The shapes of the packs that name one cloud maker's services (builtin/cloudflare, builtin/azure, builtin/gcp), each by its id with the name
 * a person types and the AWS shape that is its twin: it does in a run what its twin does. `twin` is null for a
 * service that AWS has no twin of. The one table that the rows about them read: one more shape joins by one line.
 */
export const MAKER_SHAPES: readonly { id: string; name: string; twin: string | null }[] = [
  { id: 'cloudflare-workers', name: 'Cloudflare Workers', twin: 'aws-lambda' },
  { id: 'cloudflare-pages', name: 'Cloudflare Pages', twin: 'aws-app-runner' },
  { id: 'cloudflare-r2', name: 'Cloudflare R2', twin: 'aws-simple-storage-service' },
  { id: 'cloudflare-d1', name: 'Cloudflare D1', twin: 'aws-rds' },
  { id: 'cloudflare-kv', name: 'Cloudflare KV', twin: 'aws-dynamodb' },
  { id: 'cloudflare-durable-objects', name: 'Cloudflare Durable Objects', twin: null },
  { id: 'cloudflare-queues', name: 'Cloudflare Queues', twin: 'aws-simple-queue-service' },
  { id: 'cloudflare-dns', name: 'Cloudflare DNS', twin: 'aws-route-53' },
  { id: 'cloudflare-cdn', name: 'Cloudflare CDN', twin: 'aws-cloudfront' },
  { id: 'cloudflare-load-balancing', name: 'Cloudflare Load Balancing', twin: 'aws-elastic-load-balancing' },
  { id: 'cloudflare-waf', name: 'Cloudflare WAF', twin: 'aws-waf' },
  { id: 'cloudflare-tunnel', name: 'Cloudflare Tunnel', twin: 'aws-site-to-site-vpn' },
  { id: 'cloudflare-containers', name: 'Cloudflare Containers', twin: 'aws-elastic-container-service' },
  { id: 'cloudflare-agents', name: 'Cloudflare Agents', twin: 'aws-bedrock-agentcore-runtime' },
  { id: 'cloudflare-vectorize', name: 'Cloudflare Vectorize', twin: 'aws-opensearch-service' },
  { id: 'cloudflare-hyperdrive', name: 'Cloudflare Hyperdrive', twin: 'aws-res-rds-proxy-instance' },
  { id: 'cloudflare-images', name: 'Cloudflare Images', twin: null },
  { id: 'cloudflare-stream', name: 'Cloudflare Stream', twin: 'aws-interactive-video-service' },
  { id: 'cloudflare-access', name: 'Cloudflare Access', twin: 'aws-verified-access' },
  { id: 'cloudflare-gateway', name: 'Cloudflare Gateway', twin: 'aws-network-firewall' },
  { id: 'cloudflare-ddos-protection', name: 'Cloudflare DDoS Protection', twin: 'aws-shield' },
  { id: 'cloudflare-argo-smart-routing', name: 'Cloudflare Argo Smart Routing', twin: 'aws-global-accelerator' },
  { id: 'cloudflare-wan', name: 'Cloudflare WAN', twin: 'aws-cloud-wan' },
  { id: 'cloudflare-network-interconnect', name: 'Cloudflare Network Interconnect', twin: 'aws-direct-connect' },
  { id: 'cloudflare-registrar', name: 'Cloudflare Registrar', twin: 'aws-route-53' },
  { id: 'cloudflare-spectrum', name: 'Cloudflare Spectrum', twin: 'aws-global-accelerator' },
  { id: 'cloudflare-bot-management', name: 'Cloudflare Bot Management', twin: 'aws-waf' },
  { id: 'cloudflare-api-shield', name: 'Cloudflare API Shield', twin: 'aws-waf' },
  { id: 'cloudflare-turnstile', name: 'Cloudflare Turnstile', twin: 'aws-waf' },
  { id: 'cloudflare-ssl-tls', name: 'Cloudflare SSL/TLS', twin: 'aws-certificate-manager' },
  { id: 'cloudflare-magic-transit', name: 'Cloudflare Magic Transit', twin: 'aws-site-to-site-vpn' },
  { id: 'cloudflare-network-firewall', name: 'Cloudflare Network Firewall', twin: 'aws-network-firewall' },
  { id: 'cloudflare-workflows', name: 'Cloudflare Workflows', twin: 'aws-step-functions' },
  { id: 'cloudflare-workers-ai', name: 'Cloudflare Workers AI', twin: 'bedrock' },
  { id: 'cloudflare-ai-gateway', name: 'Cloudflare AI Gateway', twin: null },
  { id: 'azure-app-service', name: 'Azure App Service', twin: 'aws-elastic-beanstalk' },
  { id: 'azure-functions', name: 'Azure Functions', twin: 'aws-lambda' },
  { id: 'azure-kubernetes-service', name: 'Azure Kubernetes Service', twin: 'aws-elastic-kubernetes-service' },
  { id: 'azure-container-apps', name: 'Azure Container Apps', twin: 'aws-elastic-container-service' },
  { id: 'azure-blob-storage', name: 'Azure Blob Storage', twin: 'aws-simple-storage-service' },
  { id: 'azure-sql-database', name: 'Azure SQL Database', twin: 'aws-rds' },
  { id: 'azure-cosmos-db', name: 'Azure Cosmos DB', twin: 'aws-dynamodb' },
  { id: 'azure-service-bus', name: 'Azure Service Bus', twin: 'aws-simple-queue-service' },
  { id: 'azure-front-door', name: 'Azure Front Door', twin: 'aws-cloudfront' },
  { id: 'azure-load-balancer', name: 'Azure Load Balancer', twin: 'aws-elastic-load-balancing' },
  { id: 'azure-api-management', name: 'Azure API Management', twin: 'aws-api-gateway' },
  { id: 'azure-key-vault', name: 'Azure Key Vault', twin: 'aws-key-management-service' },
  { id: 'gcp-cloud-run', name: 'Google Cloud Run', twin: 'aws-elastic-container-service' },
  { id: 'gcp-cloud-run-functions', name: 'Google Cloud Run functions', twin: 'aws-lambda' },
  { id: 'gcp-kubernetes-engine', name: 'Google Kubernetes Engine', twin: 'aws-elastic-kubernetes-service' },
  { id: 'gcp-compute-engine', name: 'Google Cloud Compute Engine', twin: 'aws-ec2' },
  { id: 'gcp-cloud-storage', name: 'Google Cloud Storage', twin: 'aws-simple-storage-service' },
  { id: 'gcp-cloud-sql', name: 'Google Cloud SQL', twin: 'aws-rds' },
  { id: 'gcp-firestore', name: 'Google Cloud Firestore', twin: 'aws-dynamodb' },
  { id: 'gcp-bigquery', name: 'Google Cloud BigQuery', twin: 'aws-redshift' },
  { id: 'gcp-pubsub', name: 'Google Cloud Pub/Sub', twin: 'aws-simple-notification-service' },
  { id: 'gcp-cloud-load-balancing', name: 'Google Cloud Load Balancing', twin: 'aws-elastic-load-balancing' },
  { id: 'gcp-cloud-cdn', name: 'Google Cloud CDN', twin: 'aws-cloudfront' },
  { id: 'gcp-cloud-dns', name: 'Google Cloud DNS', twin: 'aws-route-53' },
]

/**
 * The packs of the cloud makers: their small file says that they stay off the left bar until a person ticks them and says a notice about the names
 * of others. In the order in which they join the bar: each by its
 * folder, with its name and the shape that its icon shows. One more pack joins by one line.
 */
export const PACKS_OFF_THE_BAR: readonly { folder: string; name: string; first: string }[] = [
  { folder: 'cloudflare', name: 'Cloudflare services', first: 'cloudflare-workers' },
  { folder: 'azure', name: 'Azure services', first: 'azure-app-service' },
  { folder: 'gcp', name: 'Google Cloud services', first: 'gcp-cloud-run' },
]
