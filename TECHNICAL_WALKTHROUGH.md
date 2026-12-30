# ATMOS: technical walkthrough

## Stack, and why

| Choice | Reason |
|---|---|
| Next.js, React, TypeScript | One deployable unit. The warning feeds block cross-origin reads, so a server route is required. |
| Zustand | Small store that non-React code (the 3D renderer) can subscribe to directly. |
| Three.js, without React Three Fiber | The scene is two full-screen passes and one instanced mesh. There is no scene graph for React to manage. |
| Motion | Place transitions and chart tweens. |
| MapLibre GL | Real vector map with our own style. |
| Hand-written SVG and Canvas | Every chart shares one time axis, which chart libraries make difficult. |
| Plain CSS with custom properties | The paper-to-ink change animates a few variables, not hundreds of classes. |

## Structure

```
src/
  app/                 page, layout, api/alerts (server route)
  lib/                 pure logic: no React, unit-tested
    open-meteo.ts      requests, parsing, caching, geocoding
    derive.ts          time window, interpolation, sentences, advisories
    column.ts          vertical profile sampling, freezing level, cloud bands
    astro.ts           sun and moon position, moon phase
    warnings.ts        one adapter per national warning feed
  store/atmos.ts       state and the single derived "instant"
  sky/                 3D: params, shaders, renderer, noise worker, fallback
  components/          one folder per section
  styles/              tokens, then one file per area
tests/
```

## Data flow

```
place -> fetchForecast -> parseForecast -> store.forecast
                                              |
ruler / chart / slice drag -> store.cursor -> derive() -> instant
                                              |
                     cover, charts, readings, theme, 3D sky
```

`derive()` runs once per change and is memoised by input identity. All sections read the same object, so they cannot disagree.

### Interpolation

Continuous values interpolate linearly. Wind direction takes the shorter arc, so 350° to 10° passes through north. Weather codes snap to the nearest hour. Open-Meteo sums precipitation over the *preceding* hour, so the hour in progress reads index `i + 1`. That offset is tested.

### Missing data

Trailing hours without data are trimmed. A missing value becomes `NaN`, and formatters print a dash.

### Switching places

1. The search request waits 110 ms, and older requests are aborted.
2. The highlighted result's forecast is fetched in advance.
3. The old page stays visible but dimmed until the new forecast arrives.
4. Place, forecast and time change in one store update.
5. If two choices race, the older response is ignored.

## The 3D sky

`skyParams()` turns an instant into about 17 numbers. It is a pure function.

**1. Noise.** A Web Worker builds a tileable 64³ texture. One channel is Perlin-Worley noise (cloud mass), the other is fine Worley noise (edge erosion). A worker keeps the page responsive.

**2. Cloud pass.** For each pixel in a small buffer, a ray steps through a box. At each step the shader computes density from three layers:
- low cloud (cumulus, or a flat deck when overcast)
- middle cloud (thin rolls)
- high cloud (combed ice)

It then takes five steps toward the light to find how much sunlight arrives. Beer's law gives absorption, a two-lobe Henyey-Greenstein function gives forward and back scattering, and a second soft term approximates multiple scattering.

**3. Accumulation.** Each frame offsets the ray start and blends 10% into the previous result. Noise averages out, so few steps look smooth.

**4. Composite pass.** At full resolution, the sun (limb darkening, haze glow), the moon (lit as a sphere at its true phase) and stars are drawn behind the cloud buffer. Everything is clipped at the horizon.

**5. Precipitation.** Up to 1,100 instanced quads in the same perspective. Wind slants them.

### Sun position

`astro.ts` uses abridged Meeus formulas. The sky is projected orthographically onto the plane in front of the viewer, who faces the noon sun. The sun therefore follows a true ellipse, and the east and west labels swap where the noon sun is to the north.

### Performance

| Technique | Effect |
|---|---|
| Cloud buffer at 24–62% of page size | Far fewer rays |
| 30 fps cap for the sky | Half the GPU work; clouds are slow |
| Quality governor | Steps down a tier when frames arrive late |
| Pauses off-screen and in hidden tabs | No cost while reading charts |
| Three.js, the map and the vertical profile load on demand | Small first load |
| Reduced motion or software rendering | One still image, then stops |
| No WebGL2 | An engraved SVG version of the same scene |

Measured during development: 56 frames per second for the page on an Intel UHD 620 laptop GPU at 1440 × 900. The production cover loaded 345 KB of compressed JavaScript, Three.js included.

### A bug worth telling

The cloud pass first returned pure zero, although each function worked alone. `texture()` needs screen-space gradients, which are undefined inside a loop with an early exit. Replacing it with `textureLod()` and a fixed loop bound fixed it.

## Charts

- **Shared track.** The ruler, hourly chart and atmosphere slice use the same CSS variables for left and right edges, so the needle lines up through the page.
- **Curve.** Monotone cubic interpolation. It never overshoots, so it cannot draw a temperature that is not in the forecast. This is tested.
- **Period changes.** Every window has 25 points, so one day can tween into another.
- **Atmosphere slice.** Cloud cover at 12 pressure levels is sampled by true geopotential height and drawn as line weight on canvas.
- **Visibility.** Posts fade by Koschmieder's law, `contrast = e^(-3.912 d / V)`.

## Warnings

`GET /api/alerts` checks its input, picks an adapter by country and returns one shape. Responses are cached for five minutes.

| Region | Matching |
|---|---|
| United States | Exact point query |
| Europe | Region names, all languages, accents ignored |
| India | Distance to the alert centroid, or district name |

Forecast advisories use fixed thresholds in `derive.ts` and are always labelled as unofficial.

## Accessibility

- The ruler is a real slider: arrow keys, Page Up/Down, Home, End, with a spoken value.
- The hourly chart has a table twin. Other charts have text summaries.
- Severity uses bars and a word as well as colour.
- Search follows the combobox pattern inside a native dialog.
- `prefers-reduced-motion` is respected in CSS, Motion, the map and the sky.

## Responsive design

Below 760 px the layout changes, not just the size. The week becomes rows with horizontal ranges, the ruler moves its reading above the track, axis labels move inside the plot, and the map controls move above the map.

## Questions judges may ask

**Why not call the APIs only from the server?**
Open-Meteo allows browser calls, so going direct removes a hop and spreads rate limits across users. Only the warning feeds need the server.

**What happens if Open-Meteo is down?**
If a forecast is loaded, it stays, and the footer shows its age. On first load, a clear message and a retry button appear.

**How accurate is it?**
As accurate as the models Open-Meteo selects for the location. ATMOS does not alter forecast values.

**Is this AI prediction?**
No. The sentences and advisories are rules over forecast values, so each can be traced and tested.

**Why ray-march clouds instead of using a video or model?**
A video cannot respond to 37% low cloud with the sun at 6°. The shader can.

**Why not store the cursor in React state?**
Dragging updates many times per second. The store lets each section subscribe, and lets the renderer read it without rendering React.

**How would it scale?**
The page is static and forecasts are fetched by clients. The warning route is cacheable. The next step is a shared forecast cache, by grid cell, on the server.

**What would you build next?**
Polygon matching for European warnings, more national feeds, and offline support.
