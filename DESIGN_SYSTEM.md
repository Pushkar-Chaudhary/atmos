# ATMOS: design system

## Principle

ATMOS is an instrument, so every mark must measure something. If an element cannot be read, it is removed.

## The horizon

The cover is organised by one line. The sky is above it, and the reading is below it. The temperature never crosses the line or touches the cloud. The sun sets behind the line at the real sunset time.

The first version had the temperature about twice as large and crossing the horizon. It competed with the place name and the sky, so it was reduced and given its own space. It is still the largest type on the page.

## Colour

| Token | Paper | Ink | Use |
|---|---|---|---|
| `--paper` | #F4F3EF | #151515 | Ground |
| `--ink` | #151515 | #F0EFEA | Text, curves, needle |
| `--soft` | #5F5F5C | #A5A49E | Secondary text |
| `--mute` | #898989 | #757571 | Marks and rules, never small text |
| `--line` | #DEDDD7 | #2F2F2D | Hairlines |
| `--shade` | #EBEAE4 | #1C1C1C | Night hours |
| `--heat` | #C8811A | #DC9A3C | Sunlight, 30 °C and above, high UV |
| `--water` | #5F7F96 | #86A6BD | Precipitation and moisture |
| `--alarm` | #AD4A18 | #E07C45 | Warnings, strong wind, live marker |

The brief's muted grey, #898989, is too light for small text on paper. It is used for marks, and a darker grey carries text.

Colour appears only with meaning. The only gradients are physical: light on cloud, haze around the sun.

**Paper and ink.** The theme follows the sun at the selected place and time. It can also be fixed to either.

## Typography

One variable family, Mona Sans, using its width axis as well as its weight.

| Role | Size | Weight | Width |
|---|---|---|---|
| Temperature | up to 230 px | 440 | 88% |
| Place | 40–82 px | 520 | 92% |
| Section heading | 34–68 px | 480 | 92% |
| Reading | 38–60 px | 460 | 92% |
| Text | 15–21 px | 400 | 100% |
| Labels | 13–14 px | 400–560 | 100% |
| Wordmark | 16 px | 640 | 116% |

Large figures are slightly narrow and tight. Small text is normal width for legibility. Labels are in sentence case.

## Layout

- Outer margin: 20–60 px.
- Shared track: the ruler, hourly chart and atmosphere slice have the same left and right edges.
- Sections change composition on purpose: open cover, full-width chart, narrow text with seven columns, dark band, large dial beside small readings, full-bleed map, list.
- Hairlines separate items. The only filled panel is the map control, which must sit on top of a map.

## Data marks

| Mark | Meaning |
|---|---|
| Fine vertical hatching | Area under the temperature curve |
| Solid blue bar | Chance, with measurable precipitation |
| Pale blue bar | Chance only |
| Vertical line in the week | A day's range, on a scale shared by all days |
| Horizontal line weight | Cloud cover at that altitude |
| Spoke on the dial | One hour of wind |
| Fading post | How visible an object is at that distance |

## Motion

| Movement | Duration | Purpose |
|---|---|---|
| Cloud drift | Continuous, from wind speed | Shows wind |
| Place change | 0.5 s | Separates two places |
| Period change | 0.7 s | Shows how the days differ |
| Curve drawing | 1.5 s, once | Introduces the time direction |
| Paper to ink | 0.9 s | Shows sunset |
| Sky to new weather | About 1 s, eased | Weather does not jump |

One easing curve is used for interface movement: `cubic-bezier(0.22, 0.8, 0.24, 1)`. Nothing bounces, spins or scales on hover.

## Writing

Plain, short and specific. "Rain until about 16:00" is better than "Rainy conditions expected". Errors say what happened and what to do next.
