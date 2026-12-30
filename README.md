# Similar photos, for Immich

Finds bursts of similar photos in an [Immich](https://immich.app) album or a range of dates, helps you choose the ones to keep, and moves the rest to Immich's trash.

It is a static page that Caddy serves from Immich's own address, at `/tools/cleaner/`. It uses your Immich sign-in, so there is no API key and nothing new to run.

- **You pick, the AI picks, or both.** Pick by hand, let the AI pick and check its reasons, or both pick separately and then compare. In that last mode its picks stay hidden until you ask, so they don't sway yours.
- **Bring your own AI.** It is a vision model that runs on the computer you browse from. Picking by hand needs none.
- **Photos stay with you.** They go from Immich to your browser, and to that model if you connect one. Nowhere else.
- **Trash only.** It can't delete permanently. Emptying the trash happens in Immich.

This is an independent project. It is not made or endorsed by the Immich team.

## Install

You need Immich behind Caddy 2.10 or newer (tested with 2.10.0, 2.11.4 and 2.11.9), on `https://`, with the trash turned on in Immich.

1. Put this folder where Caddy can read it, for example `/srv/immich-cleaner`. If Caddy runs in Docker, mount it: `- ./immich-cleaner:/srv/immich-cleaner:ro`
2. In your Caddyfile, add the `import` line above the `reverse_proxy` line you already have. It takes Immich's address, as Caddy reaches it, and the folder.

   ```caddyfile
   immich.example.com {
       import /srv/immich-cleaner/cleaner.caddy immich-server:2283 /srv/immich-cleaner
       reverse_proxy immich-server:2283
   }
   ```
3. Check the file with `caddy validate`, reload Caddy, and open `https://immich.example.com/tools/cleaner/`.

To uninstall, remove that line and the folder.

## Connect a model

Run any OpenAI-compatible server with a vision model on the computer you browse from. The page looks for it at `http://127.0.0.1:8080`, which you can change under Options.

The server has to allow requests from your Immich address. This setting is usually called CORS or allowed origins. Enter only your own address, such as `https://immich.example.com`. Don't use `*`, which would let every website use your model. In Basalt it is `cors-origin` under `server` in `basalt_config.json`.

Your browser may ask whether the page can reach your local network. That is this connection.

### Compare models

**Options → Evaluate it on your own photos** opens a separate page, `#evaluate`. It asks the connected model about up to 50 of your sets, three times each: once, once more, and with the photos in reverse. It shows how often the picks match yours, how often they change, and whether the model just prefers the first photo. Each run adds a line, so you can compare models and settings. It saves no picks and trashes nothing.

### HEIC originals in Basalt

With **Photo size sent** on Original, HEIC photos go to the model's server untouched, because browsers can't open them. Basalt needs an add-on for that. In the Basalt folder, in PowerShell:

```powershell
uv pip install pillow-heif
Set-Content .venv\Lib\site-packages\heic.pth "import pillow_heif; pillow_heif.register_heif_opener()"
```

Then restart Basalt. Running `uv sync` or installing a new version removes it, so do this again afterwards. To undo it, delete `heic.pth`. Without it, HEIC photos go at preview size.

## How it stays safe

- **Caddy writes the trash request itself**, always with `force: false`. The page sends only a list of photo IDs, and anything else is refused.
- **A content security policy** limits the page to the few Immich addresses it needs. It can't delete albums, empty the trash or reach any other website. The policy limits addresses, not what is done with them, so a bug in the page could at worst create an album or ungroup Immich's duplicates.
- **Originals can only be downloaded**, through a rule in Caddy that does nothing else.
- **It checks that Immich's trash is on** before every request. When it's off, Immich deletes for good.
- **Immich checks every request**, as it always does. The page itself holds no photos or names, and sends anyone who isn't signed in to Immich's login.
- Only your own photos are considered, not other people's in a shared album.

Your picks and the AI's are saved in your browser, separately for each Immich user. You can clear them under Options.

## Test

`CADDY=/path/to/caddy node test/run.js` runs the page in a browser, behind a real Caddy, with a fake Immich and a fake model. It needs Node and Playwright with Chromium. All test pictures are generated.

## Licence

MIT. The font is [Google Sans](https://github.com/googlefonts/googlesans) under the [Open Font License](web/google-sans-license.txt), and the icons are [Material Design Icons](https://pictogrammers.com/library/mdi/) under Apache 2.0.
