# flightsim.to listing

Copy the sections below into the flightsim.to upload form. This file is not part of the release zip.

## Title

SimBrief OFP widget for //42 Flow

## Short description

Your latest SimBrief OFP in a draggable in-sim window: runways, live QNH, cruise level, weights, fuel and a colour-coded route.

## Description

A free widget for Parallel 42 Flow that shows your latest SimBrief flight plan inside the sim. Open it from the Flow wheel and you have your OFP data on screen without alt-tabbing to a browser or tablet.

**What it shows**

- Flight number, aircraft, block time and distance
- Departure and arrival airport, runway, elevation and QNH, plus the alternate
- Initial cruise level, tropopause and transition altitudes
- Average wind, wind component, ISA deviation and cost index
- Passengers, cargo, payload and estimated ZFW / TOW / landing weight
- Block fuel, reserve and reserve + alternate fuel
- The full route, colour-coded by SID, STAR, airway, navaid and coordinate
- When the OFP was generated, so you can tell if it's an old plan

**Features**

- QNH from the sim (its METAR, or its pressure while you're at the airport), with the OFP value as a fallback
- Your last OFP appears instantly, even offline, while the newest one loads
- The wheel tile shows your destination and whether the plan loaded
- Otto search commands: `simbrief`, `simbrief refresh`, `simbrief id <name>`, `simbrief on` / `off`
- Drag the window anywhere, scroll to resize the text, double-click to close
- Optional metric tons display and route colours

**Requirements**

- Microsoft Flight Simulator 2024 (also runs in MSFS 2020)
- Parallel 42 Flow
- A SimBrief account

**Installation**

1. Quit the sim.
2. Extract the zip into your Community folder, so you have `Community\p42-util-flow-wasabidad-simbrief\manifest.json`.
3. Start the sim, open the Flow wheel editor and add the SimBrief widget from the COMMUNITY category.
4. Set your SimBrief username or numeric Pilot ID in the widget settings, or type `simbrief id <your id>` in the Otto search bar. The Pilot ID is the most reliable.

Updating from 1.3: delete the old `p42-util-flow-wasabidad-simbrief` folder first, then install this one.

**Credits**

Original widget by wasabidad. Version 1.4 by Amos Geva, with the original author's permission.
Source code, issue tracker and full changelog: https://github.com/amosgeva/p42-util-flow-wasabidad-simbrief

Not affiliated with Parallel 42, Navigraph/SimBrief or Microsoft.

## Changelog (for the version field)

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
