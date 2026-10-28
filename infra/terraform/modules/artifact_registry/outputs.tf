output "repository_url" {
  description = "Docker repository prefix, e.g. europe-central2-docker.pkg.dev/<project>/bottlemap"
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.this.repository_id}"
}
