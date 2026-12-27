SIMBRIEF OFP WIDGET FOR //42 FLOW - v2.0.2

Shows your latest SimBrief OFP in a draggable window inside the sim, with tabs for the overview, fuel & weights, route, weather and takeoff/landing performance.

Original widget by wasabidad. Versions 1.4 and later by Amos Geva, with the original author's permission.
Source code, issues and full changelog: https://github.com/amosgeva/p42-util-flow-simbrief
License: MIT, see the LICENSE file.
Not affiliated with Parallel 42, Navigraph/SimBrief or Microsoft.

WELCOME! This widget was created by a //42 Flow PRO user. Pro is a platform for power users. With Pro and basic JavaScript knowledge, you can create custom widgets and share them! Want to learn more?

Check out http://www.parallel42.com/helloflow

DISCLAIMER: You are using user-created content. Parallel 42 is not responsible for distributing or maintaining this widget. Please install at your own risk and practice common sense when vetting the source.

REQUIREMENTS:

- Microsoft Flight Simulator 2024 or 2020
- Parallel 42 Flow Pro (sold separately by Parallel 42)
- A SimBrief account

INSTALLATION:

0: QUIT the sim (MSFS 2024 or MSFS 2020).

1: Locate your Microsoft Flight Simulator COMMUNITY folder. All user-created content is executed from this directory.

MSFS 2024 - Microsoft Store Version
C:\Users\USERNAME\AppData\Local\Packages\Microsoft.Limitless_8wekyb3d8bbwe\LocalCache\Packages\Community

MSFS 2024 - Steam Version
C:\Users\USERNAME\AppData\Roaming\Microsoft Flight Simulator 2024\Packages\Community

MSFS 2020 - Microsoft Store Version
C:\Users\USERNAME\AppData\Local\Packages\Microsoft.FlightSimulator_8wekyb3d8bbwe\LocalCache\Packages\Community

MSFS 2020 - Steam Version
C:\Users\USERNAME\AppData\Roaming\Microsoft Flight Simulator\Packages\Community

Not found?
If you moved your packages during installation, open UserCfg.opt (in the folder one level above "Packages" in the paths above) and look for the line starting with InstalledPackagesPath. Your Community folder is inside that path.

2: Extract the contents of this downloaded widget into your Community folder. You should end up with Community\p42-util-flow-wasabidad-simbrief\manifest.json.
   Updating from an earlier version? Delete the old p42-util-flow-wasabidad-simbrief folder first. After starting the sim,
   remove the SimBrief tile from your wheel and add it again: each tile keeps its own copy of the widget, so an old tile
   keeps running the old version. Then set your SimBrief ID again; the new tile starts with default settings.

3: Load into your sim, open Flow, and you'll find imported content in the COMMUNITY directory within the Editor mode.

USAGE:

- Set your SimBrief username or numeric Pilot ID in the widget settings (the Pilot ID is the most reliable), or type "simbrief id <name>" in the Otto search bar.
- Click the tile to open or close the OFP window. Each time it opens it loads your latest OFP; the last one is shown right away while it loads, even offline.
- Drag the title bar to move the window, scroll over it to change the text size, close it with the X button or by double-clicking the title bar.
- The header buttons reload the OFP, copy the route and close the window. The Route tab can also copy the ATC flight plan and open the OFP PDF.
- QNH marked LIVE comes from the sim (its METAR, or its pressure while you are at the airport). QNH marked OFP comes from the METAR saved in the OFP.
- Route colours can be changed in the widget settings.
- Otto commands: simbrief | simbrief on | simbrief off | simbrief refresh | simbrief id <name>

CHANGELOG:

v2.0.2
- The ReadMe now says that the widget needs Flow Pro. The widget works the same as v2.0.0 and v2.0.1.

v2.0.1
- Added the MIT license. The widget works the same as v2.0.0, so there is no need to update from it.

v2.0.0
- New: redesigned window with a header (flight, OFP age, reload / copy / close buttons) and tabs: Overview, Fuel & Weights, Route, Weather, Perf.
- New: full fuel plan, weights against their limits with warnings, SID/STAR and planned level changes, OFP METARs, takeoff and landing performance.
- New: copy the route or ATC flight plan, open the OFP PDF, open SimBrief.
- New: route colour settings; route colours now use SimBrief's navlog.
- Changed: double-click closes the window only on the title bar.

v1.4.0
- Fixed: errors now show the real reason (for example SimBrief's "Unknown UserID") instead of always "Failed to fetch OFP".
- Fixed: slow SimBrief responses no longer show a false error (timeout raised from 2.5 to 15 seconds).
- Fixed: the window no longer opens empty after a sim restart or with "simbrief on".
- Fixed: route colouring no longer marks every first/last waypoint as SID/STAR; coordinates and navaids are recognised better.
- Fixed: values could be written into other Flow widgets that use the same element names.
- Fixed: typos, untrimmed/unencoded SimBrief id.
- New: live QNH from the sim weather, with units (hPa / inHg).
- New: arrival runway, OFP generation time in UTC with its age.
- New: last OFP is cached and shown immediately; a status line shows refreshing / update failures.
- New: the tile shows the destination, turns active while the window is open and shows loading/error states; hover shows the flight.
- New: window opens at a sensible default position (your old position is reset once).
- New: Otto commands "simbrief refresh" and "simbrief on/off/id" with clearer results.

v1.3 (2023-03-30)
- Route colorize, metric tons, font size via scroll wheel.
