output "platform" {
  value = module.platform
}

output "app_url" {
  value = module.platform.app_url
}

output "turnstile_site_key" {
  value = module.platform.turnstile_site_key
}
