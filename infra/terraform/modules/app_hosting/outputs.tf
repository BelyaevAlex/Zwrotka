output "url" {
  value = "https://${var.hostname}"
}

output "pages_project" {
  value = cloudflare_pages_project.app.name
}

output "turnstile_site_key" {
  description = "Public site key, baked into the PWA build as VITE_TURNSTILE_SITE_KEY."
  value       = cloudflare_turnstile_widget.reports.id
}

output "turnstile_secret" {
  value     = cloudflare_turnstile_widget.reports.secret
  sensitive = true
}
