# Map data: source register and release gate

The built-in map is a practical fallback while the Google Maps key and its restricted production configuration are pending. It is not a substitute for Google Maps. Search, driving and transit outputs must keep their source and confidence labels; guessed transit stops, vehicles and fares are not permitted.

## Inputs currently used

| Input | Upstream | Known terms | Status |
| --- | --- | --- | --- |
| Shoreline, rail, ferry lines, 23 area centroids | [`0xEmmo/third-mainland`](https://github.com/0xEmmo/third-mainland) | Repository says the code is MIT and map data is OpenStreetMap / ODbL 1.0 | Retain OSM attribution; review attribution and share-alike obligations before release. |
| Nominatim places | OpenStreetMap Nominatim search responses | ODbL 1.0; results identify `© OpenStreetMap contributors` | Retain OSM attribution. Search names and map labels are approximate. |
| Lagos ward names and centroids | [`temikeezy/nigeria-geojson-data`](https://github.com/temikeezy/nigeria-geojson-data) | MIT | Source licence recorded. These ward centroids are search-only, not bus stops or verified travel guidance. |
| Display/service boundary | `irekponor/Eko-Discovery` LGA geometry; `data/lagos-boundary.geojson` identifies GRID3 operational boundaries and CC BY 4.0 | Attribution in the input file; upstream terms have not yet been verified | Verify the actual GRID3 attribution and licence before release. The 500 m service buffer is only a preliminary outside-Lagos tolerance. |
| `roads-dash.geojson` → main streets, detailed street tiles, `data/places.json` street names and `data/road-graph.json` | [`obehi1/lagos-road-risk`](https://github.com/obehi1/lagos-road-risk), file `Roads_Dashboard.geojson` | No licence file found in the repository; underlying data source is not confirmed | **Release blocker.** Keep as a local development preview only. Get written permission or replace it with a road dataset whose licence and provenance are documented. Do not label this data ODbL or © OpenStreetMap contributors. |

The exact source files downloaded for the build live outside Git in `/tmp/geo` during this workspace session. Rebuild the map only with the documented input order in `scripts/map-data/build.mjs`; do not use an unrelated or newly downloaded source as a silent replacement.

| Local rider directions, fares and landmarks | User-contributed Ketu → Mile 12 / Ikorodu / Ojota / Maryland and Ojota → Allen notes (received 2026-12-22) | No external licence applies to the facts as supplied; no field verification | Stored only in `supabase/test-corridor.sql` as `is_test=true`. Do not publish or rely on these notes until boarding points, fares, transport types and directions are independently checked. The Allen search point uses an approximate ward centroid, not a terminal. |

## Generated outputs

- `public/map/base.json`, `public/map/t/*.json`: vector shoreline, road and transit-overlay geometry plus place labels. The road content is blocked pending licence clearance.
- `data/road-graph.json`: development-only driving graph. No traffic observations or one-way restrictions; travel times are rough estimates, not Google Routes results.
- `data/places.json`: development search index. Place and street sources inherit their input terms; streets from the unlicensed road file are blocked from release.

## Before any public release

1. Resolve the road-network source and obtain a compatible licence. Replace or remove the road-derived files if it cannot be cleared.
2. Confirm GRID3's exact attribution requirements and the licence for the dissolved boundary.
3. Keep OSM attribution visible wherever OSM-derived geometry or names are used; publish the required ODbL notices/derivatives.
4. Add the Google Maps JS, Places and Routes APIs only after a restricted browser key, server-side restrictions, quotas and billing alerts are configured. Google results must stay on a Google map and must not be copied into the transit database.
5. Obtain ground verification for the rider-contributed Ketu corridors and Allen directions. Never present local preview rows as verified information.
6. Delete all rows marked `is_test` before launch; `clear_test_data()` refuses to orphan a real leg.
