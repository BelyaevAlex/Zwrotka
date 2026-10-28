output "ids" {
  description = "Env var name -> Secret Manager secret_id."
  value       = { for name, s in google_secret_manager_secret.this : name => s.secret_id }
}
