output "network_id" {
  value = google_compute_network.this.id
}

output "subnetwork_id" {
  value = google_compute_subnetwork.run.id
}

output "egress_ip" {
  description = "Static egress IP: add it to the Timescale Cloud and Żabka API allow-lists."
  value       = google_compute_address.egress.address
}
