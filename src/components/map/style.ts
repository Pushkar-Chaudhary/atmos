import type { StyleSpecification } from "maplibre-gl";

type Tone = "paper" | "ink";
const INKS = {
  paper: { land: "#EAE8E1", water: "#F8F7F4", line: "#BDBBB2", border: "#8E8C85", road: "#DAD8D0", text: "#4A4A47", halo: "#EAE8E1" },
  ink: { land: "#212121", water: "#171717", line: "#454542", border: "#6B6A66", road: "#2D2D2C", text: "#B4B2AB", halo: "#1C1C1C" },
};

/** A small cartographic style in the ATMOS palette, over the OpenFreeMap (OpenMapTiles) schema. */
export function mapStyle(tone: Tone): StyleSpecification {
  const c = INKS[tone];
  const name = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]] as never;
  const place = (id: string, cls: string[], minzoom: number, size: number) => ({
    id, type: "symbol" as const, source: "osm", "source-layer": "place", minzoom,
    filter: ["in", ["get", "class"], ["literal", cls]] as never,
    layout: { "text-field": name, "text-font": ["Noto Sans Regular"], "text-size": size, "text-max-width": 8, "text-padding": 6 },
    paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 1.4 },
  });
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "water", type: "fill", source: "osm", "source-layer": "water", paint: { "fill-color": c.water, "fill-outline-color": c.line } },
      { id: "river", type: "line", source: "osm", "source-layer": "waterway", minzoom: 7, paint: { "line-color": c.water, "line-width": 1.2 } },
      { id: "road", type: "line", source: "osm", "source-layer": "transportation", minzoom: 7,
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]] as never, paint: { "line-color": c.road, "line-width": 1.2 } },
      { id: "region", type: "line", source: "osm", "source-layer": "boundary", minzoom: 4, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]] as never, paint: { "line-color": c.line, "line-width": 0.7 } },
      { id: "border", type: "line", source: "osm", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]] as never, paint: { "line-color": c.border, "line-width": 0.9 } },
      place("country", ["country"], 1.5, 12),
      place("city", ["city"], 4, 12),
      place("town", ["town"], 8, 11),
    ],
  };
}
