# Changelog

All notable changes to this widget are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.4.0] - Unreleased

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

[1.4.0]: https://github.com/amosgeva/p42-util-flow-wasabidad-simbrief/releases/tag/v1.4.0
