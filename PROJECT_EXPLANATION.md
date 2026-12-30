# ATMOS: project explanation

ATMOS is an instrument for reading the sky. It answers three questions for any place on Earth: what is the air doing now, what will it do next, and is it dangerous?

## The idea: one sky, one needle

Most weather apps show many separate boxes. ATMOS has one control, the 24-hour ruler at the bottom of the screen. Drag it and every part of the page moves to that moment:

- The sun crosses the horizon line, and clouds, rain or snow change to match the forecast.
- The temperature, wind, pressure, humidity, UV and visibility readings change.
- The needle moves through the hourly chart and through the slice of the atmosphere.
- The page turns from paper to ink when the sun sets at that place.

The map and the warnings always show the present, because radar and official warnings only exist for now.

## What is on the page

| Section | Question it answers | What is unusual |
|---|---|---|
| Cover | What is it like? | A 3D sky built from the forecast, above a true horizon |
| Hours | When will it change? | Temperature, sky, precipitation and wind on one shared time axis |
| Week | Which day is best? | Seven ranges on one scale, joined by a ribbon |
| Air | What is above me? | Cloud by altitude up to 12.5 km, with the freezing level |
| Readings | How does it feel? | A drawing for each quantity that explains it |
| Map | What is nearby? | Observed radar, plus temperature and wind from real model points |
| Warnings | Is it dangerous? | Official warnings kept apart from our own calculations |

## Is the data real?

Yes. There is no sample data in the app.

| Data | Source | Key needed |
|---|---|---|
| Forecast, current conditions, vertical profile, place search | Open-Meteo | No |
| Radar | RainViewer | No |
| Map | OpenFreeMap, OpenStreetMap | No |
| Place names for map clicks | Nominatim | No |
| Warnings | US National Weather Service, MeteoAlarm (Europe), NDMA SACHET (India) | No |

When a value is missing, the page shows a dash. When a country has no connected warning feed, the page says so.

## What in the 3D sky is data, and what is drawn

Be ready for this question.

**From data:** cover of low, middle and high cloud; rain and snow amount; fog; wind drift; position of the sun and moon; moon phase; colour of the light.

**Artistic:** the exact shape of each cloud, the size of the sun and moon, and the star pattern. No forecast contains the shape of a cloud.

## Run it

```
npm install
npm run dev
```

Open http://localhost:3000. For a production build, use `npm run build` and `npm run start`. Tests run with `npm test`.

## Known limits

- Official warnings cover the US, 38 European-feed countries and India. Elsewhere only forecast-derived advisories appear.
- MeteoAlarm warnings are matched to a place by region name, not by polygon. A warning may be listed under "elsewhere in the country" when names differ.
- Some national feeds publish only in local languages. ATMOS shows the original text and does not translate it.
- Radar has gaps where no radar station exists.
- The free Open-Meteo service is for non-commercial use. A commercial launch needs a paid plan.
