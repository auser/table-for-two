# Table for Two

[Open the dinner planner](https://auser.github.io/table-for-two/) · [Refresh history](https://github.com/auser/table-for-two/actions/workflows/pages.yml)

A Bay Area restaurant finder with twice-weekly menu collection and browser-local comparison. Filter by cuisine and city, select **View menu** to check the source and read a kitchen request, then record ingredient and shared-equipment answers separately. **Pick a place** skips recorded refusals, archived places and requests that conflict with the active profile. It can still suggest unconfirmed dishes.

## Plan a group meal

1. Open **Diners** and create a profile for each person. Food allergies, other exclusions, cooked-only requests, cross-contact needs and optional lists of tolerated foods are separate inputs. Ask before recording somebody else's information.
2. Tap names to select who's eating. **A dish for each diner** requires a candidate without a detected warning for each active person. Different people can select different dishes at the same place. The ranking counts individual conflicts before other signals. No availability or safety guarantee is implied.
3. Open a card to compare the menu evidence and alternatives. **Copy call script** prepares a request using guest numbers without names. It includes restrictions. Review it before sharing. Confirm recipe and equipment details for the whole group.
4. Download an individual profile from Edit if you want to transfer it between devices. Imported JSON and original lists can be reviewed before saving.

## Plain-English search

Examples include “sushi in Mountain View without peanuts”, “Thai in Santa Clara”, “chicken in San José”, “vegetarian in the South Bay” and “phở for everyone”. The browser interprets phrases with a small, deterministic English parser. Read the interpretation under the search box. Search restrictions apply to everyone temporarily. Use separate profiles for different diets. The app searches a periodically updated regional catalog. It does not check hours, proximity, price, booking availability or real-time restaurant status. Any city can be entered for a personal place.

## Privacy and storage

Profiles, favorites, custom places and notes stay in local browser storage on the GitHub Pages origin. Other projects on the same origin and people using the same browser profile may access them. Use a trusted browser. The app has no cloud profile account, analytics or external model. Original local lists migrate into an editable diner profile on the same origin. Notes are retained when the menu or party changes. Prior confirmations require rechecking. Removing a profile does not clear manually entered kitchen notes. Clearing site data removes local records.

## Discovery and limitations

A GitHub Actions job runs on pushes to main, on manual dispatch and Mondays and Thursdays at 14:27 UTC. It queries OpenStreetMap via Overpass for restaurants tagged Japanese, sushi, Thai or Vietnamese with websites. It covers San Francisco, the Peninsula and South Bay. It checks the starter set plus up to 48 other sites per run, reserving up to seven candidates each for Mountain View, Santa Clara and San Jose when available. Sites without usable location or cuisine tags may be missed. The collector respects robots rules, reads ordinary HTML and text PDFs and follows up to two same-site menu links. It skips errors, private networks, unsupported URLs, scans and JavaScript-only menus. It needs no paid keys.

The collector recognizes five request types across four cuisines. It retains a primary request and up to seven additional short menu references per place. Some entries have only one choice. Excerpts can include neighboring dishes. Results are leads. The offline starter data includes menu summaries and proposed requests. Saved menu evidence may be retained for up to 90 days when the Actions cache is available. A failed refresh falls back to dated starters and available cached evidence. Newly discovered matches are tagged **Auto-discovered**. An empty discovery result can mean the service was unavailable.

The comparison uses keyword and phrase matching, not complete ingredient extraction. A lack of detected conflicts is only a reason to call. Composite items, substitutions, ambiguous dish names, non-English text and undocumented ingredients require review. Other ingredients can still conflict. Dairy warnings can include negations. Named plant milks still require verification. Missing words never establish safety. Confirm the exact recipe, sauces, stock, cooking fats and cross-contact directly with the kitchen on every visit.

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
