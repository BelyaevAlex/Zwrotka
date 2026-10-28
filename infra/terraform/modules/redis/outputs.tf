output "host" {
  value = google_redis_instance.this.host
}

output "port" {
  value = google_redis_instance.this.port
}

output "url" {
  description = "Connection URL including the AUTH string (stored in Secret Manager as REDIS_URL)."
  value       = "${local.scheme}://:${google_redis_instance.this.auth_string}@${google_redis_instance.this.host}:${google_redis_instance.this.port}"
  sensitive   = true
}

output "server_ca_certs" {
  value     = google_redis_instance.this.server_ca_certs
  sensitive = true
}
