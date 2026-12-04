# Publish the Encelium website

The website serves static files from our own server. The built files are transferred
straight from the Windows machine to the server — no site files are published to
GitHub. The app uses the gateway at `https://model.encelium.space/v1`; the Windows
download button points at the installer attached to the matching GitHub release.

## Build (on the Windows machine, in the repo)

```sh
npm run build -w @encelium/web
tar -czf site.tar.gz -C apps/web/dist .
```

## Transfer (from the Windows machine)

Replace `YOUR_SERVER` with the SSH host you use for the server.

```sh
scp site.tar.gz YOUR_SERVER:/tmp/encelium-site.tar.gz
```

## Install (on the server)

The site root is `/var/www/encelium` (check `sudo grep "root" /etc/caddy/Caddyfile`).

```sh
SITE_ROOT=/var/www/encelium
STAGE=$(mktemp -d)
tar -xzf /tmp/encelium-site.tar.gz -C "$STAGE" &&
  sudo cp -a "$STAGE/assets" "$STAGE/examples" "$STAGE/icon.png" "$SITE_ROOT/" &&
  for page in index.html contact.html; do
    sudo install -m 0644 "$STAGE/$page" "$SITE_ROOT/.$page.next" &&
    sudo mv "$SITE_ROOT/.$page.next" "$SITE_ROOT/$page"
  done && rm -rf "$STAGE" /tmp/encelium-site.tar.gz && echo SITE-UPDATED
```

Then open [encelium.space](https://encelium.space) in a private window. If the old
page still shows, purge the Cloudflare cache for the site. No Caddy restart is needed
when only the files in its existing web root change.
