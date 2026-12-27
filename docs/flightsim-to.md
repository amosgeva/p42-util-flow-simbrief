# flightsim.to listing

Copy the sections below into the flightsim.to upload form. This file is not part of the release zip.

## Title

SimBrief OFP widget for //42 Flow

## Short description

Your latest SimBrief OFP in a tabbed in-sim window: live QNH, fuel plan, weight limits, colour-coded route, METARs and takeoff/landing performance.

## Description

A free widget for Parallel 42 Flow that shows your latest SimBrief flight plan inside the sim. Open it from the Flow wheel and you have your OFP data on screen without alt-tabbing to a browser or tablet.

**What it shows**

- **Header:** callsign, aircraft, departure › arrival, and how old the OFP is (green, amber or red)
- **Overview:** runways, QNH, elevation and scheduled times; cruise level, block time, distance and cost index; block fuel split into its parts; ZFW / TOW / LW against their limits, with a warning near a limit
- **Fuel & Weights:** the full fuel plan and all weights
- **Route:** the colour-coded route with SID, STAR and planned level changes
- **Weather:** the OFP METARs for departure, arrival and alternate
- **Perf:** takeoff speeds, flaps and thrust, landing Vref and distances (when SimBrief calculated them), and cruise data

**Features**

- QNH from the sim (its METAR, or its pressure while you're at the airport), with the OFP value as a fallback
- Your last OFP appears instantly, even offline, while the newest one loads
- The wheel tile shows your destination and whether the plan loaded
- Copy the route or the ATC flight plan to the clipboard, open the OFP PDF
- Otto search commands: `simbrief`, `simbrief refresh`, `simbrief id <name>`, `simbrief on` / `off`
- Drag the window anywhere, scroll to resize the text
- Optional metric tons display, and route colours you can change in the settings

**Requirements**

- Microsoft Flight Simulator 2024 (also runs in MSFS 2020)
- Parallel 42 Flow
- A SimBrief account

**Installation**

1. Quit the sim.
2. Extract the zip into your Community folder, so you have `Community\p42-util-flow-wasabidad-simbrief\manifest.json`.
3. Start the sim, open the Flow wheel editor and add the SimBrief widget from the COMMUNITY category.
4. Set your SimBrief username or numeric Pilot ID in the widget settings, or type `simbrief id <your id>` in the Otto search bar. The Pilot ID is the most reliable.

Updating from an earlier version: delete the old `p42-util-flow-wasabidad-simbrief` folder, install this one, then **remove the SimBrief tile from your Flow wheel and add it again**. Each tile keeps its own copy of the widget, so an old tile keeps running the old version. Then set your SimBrief ID again, because the new tile starts with default settings.

**Credits**

Original widget by wasabidad. Versions 1.4 and later by Amos Geva, with the original author's permission.
Source code, issue tracker and full changelog: https://github.com/amosgeva/p42-util-flow-simbrief

Not affiliated with Parallel 42, Navigraph/SimBrief or Microsoft.

## Changelog (for the version field)

**2.0.1**

- Added the MIT license. The widget works the same as 2.0.0.

**2.0.0**

- New: tabbed window with a header bar: Overview, Fuel & Weights, Route, Weather, Perf.
- New: full fuel plan, weight limits with warnings, SID/STAR and planned level changes, OFP METARs, takeoff and landing performance.
- New: copy the route or ATC flight plan, open the OFP PDF.
- New: route colour settings; route colours now use SimBrief's navlog.

**1.4.0**

- Fixed: errors now show the real reason instead of always "Failed to fetch OFP".
- Fixed: no more false errors when SimBrief is slow.
- Fixed: the window no longer opens empty after a sim restart.
- Fixed: route colouring of first/last waypoints, coordinates and navaids.
- Fixed: values could appear in other Flow widgets.
- New: live QNH from the sim weather, with hPa / inHg units.
- New: arrival runway, OFP age, saved OFP shown instantly, status line.
- New: wheel tile shows destination and load status; `simbrief refresh` command.

## Suggested tags

SimBrief, Flow, Parallel 42, OFP, flight planning, utility, MSFS 2024
