# Changelog

All notable changes to this widget are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [2.0.2] - 2026-12-27

The widget works the same as v2.0.0 and v2.0.1, so there is no need to update from them.

### Changed

- The README and the ReadMe.txt in the zip now say that the widget needs Parallel 42 Flow Pro.

## [2.0.1] - 2026-12-27

The widget works the same as v2.0.0, so there is no need to update from it.

### Added

- MIT license, agreed with the original author. The release zip now includes it.

## [2.0.0] - 2026-12-27

### Added

- A redesigned window with a header bar and five tabs:
  - **Header:** callsign, aircraft, departure › arrival, an OFP age badge (green under 12 hours, amber under 24, red after that), and buttons to reload, copy the route and close.
  - **Overview:** departure and arrival with runway, live QNH, elevation, transition altitude and scheduled times; cruise level, block time, distance and cost index; block fuel split into trip, contingency, alternate, reserve, extra and taxi; ZFW, TOW and landing weight against their structural limits, turning amber within 3% of a limit and red above it.
  - **Fuel & Weights:** the full fuel plan (taxi, trip, contingency, alternate, final reserve, ETOPS, extra, block, minimum and planned takeoff, planned landing) and weights (passengers, cargo, payload, OEW, ZFW, TOW and LW against their limits).
  - **Route:** the colour-coded route with a colour legend, the SID and STAR, route and air distance, initial cruise level and planned level changes, and buttons to copy the route or the ATC flight plan, open the OFP PDF and open SimBrief.
  - **Weather:** the METARs saved in the OFP for departure, arrival and alternate, with the QNH for each marked `LIVE` or `OFP`.
  - **Perf:** takeoff speeds, flaps, thrust and runway data, and landing Vref, flaps, brakes and distances, when SimBrief calculated them; cruise speed, winds, ISA deviation and tropopause always.
- Route colour settings for SIDs, STARs, airways, navaids and coordinates.
- Live QNH for the alternate airport.
- The window remembers the last tab you opened.

### Changed

- Route colours now come from the fix types and airways in SimBrief's navlog, so waypoints, navaids and coordinates are coloured correctly. OFPs without a navlog use the old pattern matching.
- Double-click closes the window only on the title bar, so quick clicks on tabs and buttons don't close it. The close button replaces the "Double-click to close" hint.
- Errors without a saved OFP show a "Try again" button.
- Weights of 10,000 and more are shown with thousands separators, e.g. `59,778 kg`.
- An OFP saved by v1.4 is loaded again from SimBrief the first time v2 opens.

## [1.4.0] - Not released separately

Never released on its own; these changes shipped as part of v2.0.0.

### Fixed

- Errors now show the real reason, such as SimBrief's "Error: Unknown UserID", a network problem or an unreadable response. Before, every failure showed "Failed to fetch OFP using simbrief id".
- Slow SimBrief responses no longer show a false error. The timeout is now 15 seconds instead of 2.5, and a response that arrives after the timeout still fills the window.
- The window no longer opens as an empty box after a sim restart or after `simbrief on`.
- The widget no longer writes values into other Flow widgets that use element IDs such as `time` or `route`. Two copies of the widget on the wheel also work.
- Route colouring no longer marks every first and last waypoint as SID/STAR, and recognises coordinates (`50N020W`, `5530N02000W`) and navaids more reliably.
- Numeric values from SimBrief are no longer treated as empty.
- The SimBrief ID is trimmed and URL-encoded.
- Airports without an IATA code and flights without a flight number no longer show dangling separators such as `EGLL / --`.
- Typos in messages.

### Added

- Live QNH for departure and arrival, with units (hPa or inHg). It comes from the sim's METAR for the airport or, while the aircraft is within 10 nm of the airport, from the sim's pressure at the aircraft. When neither is available, the value from the OFP METAR is shown and marked `ofp`.
- Arrival runway.
- OFP generation time in UTC with its age, for example `15 Aug 11:35Z (3h ago)`.
- The last OFP is saved and shown immediately when the window opens, even offline, while the latest one loads. A status line shows `refreshing...` or why an update failed.
- The wheel tile shows the destination ICAO and uses Flow's tile styles: armed while loading, active while the window is open, error after a failed update. Hovering the tile shows the flight, aircraft and airports.
- Otto commands `simbrief refresh`, `simbrief show` and `simbrief hide`. Every command now describes what it will do before you run it.
- Descriptions for every setting. Changing "Route colorize" or "Kg as tonne" updates an open window immediately.
- Support for SimBrief plans that list more than one alternate (the first one is shown).

### Changed

- The window opens at a default position (30% from the left, 10% from the top). The drag handle was renamed from the generic `w1`, so a position saved by earlier versions is reset once.
- Changing the SimBrief ID clears the saved OFP and reloads after you stop typing.
- `simbrief id <name>` is the only way to set the ID from Otto. The undocumented `simbrief <anything> <name>` form was removed.

### Development

- The widget code now lives in `src/` and is packed into the Flow template with `npm run build`, which also regenerates `layout.json`.
- `npm run package` builds a zip ready for the Community folder.
- Automated tests run the widget against a mocked Flow API.

## [1.3] - 2023-03-30

Last version by the original author, wasabidad. Earlier versions did not keep a changelog.

- Shows the latest SimBrief OFP in a draggable window: flight, departure, arrival, altitudes, cruise winds, load, weights, fuel and route.
- Route colouring for SIDs, STARs, airways, navaids and coordinates.
- Optional display of kg as metric tons.
- Text size changes with the mouse wheel. Double-click closes the window.
- SimBrief ID can be set in the widget settings or with `simbrief id <name>` in Otto.

[2.0.2]: https://github.com/amosgeva/p42-util-flow-simbrief/releases/tag/v2.0.2
[2.0.1]: https://github.com/amosgeva/p42-util-flow-simbrief/releases/tag/v2.0.1
[2.0.0]: https://github.com/amosgeva/p42-util-flow-simbrief/releases/tag/v2.0.0
