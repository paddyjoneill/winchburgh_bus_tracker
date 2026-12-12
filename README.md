# Winchburgh bus tracker

Live bus tracking and stop departures for McGill’s Midland Bluebird X38 and Lothian Country X19.

## Run locally

```sh
pnpm install
pnpm dev
```

By default the app checks [Midland Bluebird](https://www.mcgillsscotlandeast.co.uk/services/MBLB/X38) for X38 positions and [Bustimes.org](https://bustimes.org/) for X19 positions every 15 seconds. The X38 website feed reports direction, so EDI and FAL indicate travel towards Edinburgh and Falkirk.

Select a map marker or use the **Bus stop** list to see upcoming X19 and X38 departures. The selected stop refreshes every 15 seconds. The app combines Bustimes with live X38 estimates from Midland Bluebird’s stop boards. A late X38 can still appear after its scheduled time if the operator continues to predict it. Minute countdowns are approximate.

## Refresh and outages

The tracker only requests data while the page is visible. A single Cloudflare Durable Object shares in-flight requests and caches each provider’s results in memory for 15 seconds, separately for positions and each selected stop. Cache expiry and retry deadlines never trigger background requests.

After a failure, the affected feed waits 15 seconds before the next attempt, doubling the delay up to five minutes. A successful request resets the delay. HTTP 429 or a future Retry-After pauses requests across the affected provider, including other stops, for at least the specified delay. Cloudflare stores that deadline across object restarts. Wrangler configures the binding and SQLite-backed class on deployment.

When a position feed fails, dashed markers show the last known positions for up to two minutes from the last successful fetch. A successful empty response clears the markers immediately. If one departure source fails, the tracker shows the remaining results with a warning.

## Connect Edinburgh Travel Tracker

1. Open [Edinburgh Travel Tracker](https://www.edinburghtraveltracker.com/#/liveDepartures) and select **API Keys** in the footer. Request access to the `AreaSearch` vehicle positions endpoint for the X38 and X19 around Winchburgh. Ask for the HTTPS base URL and the required credentials.
2. Copy `.env.example` to `.env.local`. Set `EDINBURGH_TRACKER_API_BASE_URL` to the supplied URL prefix before `AreaSearch`. If the provider supplies a separate URL path token, set `EDINBURGH_TRACKER_API_KEY`. If it supplies a `User_Key` header value, set `EDINBURGH_TRACKER_USER_KEY`.
3. Restart Vite. The page checks for nearby vehicles every 15 seconds. An empty list means the feed returned no matching vehicles in the configured area.


The development and preview servers use the same handler as the Cloudflare Worker for `/api/buses` and `/api/departures?stop=<NaPTAN code>`. Edinburgh Travel Tracker credentials are optional and stay server-side.

## Deploy from GitHub

Push the project to GitHub, including `public/basemap`, the pnpm lockfile and `wrangler.jsonc`. The project’s `.npmrc` selects the public npm registry. Use Node 24 and pnpm 11.28.9.

In Cloudflare Workers & Pages, create a Worker by importing the GitHub repository. Choose the branch you push to as the production branch and use these settings.

| Setting | Value |
| --- | --- |
| Worker name | `bus-tracker` |
| Root directory | Repository root |
| Build command | `pnpm build` |
| Deploy command | `pnpm exec wrangler deploy` |
| Build variables | `NODE_VERSION=24`, `PNPM_VERSION=11.28.9` |

Cloudflare deploys pushes to the production branch. It serves the built app and map assets from `dist` and runs the Worker for API requests. The default feeds need no API keys. To switch to Edinburgh Travel Tracker, configure its runtime variables and secrets in the Worker settings.

To check the deployment locally, run `pnpm build` followed by `pnpm exec wrangler dev`. Use `pnpm exec wrangler deploy --dry-run` to check packaging without publishing.

[Edinburgh Travel Tracker Open API guide](https://www.edinburghtraveltracker.com/resources/docs/open_api_guide.pdf)

## Basemap

MapLibre reads the bundled vector tiles, label fonts and icons in `public/basemap`. Vite copies them to `dist/basemap` for static hosting. The map opens on Winchburgh. Zoom out to see Falkirk, Linlithgow, Livingston and Edinburgh. The vector tiles go through zoom 15.

`public/routes.geojson` contains the [X19 geometry from Bustimes](https://bustimes.org/services/78620.json) and the [X38 lines from Midland Bluebird](https://www.mcgillsscotlandeast.co.uk/_ajax/lines/map/MBLB/X38), retrieved on 12 December 2026. These static lines include route variants and both directions.

To refresh the map, extract the same region from a newer [Protomaps daily build](https://maps.protomaps.com/builds/), download the [basemap assets](https://github.com/protomaps/basemaps-assets), and export to a fresh directory.

```sh
pmtiles extract <build-url> lothians.pmtiles --bbox=-3.84,55.84,-3.05,56.02 --maxzoom=15
node scripts/export-basemap.mjs lothians.pmtiles basemaps-assets-main updated-basemap
```

Replace `public/basemap` with the new output once verified. The bundled tiles are derived from [OpenStreetMap](https://www.openstreetmap.org/copyright) through [Protomaps](https://docs.protomaps.com/basemaps/downloads). The current extract uses the 11 December 2026 build. The Noto Sans font licence is in `public/basemap/fonts/OFL.txt` and the Mapzen icon licence is in `public/basemap-sprite-license.txt`.
