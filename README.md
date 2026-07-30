# YoWhereTravel Setup

This is a static HTML/CSS/JavaScript site. There is no build step, package manager, React, Next.js, Vite, or shadcn/ui in the current project.

## Local Preview

Serve the folder through HTTP instead of opening `file://`.

```powershell
cd "C:\Users\Administrator\OneDrive\文档\Yowheretravel 建站\concept-route-drop"
python -m http.server 4174
```

Then open:

```text
http://127.0.0.1:4174/index.html
```

## WhatsApp Number

Update the central number in `config.js`.

```js
window.SITE_CONFIG = {
  whatsappNumber: "65XXXXXXXX"
};
```

Do not duplicate the number in page code.

## Google Maps

`config.js` includes `googleMapsApiKey`, currently empty. The site uses the static SVG fallback until a real key and production route data are supplied.

For production:

1. Create a browser-restricted Google Maps JavaScript API key.
2. Restrict the key to the deployed domain, for example `https://www.yowheretravel.com/*`.
3. Keep production keys out of public commits when possible. If this remains a static public site, use a restricted browser key only.
4. Replace the fallback renderer in `app.js` with Google Maps initialization using the same route data source described below.

## Route Data

Current route tracks are demo data in `data/routes.js`. Distance, climb, elevation chart and route preview are all derived from `routeTrack` by `lib/routeMetrics.js`.

For production, replace each `routeTrack` with parsed GPX or GeoJSON coordinates that include elevation. Do not separately hard-code distance, climb and elevation values.

Suggested GeoJSON feature shape:

```json
{
  "type": "Feature",
  "properties": {
    "slug": "guizhou-cycling",
    "name": "Guizhou Cycling"
  },
  "geometry": {
    "type": "LineString",
    "coordinates": [[106.713, 26.578, 680]]
  }
}
```

## Video

Each route has a `video` object in `data/routes.js`.

Supported modes:

- Hosted MP4/WebM: `{ type: "hosted", url: "./assets/route.mp4", poster: "./assets/poster.png" }`
- YouTube: `{ type: "youtube", url: "https://www.youtube.com/embed/VIDEO_ID", poster: "./assets/poster.png" }`

The page loads only the poster first. The player is loaded after the user clicks Play. Mobile and reduced-motion users stay on the poster unless they actively choose playback.

## Privacy Notice

The current PDPA text is a product draft for the enquiry flow. It needs review by the business/legal owner before paid traffic or public launch.
