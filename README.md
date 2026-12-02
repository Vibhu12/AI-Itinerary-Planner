# AI Itinerary Planner

An AI-powered holiday-planning prototype for airline flight-and-hotel packages. It turns a selected package into a practical, editable day-by-day itinerary, while surfacing activities and add-ons that can increase ancillary revenue.

**Live demo:** https://itinerary-fieldnotes.vibhusw708.chatgpt.site/

**Product case study:** https://vibhanshu-portfolio.vibhusw708.chatgpt.site/fieldnotes-holidays

## What it demonstrates

- Package discovery for curated flight + hotel holidays
- Day-by-day itinerary generation from destination, stay length, party type and preferences
- Hotel, activity and dining suggestions with an editable trip plan
- Add-on selection and an illustrative package-cost estimate
- Map-aware itinerary stops, with a useful no-key preview and external map links
- Browser-local save state and text export for the generated itinerary

## Product rationale

The concept addresses the gap between completing a holiday booking and planning what to do once there. It is designed to improve traveller confidence and engagement while creating a natural point to recommend high-margin experiences, transfers and other ancillaries.

The current prototype uses a curated catalogue and deterministic planning rules so that the flow is demonstrable without external booking credentials or production APIs. All inventory, prices and hotel examples are illustrative.

## Architecture

This is a buildless static web application; serve the `dist/` folder over HTTP.

| Area | Main files |
| --- | --- |
| Package context | `packages.mjs`, `search.mjs` |
| Destination catalogue | `catalog.mjs`, `map-locations.mjs` |
| Itinerary engine | `engine.mjs`, `extras.mjs`, `itinerary-state.mjs` |
| Experience and map UI | `app.mjs`, `trip-map.mjs`, `index.html`, `itinerary.html` |
| Styling | `styles.css`, `holidays.css`, `itinerary.css` |

## Run locally

```bash
cd dist
python3 -m http.server 8000
```

Open `http://localhost:8000`.

## Maps

The prototype remains useful without a Google Maps key. To enable live Google Maps and Places results, configure a billing-enabled, browser-restricted key for the Maps JavaScript API and Places API (New) in the two map meta tags in `dist/itinerary.html`. Never commit API keys.

## AI safety and evaluation

The public site starts in deterministic catalogue mode. If a production AI endpoint is configured, its candidate plan is accepted only after it passes the same schema, catalogue and traveller-constraint checks as the local planner. Invalid, unavailable or slow AI responses fall back to the deterministic plan.

Run the safety checks with:

```bash
npm run check
```

The suite checks catalogue grounding, invented-stop rejection, traveller-constraint rejection, fallback safety, duplicate-request coalescing and the browser concurrency limit.

## Production direction

The intended production evolution uses the guarded AWS Bedrock reference in [`production/bedrock`](production/bedrock): package and inventory APIs, a governed itinerary/orchestration service, preference and event data, observability, evaluation, and secure key management. The repository intentionally contains only the safe-to-share front-end prototype; no booking, inventory, customer or credential data is included.
