# Kanish — The Unclaimed Garden

A dependency-free bilingual poetry experience, with original floral artwork and browser-native animation/audio. Static files are in `public/`; the Worker supplies security headers and serves the asset binding. The site has no forms, external scripts, trackers, or database. Preferences remain on the device.

Local static preview: `python3 -m http.server 8080 --directory public`. Deployment target: existing Cloudflare Worker `kanish-unclaimed-garden`; preserve existing custom domains and DNS. Use the existing Cloudflare account's authorized deployment workflow. The `backup/pre-cinematic-garden-20261217` branch retains the pre-redesign source. Do not use the backup portrait without authorization.
