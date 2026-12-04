# Publish the Encelium website

The website serves static files. Its Windows download points to the installer
attached to the matching GitHub release. The app uses the existing gateway
at `https://model.encelium.space/v1`.

## Deploy v0.1.2

1. Find the `root` path in the Caddy block for `encelium.space`.

   ```sh
   sudo cat /etc/caddy/Caddyfile
   ```

2. Replace `/YOUR/CADDY/ROOT` with that path and run the commands below on the
   server. They copy the assets first, then replace the two HTML pages.

   ```sh
   SITE_ROOT=/YOUR/CADDY/ROOT
   RELEASE=https://github.com/Encelium/encelium/releases/download/v0.1.2
   STAGE=$(mktemp -d)
   curl -fLsS "$RELEASE/encelium-site-v0.1.2.tar.gz" -o "$STAGE/site.tar.gz" &&
     tar -xzf "$STAGE/site.tar.gz" -C "$STAGE" &&
     test -d "$SITE_ROOT" &&
     test -f "$STAGE/index.html" && test -f "$STAGE/contact.html" &&
     sudo cp -a "$STAGE/assets" "$STAGE/examples" "$STAGE/icon.png" "$SITE_ROOT/" &&
     for page in index.html contact.html; do
       sudo install -m 0644 "$STAGE/$page" "$SITE_ROOT/.$page.next" &&
       sudo mv "$SITE_ROOT/.$page.next" "$SITE_ROOT/$page" || break
     done
   ```

3. Open [encelium.space](https://encelium.space) in a private window and click
   **Download for Windows**. The file should be `Encelium-Setup-0.1.2.exe`.
   If Cloudflare still serves the old page, purge the cached homepage and
   try again.

No Caddy restart is needed when only the files in its existing web root
change. Check [gateway health](https://model.encelium.space/health) separately
if a user reports trouble connecting the installed app.
