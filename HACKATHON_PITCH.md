# ATMOS: pitch

## One sentence

ATMOS turns a weather forecast into one instrument: move time, and the whole sky moves with it.

## The problem

Weather apps show the same numbers in the same boxes. People still have to work out what the numbers mean, when things change, and whether a warning is official.

## Three-minute demo

**0:00 Open the cover.** "This sky is built from the forecast. The low, middle and high clouds use the real cover at each height, and the sun is where it is right now."

**0:30 Drag the ruler slowly past sunset.** "One control moves everything." Pause when the page turns to ink. This is the moment to remember.

**1:00 Scroll to Hours.** "The needle is in the same position. Temperature, sky, rain and wind share one time axis, so you can see that they change together."

**1:25 Scroll to Air.** "This is the atmosphere above us, up to where airliners fly. The orange line is where water freezes. If it touches the ground, rain can turn to snow."

**1:55 Search for a place with different weather.** Type the first letters, press Enter.

**2:15 Open the map.** Play the radar, then select a point.

**2:35 Open Warnings.** "Official warnings are never mixed with our own calculations. If we have no official source for a country, we say so."

**2:50 Close.** "Every number is real, every mark measures something, and it needs no API key."

## Prepare before presenting

- Run `npm run build` and `npm run start`. Do not demo in development mode.
- Choose a place with broken cloud and a sunset within 24 hours.
- Open the demo places once so that they appear under recent places.
- Keep the browser window visible. Browsers slow down hidden windows.
- Have a screen recording ready in case the network fails. ATMOS needs a connection.

## What makes it different

1. **A sky made from data.** It is a volumetric render driven by the forecast, not a stock animation.
2. **One needle.** Time is a single shared control.
3. **The vertical slice.** Data usually seen by pilots and forecasters, readable by anyone.
4. **Honest sources.** Missing data is a dash. Unofficial advice is labelled.

## Likely questions

**Who is it for?** People whose plans depend on when the weather changes: travellers, cyclists, event teams, field workers.

**Is the 3D just decoration?** Cloud layers, precipitation, wind, light and moon phase come from data. The exact cloud shapes are artistic.

**Will it run on a cheap laptop?** We measured 56 frames per second on Intel UHD 620 integrated graphics. It lowers quality when needed, and has a drawn version for devices without WebGL2.

**What did you find hardest?** Making the clouds smooth at low cost. We render few steps per frame and average over time.

**What does it cost to run?** Data sources are free for non-commercial use, and the page is static with one small server route.

**What is not finished?** European warnings are matched by region name, not exact boundary. Many countries have no connected official feed yet.
