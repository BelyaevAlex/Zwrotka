# Object storage.
# - photos: private report photos (uploaded via presigned URLs, EXIF stripped, moderated asynchronously).
#   The API uses the S3 SDK, so access goes through the GCS XML API with an HMAC key.
# - tiles: public map data (Protomaps basemap PMTiles + store-point vector tiles), fronted by Cloudflare.

resource "google_storage_bucket" "photos" {
  project                     = var.project_id
  name                        = "${var.name_prefix}-photos"
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = var.force_destroy

  # GDPR: deleted photos must really disappear (DELETE /v1/me), so no soft-delete window.
  soft_delete_policy {
    retention_duration_seconds = 0
  }

  versioning {
    enabled = false
  }

  # Uploads that never got attached to a report (or failed moderation) are removed quickly.
  lifecycle_rule {
    condition {
      age            = var.pending_upload_ttl_days
      matches_prefix = ["uploads/"]
    }
    action {
      type = "Delete"
    }
  }

  # Hard cap on photo retention (see docs/compliance/dpia-draft.md).
  lifecycle_rule {
    condition {
      age = var.photo_retention_days
    }
    action {
      type = "Delete"
    }
  }

  lifecycle_rule {
    condition {
      age = 1
    }
    action {
      type = "AbortIncompleteMultipartUpload"
    }
  }

  labels = var.labels
}

resource "google_storage_bucket" "tiles" {
  project                     = var.project_id
  name                        = "${var.name_prefix}-tiles"
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "inherited"
  force_destroy               = var.force_destroy

  versioning {
    enabled = false
  }

  # Old tile builds are kept briefly for rollback, then deleted.
  lifecycle_rule {
    condition {
      age            = var.tile_build_retention_days
      matches_prefix = ["builds/"]
    }
    action {
      type = "Delete"
    }
  }

  # PMTiles are read with HTTP Range requests from browsers and the app.
  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD"]
    response_header = ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Range", "ETag"]
    max_age_seconds = 3600
  }

  labels = var.labels
}

resource "google_storage_bucket_iam_member" "tiles_public" {
  bucket = google_storage_bucket.tiles.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}

# Identity behind the S3-compatible HMAC key used by write-api and worker for photos.
resource "google_service_account" "photos_s3" {
  project      = var.project_id
  account_id   = "${var.name_prefix}-photos-s3"
  display_name = "BottleMap photos (S3 interop)"
}

resource "google_storage_bucket_iam_member" "photos_s3" {
  bucket = google_storage_bucket.photos.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.photos_s3.email}"
}

resource "google_storage_hmac_key" "photos_s3" {
  project               = var.project_id
  service_account_email = google_service_account.photos_s3.email
}
