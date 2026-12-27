# SimBrief OFP widget for //42 Flow

[![CI](https://github.com/amosgeva/p42-util-flow-simbrief/actions/workflows/ci.yml/badge.svg)](https://github.com/amosgeva/p42-util-flow-simbrief/actions/workflows/ci.yml)

A free [Parallel 42 Flow Pro](https://parallel42.com/) widget for Microsoft Flight Simulator 2024 (it also runs in MSFS 2020). It shows your latest [SimBrief](https://www.simbrief.com/) OFP in a small window you can drag anywhere in the sim, so you don't need to alt-tab to a browser or tablet.

## What it shows

The header shows the callsign, aircraft and airports, a badge with the OFP's age (green under 12 hours, amber under 24, red after that), and buttons to reload the OFP, copy the route and close the window. Below it are five tabs:

| Tab | What's on it |
|---|---|
| Overview | Departure and arrival with runway, QNH, elevation, transition altitude and scheduled times; cruise level, block time, distance and cost index; block fuel split into its parts; ZFW, TOW and landing weight against their limits, amber within 3% of a limit and red above it |
| Fuel & Weights | The full fuel plan, from taxi to planned landing fuel, and passengers, cargo, payload, OEW and the three weights against their limits |
| Route | The route from runway to runway, colour-coded by SID, STAR, airway, navaid and coordinate; SID and STAR names, distances, initial cruise and planned level changes; buttons to copy the route or the ATC flight plan, open the OFP PDF and open SimBrief |
| Weather | The METARs saved in the OFP for departure, arrival and alternate, with each airport's QNH |
| Perf | Takeoff speeds, flaps, thrust and runway data, and landing Vref, flaps, brakes and distances, when SimBrief calculated them for your aircraft; cruise speed, winds, ISA deviation and tropopause |

QNH comes from the sim: from its METAR for the airport, or, while your aircraft is within 10 nm of the airport, from the sim's pressure at the aircraft. Those values are marked `LIVE`. If neither is available, the widget shows the QNH from the METAR saved in your OFP and marks it `OFP`.

The last OFP is saved, so it appears instantly when you open the window, even offline, while the widget fetches the newest one.

## Requirements

- Microsoft Flight Simulator 2024 or 2020
- [Parallel 42 Flow Pro](https://parallel42.com/) (sold separately by Parallel 42)
- A SimBrief account and at least one generated flight plan

## Installation

1. Download the latest zip from [Releases](https://github.com/amosgeva/p42-util-flow-simbrief/releases).
2. Quit the sim.
3. Extract the zip into your Community folder. You should end up with `Community\p42-util-flow-wasabidad-simbrief\manifest.json`.
4. Start the sim, open the Flow wheel editor and add the **SimBrief** widget from the COMMUNITY category to your wheel.

| Sim | Default Community folder |
|---|---|
| MSFS 2024, Microsoft Store / Game Pass | `%LOCALAPPDATA%\Packages\Microsoft.Limitless_8wekyb3d8bbwe\LocalCache\Packages\Community` |
| MSFS 2024, Steam | `%APPDATA%\Microsoft Flight Simulator 2024\Packages\Community` |
| MSFS 2020, Microsoft Store / Game Pass | `%LOCALAPPDATA%\Packages\Microsoft.FlightSimulator_8wekyb3d8bbwe\LocalCache\Packages\Community` |
| MSFS 2020, Steam | `%APPDATA%\Microsoft Flight Simulator\Packages\Community` |

If you chose a different location when installing the sim, open `UserCfg.opt` (one folder above `Packages` in the paths above) and look for the line starting with `InstalledPackagesPath`. The Community folder is inside that path.

### Updating from an earlier version

1. Quit the sim, delete the old `p42-util-flow-wasabidad-simbrief` folder from your Community folder, and install the new one.
2. Start the sim, open the Flow wheel editor, **remove the SimBrief tile from your wheel and add it again** from the COMMUNITY category.
3. Set your SimBrief ID again in the new tile's settings (or type `simbrief id <your id>` in Otto), along with any other settings you had changed.

Flow gives every tile its own copy of the widget and its own settings, so a tile added before the update keeps running the old version until you replace it, and the new tile starts with default settings. The window opens at a new default position once.

## Usage

1. Set your SimBrief ID: open the widget settings in the Flow wheel editor, or type `simbrief id <your id>` in the Otto search bar. You can use your SimBrief username or your numeric Pilot ID (shown in your SimBrief account settings). The Pilot ID is the most reliable.
2. Click the tile on the Flow wheel to open the window. Each time it opens, it loads your latest OFP.
3. Drag the title bar to move the window. Scroll over the window to change the text size. Close it with the X button, by double-clicking the title bar, or by clicking the tile again.

### Otto search commands

| Command | Action |
|---|---|
| `simbrief` | Show or hide the OFP window |
| `simbrief on` / `simbrief show` | Show the window and load the latest OFP |
| `simbrief off` / `simbrief hide` | Hide the window |
| `simbrief refresh` | Load the latest OFP again |
| `simbrief id <name>` | Set your SimBrief username or Pilot ID, then load your OFP |

### Settings

| Setting | Default | What it does |
|---|---|---|
| SimBrief ID | empty | Your SimBrief username or numeric Pilot ID |
| Route colorize | on | Colour SIDs, STARs, airways, navaids and coordinates in the route |
| Kg as tonne (mt) | off | Show weights planned in kg as metric tons, e.g. `65.0 mt` |
| Close flow wheel | on | Close the Flow wheel after opening or closing the window |
| Route color: SID, STAR, airways, navaids, coordinates | pastel colours | The colour for each kind of route item |

## Troubleshooting

| Problem | Fix |
|---|---|
| `Error: Unknown UserID` | Check the ID in the widget settings. If you use your username, try your numeric Pilot ID instead. |
| The OFP is from an old flight | Generate a new flight on SimBrief, then press the reload button or type `simbrief refresh`. The badge in the header shows the OFP's age. |
| QNH is marked `OFP` | The sim had no QNH for that airport, so the value comes from the METAR saved in your OFP and may be out of date. Departure QNH switches to the sim's value while you are at the airport. |
| `Update failed: ...` under the tabs | The window still shows your saved OFP. The message says why the latest one couldn't be loaded, for example no internet connection. |
| The text is too small or too large | Scroll the mouse wheel over the window. |
| The Perf tab has no takeoff or landing data | SimBrief only calculates takeoff and landing performance for supported aircraft, when it's enabled in the flight planning options. |

## Development

Flow widgets are one HTML, CSS and JavaScript file each, stored inside the Flow template JSON. In this repo they live as normal files in `src/`, and a build script packs them into the template.

```
src/                 widget source: code.js, code.html, code.css
tools/build.js       packs src/ into the Flow template, regenerates layout.json, builds the release zip
tests/               tests that run the widget against a mocked Flow API
Flow/templates/      the packed Flow template (generated, but committed because MSFS loads it)
ContentInfo/         thumbnail shown in the sim's content manager
manifest.json        MSFS package manifest; package_version is the widget version
ReadMe.txt           install notes included in the release zip
LICENSE              MIT license, also included in the release zip
```

```sh
npm install        # test dependencies only (Node.js 22.22.2+); building needs plain Node.js 20+
npm run build      # src/ -> Flow/templates/*.json and layout.json
npm run check      # fail if the template is out of date with src/
npm test           # build, then run the tests
npm run package    # build, then write dist/p42-util-flow-wasabidad-simbrief-v<version>.zip
```

### Editing live in the sim

Flow Pro's script editor has a **Working Directory** setting. Point it at this repo's `src/` folder and Flow reloads the widget each time you save a file (only while the editor window is open). When you're done, run `npm run build` so the template matches `src/`.

For debugging, open `http://127.0.0.1:19999` in a browser while the sim is running, or use the Coherent GT debugger from the MSFS SDK, and select //42 Flow.

### Browser limits

The sim's UI runs on Coherent GT, which is based on Chrome 49 (2016). Widget code can't use `async`/`await`, `padStart`, `Object.values`, optional chaining or CSS grid. The tests parse the code as ES2015 and fail if they find those APIs.

The [Flow scripting docs](https://parallel42.com/blogs/flow-documentation) list the available hooks and APIs. For return values the docs don't describe, the community type definitions in [ranbogmord/types-p42-flow](https://github.com/ranbogmord/types-p42-flow) help.

### Releasing

1. Update `package_version` in `manifest.json` and `version` in `package.json` (a test checks they match).
2. Add the new version to `CHANGELOG.md` and `ReadMe.txt`.
3. Run `npm test` and commit.
4. Tag the commit, e.g. `git tag v1.4.1 && git push --tags`. The release workflow checks the tag against the manifest, runs the tests and creates a draft GitHub release with the zip and the changelog section as notes.
5. Review and publish the draft, then upload the same zip to flightsim.to.

## Credits

- Original widget (versions 1.0 to 1.3) by **wasabidad**.
- Maintained from version 1.4 by **Amos Geva**, with the original author's permission.
- Flow by [Parallel 42](https://parallel42.com/). Flight plan data from [SimBrief](https://www.simbrief.com/) by Navigraph.

This is a community project. It is not affiliated with or endorsed by Parallel 42, Navigraph/SimBrief or Microsoft. Parallel 42 does not support or maintain user-created widgets. Install it at your own risk.

## License

[MIT](LICENSE), agreed with the original author. Copyright (c) 2023 wasabidad, 2026 Amos Geva.
