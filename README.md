# Table for Two

[Open the dinner planner](https://auser.github.io/table-for-two/) · [Refresh history](https://github.com/auser/table-for-two/actions/workflows/pages.yml)

Search a city on demand or browse a Bay Area catalog updated twice a week. Menu comparison happens in your browser. Filter by cuisine and city, select **View menu** to check the source and read a kitchen request, then record ingredient and shared-equipment answers separately. **Pick a place** skips recorded refusals, archived places and requests that conflict with the active profile. It can still suggest unconfirmed dishes.

## Search for the group

Use **Diners** in the header to choose who is eating. Its count shows the active profiles. In the main field, type “find sushi in Mountain View that works for everyone” and press Enter or **Find restaurants**. Typing filters the current list locally. Submitting a recognized city starts a scan of the matching websites and keeps checking them while you browse. The app updates profile rankings as menus arrive and compares a changed shortlist with the optional local model between batches. Late AI results are discarded if the shortlist changed.

**Pause search** keeps the menus already read. **Resume search** continues with unchecked places. A new search cancels the previous scan. Keep the tab open. Your browser may slow or suspend background tabs, and closing or reloading ends the scan. Search centers can include neighboring towns. Without a city, comparison uses the selected area or the current results.

The app screens every selected diner first. A place needs a possible dish for each diner, and those dishes can differ. The initial ranking favors more choices for the diner with the fewest options, then total options and distance from the city center. With no selected profiles, “everyone” prompts you to use Diners. Unknown menu ingredients and shared equipment always require kitchen confirmation.

Enable **Cross-check menus** to compare paired descriptions on your device. The checker runs on the CPU in a separate WebAssembly worker, including on browsers without WebGPU. It downloads about 30 MB on the first eligible comparison. **Rank by preference** optionally uses WebLLM and WebGPU to reorder up to six leading options. This separate download is about 300 MB. Both preferences are stored locally. Previous AI users keep their opt-in and can change the two controls independently. Leave preference ranking off to use only the smaller model and the group ranking rules. The sentence, profiles and notes stay on the device. The main field resolves known Bay Area names locally and can send a recognized city name to the geocoder. For other places use the separate city-only control.

## Distance and hours

Open **Distance & hours** below search. Choose **Use my location**, enter a Bay Area venue or address and press **Find place**, or paste latitude and longitude. Select **My place**, **Their place** or **Date spot** to remember a point. Select a saved point and **Forget saved pin** to delete it. Saving both homes enables **Halfway**, their geographic midpoint. You can also apply a radius after starting a city search, or filter your Saved list locally.

Set a 0.5–10 mile straight-line radius and choose **Nearest first** or **Menu match**. Travel time can differ substantially around the bay. Try “sushi within 2 miles of my place Friday at 7 pm for everyone” or “phở in San Jose open now”. Time and distance filters are shown below the search box until cleared. The regular group checks still determine eligibility. Nearest-first sorting takes priority over optional AI reordering.

**Open now** and scheduled arrival times use Pacific time and public OpenStreetMap weekly hours in the Bay Area. Unclear or missing hours never pass an open filter. Split shifts, overnight service and explicit days off are supported. Special dates, holiday changes, kitchen hours, waits and reservations require confirmation. The bundled map snapshot fills gaps in older cached entries only. Not every restaurant has a mapped location or schedule.

**Privacy** — Pins are optional and saved locally as coordinates. Pins stay separate from diner records, downloaded files and public pick links. You can explicitly attach a rounded copy of My place to an encrypted preference link or QR code. On-demand searches around a pin send a center rounded to 0.01° and an expanded lookup radius to the directory. The app checks the exact distance in the browser. This still reveals an approximate area. Find place sends typed addresses or venue names to [Photon](https://photon.komoot.io/) for a one-off lookup. Use GPS or decimal coordinates to avoid sending an address. Anyone with access to the same browser profile can see saved pins.

### Plan a drive

On each phone, open **Diners → Set my place**. Select **Use my location** or enter a nearby landmark, address or coordinates and tap **Find place**. Choose the result and tap **Save as My place**. This saves a fixed starting point on that phone. On one phone, **Diners → Set their place** lets you enter the second starting point with their permission. The device location button sets only My place. You can also save either pin directly under **Distance & hours**. Choose **Diners → Plan halfway** when both are set.

To meet halfway, one person can open **Diners → Share** beside their own profile, check **Include my starting point**, and create a private link or QR. The sender reviews the coordinates before creating the link. The setting starts off for each new share. Only My place can be attached, rounded to 0.001° in each direction. The recipient can see those coordinates and may infer your home. Choose a public landmark if you prefer. One-time copies stay fixed. For future changes, opt into **Keep in sync** on both devices.

After unlocking the copy, review the preferences and check **Save as “Their place”** before **Save diner**. The pin is optional. If a pin already exists, the review asks explicitly about replacing it. If you already have the profile, you can save only the pin. **Diners → Forget their place** removes just that pin. Once both pins are saved, choose **Diners → Plan halfway** to review the time and routing settings. Unlocking a link never starts routing.

Choose **Similar drives from both homes**, set the maximum driving time, optional road mileage and acceptable time difference, and select an arrival date and time in Pacific time. The default limits are 45 minutes per driver and a 10-minute difference. Choose **Drive time** for a single origin. “Sushi halfway between us Friday at 7 pm” opens the two-driver setup. **Distance & hours** still offers straight-line radius searches.

Driving is opt-in. With consent, the browser sends starting points rounded to 0.001° and public destinations together to the [OSRM demo service](https://routing.openstreetmap.de/about.html). Route requests may be logged and can reveal approximate homes. Use a nearby public place to reduce disclosure. The app sends no profiles, names, date or time to OSRM. Changing the active drive filter or cuisine can recalculate routes. Clear the filter to end routing. The public routing service is for light, noncommercial use with no uptime guarantee. Use a dedicated routing service before scaling.

Two-home discovery starts near the time midpoint on a driving route. A directory search within 20 km of this center supplies candidates. Single-origin searches use 10 or 20 km. The route matrix screens up to 80 candidates by ordinary driving time. Up to 20 get detailed outbound routes, prioritizing short and similar trips. Only complete pairs within the selected limits are shown. The app orders comparable matches by difference in whole minutes, breaking ties by the shorter maximum drive. The menu and kitchen checks remain separate. Coverage is limited to this shortlist and available mapped hours.

Traffic estimates use [Caltrans PeMS District 4 measurements](https://pems.dot.ca.gov/) compiled by [Ben Krasnow](https://github.com/benkrasnow/Bay_Area_traffic_data) in 2024–26. The browser downloads public station and speed data on demand and matches directional freeway detectors to each route. For scheduled arrival, the calculation works backward through the route using that weekday and time. Otherwise it assumes departure now. Slower typical speeds add delay. Uncovered segments keep ordinary road times. Estimates exclude real-time incidents, event traffic, holiday changes and parking. A failed traffic download is labeled on the results. Missing routes never fall back to straight-line estimates.

## Kitchen review

With a limited food list active, expand **Kitchen review** to see unconfirmed dishes that deserve a phone call. The review runs locally on menu evidence as it arrives. It looks for simple preparations, a listed base food and questions that the kitchen could resolve. It requires a lead or a review path for each restricted diner. Direct conflicts, incompatible preparation requests and negative kitchen notes block the dish. These rules cannot establish a complete recipe or control for cross-contact.

The first 45 parsed dishes keep their existing ranking logic. A separate buffer checks additional excerpts on identified pages. The scheduled refresh also rechecks a small set of previously located public ordering pages. If fetching fails, a dated excerpt can be shown for up to 60 days. Readable changes and branch mismatches suppress that excerpt. These supplemental entries cannot qualify for ranking, AI selection or Pick a place. No profile is included in the catalog.

## Share with someone

Choose **Share** for a selection of up to 12 saved or visible public places, or **Share place** inside one restaurant. Links encode public IDs and, for live listings, approximate restaurant coordinates in the fragment. A link is readable by anyone who receives it. There is no sender profile, recorded kitchen decision or user-supplied restaurant URL in the link. The recipient opens their own catalog and can request additional map lookups. Each phone applies its own active diners. Use Save to keep favorites and send back another selection. Manual entries stay local.

**Diners → Share → Create private link & QR** previews one profile. Nicknames and a rounded starting point are independently optional. Share the link or let the recipient scan the QR with their camera. Give them the unlock code in person or via a separate trusted channel. Keep the share window open until the code is delivered. The recipient opens the link, unlocks the preview, checks all fields and chooses **Save diner**. No account or file is needed. The existing unencrypted file transfer remains available in a separate disclosure.

The browser compresses the snapshot and uses Web Crypto AES-256-GCM with a random 96-bit IV. A randomly generated 16-character code supplies 80 bits of entropy. PBKDF2-SHA-256 uses 600,000 iterations and a new 128-bit salt per share. The link fragment carries the version, salt, IV and ciphertext with the authentication tag. The page removes the fragment from the address bar on receipt. The unlock code stays separate from the link and QR. QR generation uses a locally served copy of qrcode-generator. Run `npm run prepare-qr` after installing dependencies for local development.

Anyone with both parts can read a snapshot. The original snapshot remains readable with both parts even after a pairing expires or ends. Messages, clipboard managers, scanners and browsers may retain what they handle. Verify the app address and sender before entering a code. Use a trusted device. The transfer encryption does not cover saved browser storage. Large profiles may require the link instead of a QR, or a private file transfer if they exceed link limits.

### Share restaurant picks in both directions

An accepted **Keep in sync** pairing works without another invitation. Each person opens **Saved → Share new saves**. If more than one profile connection exists, both people must choose the same connection. Only one can be active for picks at a time. New hearts for public restaurants now share automatically. Earlier saves stay private until you choose **Share pick**. **Make private** withdraws an individual pick and preserves your own save. Removing a heart withdraws that pick and removes your own save. Neither action deletes a restaurant the other person saved.

- **Mine** shows your own saves, including private places.
- **Theirs** shows the other person’s shared picks. Tap the heart to pick a place too.
- **Both** shows matching public listing IDs on both shared lists. Similar names or separate directory entries do not count as the same restaurant. Keep checking dietary conflicts and kitchen details. A mutual pick has no effect on those checks.

The app checks for picks every minute while visible and on reopening or reconnecting. **Saved → Sync now** checks immediately. Each phone can share up to 100 places. Only catalog IDs and public map references (including a short restaurant name, cuisine and rounded restaurant coordinates for map listings) go into the encrypted lists. Manually created restaurants, personal notes, home pins and diner data are excluded. If a map listing is missing locally, open it and choose **Check public listing & menu** for a public lookup. Shared menu claims are never trusted.

**Saved → Stop sharing picks → Confirm stop** withdraws your list and turns off pick sync here. Wait for an online confirmation. This preserves personal saves and the profile pairing. The other phone can stop separately. Copies already saved on either device remain there. **Diners → Disconnect** or **Stop sharing** ends the whole pairing. Both lists use the original relay record and expiry. The relay checks separate credentials, and the browser authenticates each list’s direction and revision independently. Pick activity does not extend the profile’s lifetime.

### Keep one diner in sync

1. On the sending phone, open **Diners → Share** beside your profile and select **Keep in sync**. To share updates to your saved starting point too, first set **My place**, then select **Include my starting point**. Review the preview and choose **Create pairing link & QR**. Send the link privately and give the code separately.
2. On the receiving phone, unlock the invitation, review the fields and select **Keep in sync**. Choose a new diner or explicitly replace an existing diner's preferences. To save their pin and future changes, select **Save as “Their place”** or approve replacement. Choose **Save & connect**. Check the latest preferences, which can differ from the original preview. The recipient's own nickname and participation settings stay local.
3. Save edits on the sending phone as usual. The receiver checks every minute while visible and on reopening or reconnecting. Open **Diners → Sync now** for a manual check. If either device is offline, reopen it online and check the status before relying on cached restrictions. Changes trigger new menu comparisons. A changed pin invalidates affected routes. Choose **Plan halfway** to run a fresh comparison.

Both options default off. Old links remain one-time copies. Each browser supports one outgoing and one incoming connection. Food preferences and saved location updates only go from sender to recipient. Restaurant picks have a separate two-way option. Location sync covers rounded changes to the saved My place pin, never continuous GPS. Anyone with the invitation and code can see the original snapshot and the first phone to accept within 24 hours gets updates. Confirm acceptance with each other. If the sender enables location, the encrypted updates include it even if the recipient declines to save that field.

**Diners → Stop sharing location** stops future pin updates and removes the managed copy when the receiver next syncs. Replacing or forgetting Their place manually turns off automatic pin saving. **Stop sharing** or **Disconnect** ends future updates and deletes the relay record once online. Keep the app open until it confirms. The recipient keeps the last known food restrictions. Previous copies cannot be recalled. Stop before clearing site data, since this removes the credentials needed to disconnect. A new pairing is required on a new browser or after expiry.

The browser encrypts each update with a fresh IV and AES-256-GCM, binding the connection ID and revision. The content key travels inside the separately locked invitation. The relay receives independent access tokens over HTTPS and stores hashed credentials, expiry, revision and the latest padded ciphertext for the profile and each side’s picks. It can observe network and timing metadata. Local storage holds readable profiles and pairing credentials. Use trusted devices and trust the other sites and scripts on the same origin. The sender renews an active record on edits or when open after 14 days. Records expire after 60 days without a write following acceptance. Address lookup, restaurant discovery and routing have separate privacy implications described above.

## Search a city

Pick a Bay Area shortcut for a live scan. For another location, open **Other cities & search radius**, enter a city, choose a distance and press **Search city**. The five Bay Area shortcuts resolve directly to their California city centers. The first match starts automatically. Change the selected region if needed. The distance is from the city center and can include nearby towns. Select a cuisine or enter a food filter before searching to prioritize scans. The scan continues automatically. To prioritize one unchecked card, choose **Check this menu**. **Saved** retains the latest available snapshot for places you save in this browser. Verify availability with the kitchen each time.

The geocoder uses Open-Meteo and GeoNames. Public OpenStreetMap data comes from Overpass. Results are limited to 2,000 mapped places with public websites, deduplicated by URL. Coverage varies. The app checks up to six sites per batch, three at a time, with a short break between batches. A rate limit delays the next batch automatically. Four consecutive limited batches pause the search so you can resume later. Excerpts use priced rows and dish headings, with up to 45 entries per site. Recognition is strongest for English menus. Incomplete, non-English, image-only or dynamic menus can be missed or interpreted incorrectly. The app never certifies allergen safety.

City names outside the built-in shortcuts go to the geocoder. The city center, radius and public restaurant IDs go to the Vercel function. It validates the place against the map results, checks site access rules and retrieves public menu pages and documents. If the directory function is unavailable, the browser can query Overpass directly and send public restaurant URLs to Jina Reader. These services receive normal network metadata. Enter only a location in the city box. Diner profiles, notes and the separate food search are kept out of these requests. Browser lookups use a short in-memory cache. The API also caches public listings and excerpts.

**Menu sources** lists every attempted restaurant, including those outside the profile ranking. Open a restaurant and expand the evidence under an item to compare the links and exact excerpts. Restaurants with the most cross-checked dishes appear first in this list. They still need kitchen confirmation. The normal results are ranked separately against your selected profiles.

The reader (version 3) looks for other menus via the [Mwmbl search API](https://developer.mwmbl.org/) using only the mapped public restaurant name and address. Search runs in parallel with map and ordering link discovery. Search results supply URLs only. The service re-fetches pages under the same HTTPS and site-access checks and requires the restaurant name plus the street address or phone. A small set of previous search hits supplements the live index. Each web lookup attempts at most three additional results with a 16-second retrieval budget. Queries are cached per instance and day and paced at one per 1.1 seconds per instance. Results vary by index coverage and provider quotas. A search outage or rate limit leaves the original reader available. The map reader follows up to seven URLs over two levels within a 35-second budget, including up to two documents.

**Cross-checking** runs in the browser. The same dish needs matching descriptions from two different site families. Known related platforms count together. One source must come from the mapped site or a location-checked ordering page on file. The second must supply verified-branch menu text. Scans never qualify alone. A comparison uses the full descriptions after simple case, punctuation and abbreviation normalization. Differing descriptions block the item even if a third agrees. Similar or syndicated menus can share errors.

The checker uses a pinned, quantized [TinyBERT sentence-pair model](https://huggingface.co/cross-encoder/stsb-TinyBERT-L4) with [ONNX Runtime Web](https://onnxruntime.ai/). It sees only the matched dish titles and descriptions. Prices stay in the original evidence. Every candidate gets real inference, including identical texts. For nonidentical strings it checks both orders and uses the lower score. The 0.90 threshold is a conservative similarity filter, never an estimate of safety. A model cannot resolve a disagreement in ingredients. Unreadable tokens, oversized inputs, invalid responses, initialization over 45 seconds or inference over six seconds leave the pending dish under review. Turn the checkbox off to unload the worker and remove its additions from live results. Agreement only allows the regular local checks to evaluate a possible dish. For declared allergies, strict food lists or requests to avoid cross-contact, these extra dishes remain outside the main ranking. Check the exact location, ingredients and shared equipment directly with the restaurant.

The Vercel service uses PDFium for embedded text and Tesseract's English LSTM model for JPEG, PNG, WebP and scanned PDFs. It checks up to 12 PDF pages, including up to three scans, and rejects low-confidence OCR. PDF columns can merge and OCR can misread ingredients. Public menu files are processed separately from on-device dietary checks. The service retrieves a checksum-verified [English model](https://github.com/tesseract-ocr/tessdata_fast) on demand. To exercise the optional local photo and scanned-PDF test, install requirements.txt and set MENU_TEST_TESSDATA to the directory containing eng.traineddata before running the Python tests.

The frontend remains on GitHub Pages. The companion API at https://table-for-two-menus.vercel.app/api/directory runs separately on Vercel. Publish api/directory.py, tools/refresh.py, tools/menu_sources.py, tools/menu_vision.py, tools/webmenu.py, tools/__init__.py, .python-version, requirements.txt and vercel.json to that project when the API changes. The directory needs no credentials. Include api/sync.mjs and copy tools/sync/package.json and tools/sync/package-lock.json to the deployment root. Link a private Vercel Blob store to this project for BLOB_READ_WRITE_TOKEN. Keep that token in Vercel only. The browser origin is restricted to https://auser.github.io. For higher traffic or commercial use, review provider terms and quotas, add shared rate limits and provision dedicated directory capacity.

## Plan a group meal

1. Open **Diners** and create a profile for each person. Food allergies, other exclusions, cooked-only requests, cross-contact needs and optional lists of tolerated foods are separate inputs. Ask before recording somebody else's information.
2. Tap names to select who's eating. **A dish for each diner** requires a candidate without a detected warning for each active person. Different people can select different dishes at the same place. The ranking counts individual conflicts before other signals. No availability or safety guarantee is implied.
3. Open a card to compare the menu evidence and alternatives. **Copy call script** prepares a request using guest numbers without names. It includes restrictions. Review it before sharing. Confirm recipe and equipment details for the whole group.
4. Download an individual profile from Edit if you want to transfer it between devices. Imported JSON and original lists can be reviewed before saving.

## Optional on-device assistant

Select the diners and set exclusions in **Diners**. Use **Menu assistant** to compare current search results, or **Compare dishes on this menu** inside one restaurant. Describe a preference such as “something warm with broth”. Add a restriction in Diners if it matters. Free text can be misunderstood. The label under the controls shows recognized filters. City lookup is separate.

The normal checks run first. The assistant considers up to six choices with a dish per selected diner. A typed preference may narrow the eligible set. The local model can only choose an existing option and a kitchen question from a fixed list. It cannot create evidence, remove a profile restriction or write a kitchen confirmation. If nothing qualifies, no recommendation is made. The comparison uses menu excerpts and cannot establish safety or answer questions about atmosphere, hours or prices. Ask the kitchen directly.

**Enable AI & compare** starts a dedicated worker using WebLLM 0.2.89 with Qwen2.5-0.5B-Instruct (MLC q4f32_1). A compatible WebGPU browser and sufficient GPU memory are required. The first load is about 300 MB. Only the static model and runtime files are requested from GitHub Pages. The model gets the preference and short excerpts, without stored names, food profiles or kitchen notes. No prompts go to a remote model. **Compare with rules** works without AI. Turn off AI to release the worker. Remove cached model clears this app’s WebLLM Cache Storage entries. Browser HTTP caching is separate.

The Pages workflow installs the pinned runtimes from package-lock.json and stages model weights, tokenizer, configuration and WebAssembly verified against tools/model.sha256. The generated public/ai-runtime directory is excluded from git. See [Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct), [MLC conversion](https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f32_1-MLC) and [WebLLM](https://github.com/mlc-ai/web-llm). The deployed bundles include Apache 2.0 and MIT license notices.

### Verify a comparison

Run `npm ci --ignore-scripts`, `npm run prepare-ai`, then `node --test tests/pair.test.cjs`. This runs the real quantized model using WebAssembly and checks how a two-person shortlist changes, including stricter profiles. Pages runs this test before deployment. Without staged weights the offline test suite skips the inference case locally.

For a controlled browser comparison, leave **Rank by preference** off and complete one live search. Record the restaurants, turn on **Cross-check menus**, wait for comparisons to finish and compare the list without resubmitting the search. This reuses the same menu responses. Turn the checker off to restore the original list. Compare the actual sources before deciding where to eat.

## Plain-English search

Examples include “sushi in Mountain View without peanuts”, “Thai in Santa Clara”, “chicken in San José”, “vegetarian in the South Bay” and “phở for everyone”. The browser interprets phrases with a small, deterministic English parser. Read the interpretation under the search box. Search restrictions apply to everyone temporarily. Use separate profiles for different diets. Submitting the main search starts discovery for recognized cities. Unrecognized descriptive words are preferences, not enforced dietary restrictions. Price, booking availability and unexpected closures are not checked. Any city can be entered for a personal place.

## Privacy and storage

Profiles, favorites, custom places and notes stay in local browser storage on the GitHub Pages origin. Other projects on the same origin and people using the same browser profile may access them. Use a trusted browser. The app has no cloud profile account, analytics or external model. Original local lists migrate into an editable diner profile on the same origin. Notes are retained when the menu or party changes. Prior confirmations require rechecking. Removing a profile does not clear manually entered kitchen notes. Clearing site data removes local records.

## Discovery and limitations

A GitHub Actions job runs on pushes to main, on manual dispatch and Mondays and Thursdays at 14:27 UTC. It queries OpenStreetMap via Overpass for restaurants tagged Japanese, sushi, Thai or Vietnamese with websites. It covers San Francisco, the Peninsula and South Bay. It checks the starter set plus up to 48 other sites per run, reserving up to seven candidates each for Mountain View, Santa Clara and San Jose when available. Sites without usable location or cuisine tags may be missed. The collector respects robots rules, reads ordinary HTML and text PDFs and follows up to two same-site menu links. It skips errors, private networks, unsupported URLs, scans and JavaScript-only menus. It needs no paid keys.

The collector recognizes five request types across four cuisines. It retains a primary request and up to seven additional short menu references per place. Some entries have only one choice. Excerpts can include neighboring dishes. Results are leads. The offline starter data includes menu summaries and proposed requests. Saved menu evidence may be retained for up to 90 days when the Actions cache is available. A failed refresh falls back to dated starters and available cached evidence. Newly discovered matches are tagged **Auto-discovered**. An empty discovery result can mean the service was unavailable.

The comparison uses keyword and phrase matching, not complete ingredient extraction. A lack of detected conflicts is only a reason to call. Composite items, substitutions, ambiguous dish names, non-English text and undocumented ingredients require review. Other ingredients can still conflict. Dairy warnings can include negations. Named plant milks still require verification. Missing words never establish safety. Confirm the exact recipe, sauces, stock, cooking fats and cross-contact directly with the kitchen on every visit.

## Run and deploy

Use Python 3.11+, Node 20+, curl and Poppler's pdftotext. The regular site works without npm. To use the AI locally, run the first two commands below to prepare the model assets.

```sh
npm ci --ignore-scripts
npm run prepare-qr
npm run prepare-ai
python3 -m unittest discover -s tests
node --test tests/*.test.cjs
python3 tools/refresh.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

For offline testing skip refresh. The app falls back to public/starters.json. Pages uses **Settings → Pages → GitHub Actions**. To refresh immediately select **Actions → Refresh menus and publish → Run workflow**. The collection job has read-only repository access. Only the isolated deployment job can publish the static artifact. No personal preferences belong in the published directory.

Map-derived records © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Download the [generated catalog](https://auser.github.io/table-for-two/catalog.json) for the derived database. Menu wording remains with its respective restaurant. See each entry for its source.
