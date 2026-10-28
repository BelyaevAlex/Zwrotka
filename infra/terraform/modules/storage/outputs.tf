output "photos_bucket" {
  value = google_storage_bucket.photos.name
}

output "tiles_bucket" {
  value = google_storage_bucket.tiles.name
}

output "hmac_access_id" {
  value = google_storage_hmac_key.photos_s3.access_id
}

output "hmac_secret" {
  value     = google_storage_hmac_key.photos_s3.secret
  sensitive = true
}
