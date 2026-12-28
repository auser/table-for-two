# Table for Two

[Open the dinner planner](https://auser.github.io/table-for-two/) · [Refresh history](https://github.com/auser/table-for-two/actions/workflows/pages.yml)

A Bay Area restaurant finder with twice-weekly menu collection and browser-local comparison. Filter by cuisine and city, select **View order** to check the source and read a kitchen request, then record ingredient and shared-equipment answers separately. **Pick for me** skips recorded refusals, archived places and requests that conflict with the active profile. It can still suggest unconfirmed dishes.

## Privacy and food lists

Choose **Load food list** and open a JSON file on your device. Your personal list is separate from the public catalog. The app compares menu terms locally, including when a new catalog arrives. No profile, favorites or kitchen notes are submitted by the app. Browser storage is scoped to the website origin, so other projects on the same Pages origin can share it. Use a trusted browser or a dedicated local origin. Reimport once per device or after clearing site data. A new site address has separate storage.

The JSON format uses an object of category names and strings separated by middle dots. For example, a minimal demo is

```json
{"foods":{"Example":"Cucumber · Carrots"},"noDairy":true}
```

Keep real lists outside the repository. **Forget this list** removes the imported list from the app. Clear site storage to erase all local notes and settings.

## Discovery and limitations

A GitHub Actions job runs on pushes to main, on manual dispatch and Mondays and Thursdays at 14:27 UTC. It queries OpenStreetMap via Overpass for restaurants tagged Japanese, sushi, Thai or Vietnamese with websites. It limits discovery to selected San Francisco and Peninsula cities. It checks the starter set plus up to 36 other sites per run, rotating each run date. Sites without usable location or cuisine tags may be missed. The collector respects robots rules, reads ordinary HTML and text PDFs and follows up to two same-site menu links. It skips errors, private networks, unsupported URLs, scans and JavaScript-only menus. It needs no paid keys.

The collector recognizes five request types across four cuisines. It keeps one example per place and a short excerpt that may include adjacent dishes. Results are leads. The offline starter data includes menu summaries and proposed requests. Saved menu evidence may be retained for up to 90 days when the Actions cache is available. A failed refresh falls back to dated starters and available cached evidence. Newly discovered matches are tagged **Auto-discovered**. An empty discovery result can mean the service was unavailable.

The comparison uses keyword and phrase matching, not complete ingredient extraction. **List matches without flags** requires matching terms, all required profile entries for the request and no detected warnings. Other ingredients can still conflict. Dairy warnings can include negations. Named plant milks still require verification. Missing words never establish safety. Confirm the exact recipe, sauces, stock, cooking fats and cross-contact directly with the kitchen on every visit.

## Run and deploy

Use Python 3.11+, Node 20+, curl and Poppler's pdftotext. There are no package installation steps for the application.

```sh
python3 -m unittest discover -s tests
node --test tests/*.test.cjs
python3 tools/refresh.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

For offline testing skip refresh. The app falls back to public/starters.json. Pages uses **Settings → Pages → GitHub Actions**. To refresh immediately select **Actions → Refresh menus and publish → Run workflow**. The collection job has read-only repository access. Only the isolated deployment job can publish the static artifact. No personal preferences belong in the published directory.

Map-derived records © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Download the [generated catalog](https://auser.github.io/table-for-two/catalog.json) for the derived database. Menu wording remains with its respective restaurant. See each entry for its source.
