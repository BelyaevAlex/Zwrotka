output "registry" {
  value = module.registry.repository_url
}

output "read_api_url" {
  value = module.read_api.uri
}

output "write_api_url" {
  value = module.write_api.uri
}

output "api_url" {
  value = module.edge.api_url
}

output "tiles_url" {
  value = module.edge.tiles_url
}

output "photos_bucket" {
  value = module.storage.photos_bucket
}

output "tiles_bucket" {
  value = module.storage.tiles_bucket
}

output "egress_ip" {
  description = "Allow-list this IP in Timescale Cloud and for the Żabka API."
  value       = module.network.egress_ip
}

output "secret_ids" {
  value = module.secrets.ids
}

output "migrate_job" {
  value = google_cloud_run_v2_job.migrate.name
}
