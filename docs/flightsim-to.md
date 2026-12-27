# flightsim.to listing for v2.0.2

Copy each section below into the matching field of the upload form. To keep the headings and lists, copy from the rendered page on GitHub rather than from the raw file. This file is not part of the release zip.

## Before you upload

Rules checked on 2026-12-27: [General Rules for User Uploads](https://flightsim.to/support/article/general-rules-for-user-uploads).

- [ ] **Listing:** wasabidad's v1.3 is already on flightsim.to as [Flow SimBrief OFP](https://flightsim.to/addon/48093/flow-simbrief-ofp). Agree with them whether v2.0.2 becomes an update there or a new listing.
- [ ] **Permission:** keep wasabidad's written permission at hand. flightsim.to can ask for it, and credit alone isn't enough.
- [ ] **Screenshots:** at least two, taken in the sim, 512 x 512 pixels or larger and up to 5 MB each. Good ones: the Overview tab and the Route tab. AI mockups don't count.
- [ ] **Virus scan:** scan the zip on [VirusTotal](https://www.virustotal.com/). It must show zero detections.

## Form fields

| Field | Value |
|---|---|
| File | [p42-util-flow-wasabidad-simbrief-v2.0.2.zip](https://github.com/amosgeva/p42-util-flow-simbrief/releases/download/v2.0.2/p42-util-flow-wasabidad-simbrief-v2.0.2.zip) from the GitHub release, not GitHub's "Source code" zip |
| Version | 2.0.2 |
| Category | User Content > Flow Pro Widgets |
| Simulator | MSFS 2024 and MSFS 2020 |
| License | MIT |
| Price | Free |

## Title

SimBrief OFP Widget for Flow Pro

## Short description

Your latest SimBrief OFP in a tabbed in-sim window: live QNH, fuel plan, weight limits, colour-coded route, METARs and takeoff/landing performance.

## Description

A free widget for Parallel 42 Flow Pro that shows your latest SimBrief flight plan inside the sim. Open it from the Flow wheel and you have your OFP data on screen without alt-tabbing to a browser or tablet.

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
- Parallel 42 Flow Pro (sold separately by Parallel 42)
- A SimBrief account with at least one generated flight plan

**Installation**

1. Quit the sim.
2. Extract the zip into your Community folder, so you have `Community\p42-util-flow-wasabidad-simbrief\manifest.json`.
3. Start the sim, open the Flow wheel editor and add the SimBrief widget from the COMMUNITY category.
4. Set your SimBrief username or numeric Pilot ID in the widget settings, or type `simbrief id <your id>` in the Otto search bar. The Pilot ID is the most reliable.

Updating from an earlier version: delete the old `p42-util-flow-wasabidad-simbrief` folder, install this one, then **remove the SimBrief tile from your Flow wheel and add it again**. Each tile keeps its own copy of the widget, so an old tile keeps running the old version. Then set your SimBrief ID again, because the new tile starts with default settings.

**Good to know**

- It shows the last flight plan you generated on SimBrief. If you see an old flight, generate the new one and press the reload button.
- If the sim has no QNH for an airport, the widget shows the one saved in your OFP, marked `OFP`. It may be out of date.
- The Perf tab only has takeoff and landing data when SimBrief calculated it for your aircraft.

**Credits and license**

Original widget by wasabidad. Versions 1.4 and later by Amos Geva, with the original author's permission.
Free and open source under the MIT license, which is included in the zip.
Source code, issue tracker and full changelog: https://github.com/amosgeva/p42-util-flow-simbrief

Not affiliated with Parallel 42, Navigraph/SimBrief or Microsoft.

## Changelog (for the version field)

**2.0.2**

- The ReadMe now says that Flow Pro is required. The widget works the same as 2.0.0.

**2.0.1**

- Added the MIT license. The widget works the same as 2.0.0.

**2.0.0**

- New: tabbed window with a header bar: Overview, Fuel & Weights, Route, Weather, Perf.
- New: full fuel plan, weight limits with warnings, SID/STAR and planned level changes, OFP METARs, takeoff and landing performance.
- New: copy the route or ATC flight plan, open the OFP PDF.
- New: route colour settings; route colours now use SimBrief's navlog.

**1.4.0** (not released separately, included in 2.0.0)

- Fixed: errors now show the real reason instead of always "Failed to fetch OFP".
- Fixed: no more false errors when SimBrief is slow.
- Fixed: the window no longer opens empty after a sim restart.
- Fixed: route colouring of first/last waypoints, coordinates and navaids.
- Fixed: values could appear in other Flow widgets.
- New: live QNH from the sim weather, with hPa / inHg units.
- New: arrival runway, OFP age, saved OFP shown instantly, status line.
- New: wheel tile shows destination and load status; `simbrief refresh` command.

## Suggested tags

SimBrief, Flow Pro, Parallel 42, OFP, flight planning, utility, MSFS 2024
