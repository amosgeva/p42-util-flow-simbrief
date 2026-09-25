// SimBrief OFP widget v__VERSION__
// Edit the files in src/ and run `node tools/build.js` to pack them into Flow/templates/*.json.
// Flow runs in Coherent GT (Chrome 49): avoid async/await, padStart, Object.values and similar newer APIs.

//---- color customization for route ---
// color values for route (dct, sid, star, airway, vor)
// https://www.w3schools.com/colors/colors_names.asp
const dct_color = 'lightgrey';
const sid_color = 'mistyrose';
const star_color = 'darkseagreen';
const dep_airport_color = 'palevioletred';
const arr_airport_color = 'lightgreen';
const airway_color = 'lightblue';
const vor_color = 'lightgoldenrodyellow';
const coord_color = 'cadetblue';
// ----------

const empty_value = "--"; // what to display for empty values
const tonne_value = 'mt';	// how to display metric tons
const close_wheel_ms = 200;  //ms delay to close
const fetch_timeout_ms = 15000; // SimBrief can be slow; only report a timeout after this long
const id_change_delay_ms = 1500; // wait for the user to finish typing the id before reloading
const nearby_nm = 10; // within this distance of an airport, the sim's pressure at the aircraft is its QNH
const clickToClose = '<br><i>Double-click to close</i>';
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// valid font sizes cycled through scroll wheel
const font_sizes = ["medium", "large", "x-large", "xx-large"];
const max_widths = ["430px", "500px", "680px", "880px"];

// route token patterns
const re_procedure = /^[A-Z]{3,6}\d[A-Z]?$/;         // SID/STAR, e.g. DOCK1B, PAITH6
const re_airway = /^[A-Z]{1,2}\d{1,4}[A-Z]?$/;       // e.g. UL607, Q29, J80
const re_coord = /^(\d{2}|\d{4})[NS](\d{3}|\d{5})[EW]$|^[NS]\d{2,4}[EW]\d{3,5}$/; // e.g. 50N020W, 5530N02000W
const re_navaid = /^[A-Z]{2,3}$/;                     // VOR/NDB

let host_el = null;
let fields = {};          // elements with a data-f attribute, by name
let fetch_timeout = null;
let id_change_timeout = null;
let request_seq = 0;      // only the latest request may update the window
let loading = false;
let last_error = null;
let live_qnh = {};        // live QNH from the sim's weather, by 'dep'/'arr'
let metar_logged = {};    // airports already reported as having no METAR, logged once per session
let destroyed = false;

// storage
this.store = {
	simbrief_show: false,    // enable/disable window
	simbrief_id: null,		// storage of simbrief id or name
	// settings
	route_colors: true,         // colorize route
	show_mt: false,       //  show metric tons
	close_wheel: true,         // whether to close wheel
	font_size: 2,            // font size value corresponding to font_sizes array
	ofp: null               // summary of the last OFP (see parseOFP), shown right away on the next session
}

// load from storage
const stored = this.$api.datastore.import(this.store);
if (stored && typeof stored === 'object') Object.assign(this.store, stored);

const save = () => this.$api.datastore.export(this.store);

const getId = () => str(this.store.simbrief_id) || null;


// toggle on/off
run(() => {
	if (this.store.simbrief_show) {
		this.showWindow(false);
	} else {
		this.openWindow();
	}
	return this.store.close_wheel ? close_wheel_ms : true;
});

// update the center tile description
info(() => {
	const o = this.store.ofp;
	if (!getId()) return 'SimBrief<br>No id/name set';
	if (!o) return 'SimBrief<br>' + (loading ? 'Loading...' : 'No OFP loaded');
	return 'SimBrief<br>' + escapeHtml(joinParts([o.airline + o.flight_number, o.aircraft], ' ')) +
		'<br>' + escapeHtml(joinParts([o.dep.icao, o.arr.icao], '-'));
});

// tile icon, overlaid with the destination once an OFP is loaded
state(() => {
	const o = this.store.ofp;
	return 'mdi:clipboard-clock-outline' + (o && o.arr.icao ? ':' + o.arr.icao : '');
});

style(() => {
	if (loading) return 'armed';
	if (last_error) return 'error';
	return this.store.simbrief_show ? 'active' : null;
});

this.defineSettings = () => settings_define({
	simbrief_id: {
		type: 'text',
		label: 'SimBrief ID',
		value: this.store.simbrief_id || '',
		description: 'Your SimBrief username or numeric Pilot ID. The Pilot ID is the most reliable.',
		changed: (value) => {
			this.setId(value);
		}
	},
	route_colors: {
		type: 'checkbox',
		label: 'Route colorize',
		value: this.store.route_colors,
		description: 'Color SIDs, STARs, airways, navaids and coordinates in the route.',
		changed: (value) => {
			this.store.route_colors = value;
			save();
			this.render();
		}
	},
	show_mt: {
		type: 'checkbox',
		label: 'Kg as tonne (mt)',
		value: this.store.show_mt,
		description: 'Show weights planned in kg as metric tons.',
		changed: (value) => {
			this.store.show_mt = value;
			save();
			this.render();
		}
	},
	close_wheel: {
		type: 'checkbox',
		label: 'Close flow wheel',
		value: this.store.close_wheel,
		description: 'Close the Flow wheel after opening or closing the OFP window.',
		changed: (value) => {
			this.store.close_wheel = value;
			save();
		}
	}
});
this.defineSettings();

// store a new id; a different id invalidates the cached OFP
this.setId = (value) => {
	const id = str(value);
	const changed = id !== (getId() || '');
	this.store.simbrief_id = id || null;
	if (changed) {
		this.store.ofp = null;
		live_qnh = {};
		last_error = null;
	}
	save();
	if (!changed) return;
	this.render();
	// settings may report every keystroke, so wait until typing stops
	clearTimeout(id_change_timeout);
	id_change_timeout = setTimeout(() => {
		if (this.store.simbrief_show) this.refresh();
	}, id_change_delay_ms);
}

// show the window with the cached OFP and fetch the latest one
this.openWindow = () => {
	this.showWindow(true);
	this.render();
	// the saved OFP gets live QNH right away rather than after the refresh
	this.fetchLiveQnh();
	this.refresh();
}

this.refresh = () => {
	const id = getId();
	if (id) {
		this.fetchOFP(id);
	} else {
		this.renderState();
	}
}

// make call to simbrief API
this.fetchOFP = (id) => {
	const req = ++request_seq;
	// support both simbrief user name and numeric pilot id
	const by_userid = /^\d+$/.test(id);
	const url = 'https://www.simbrief.com/api/xml.fetcher.php?' + (by_userid ? 'userid=' : 'username=') +
		encodeURIComponent(id) + '&json=1';

	loading = true;
	last_error = null;
	this.renderState();

	clearTimeout(fetch_timeout);
	fetch_timeout = setTimeout(() => {
		// a late response is still accepted and clears this error
		if (req === request_seq && loading) this.fetchFailed(req, 'SimBrief did not respond within ' + (fetch_timeout_ms / 1000) + ' seconds.');
	}, fetch_timeout_ms);

	fetch(url)
		.then((response) => response.text())
		.then((text) => {
			if (req !== request_seq || destroyed) return;
			let data = null;
			try {
				data = JSON.parse(text);
			} catch (e) {
				throw new Error('SimBrief returned an unreadable response.');
			}
			if (!data || isEmpty(data.general)) {
				// SimBrief explains failures in fetch.status, e.g. "Error: Unknown UserID"
				const status = str(getPath(data, 'fetch.status'));
				const reason = (status && status !== 'Success') ? status + '.' : 'No OFP found for "' + id + '".';
				const hint = by_userid ? 'Verify your Pilot ID and set it again.' : 'Try using your Pilot ID instead of the user name.';
				throw new Error(reason + ' ' + hint);
			}
			let ofp = null;
			try {
				ofp = parseOFP(data);
			} catch (e) {
				throw new Error('Could not read the OFP (' + e.message + ').');
			}
			clearTimeout(fetch_timeout);
			loading = false;
			last_error = null;
			live_qnh = {};
			this.store.ofp = ofp;
			save();
			this.render();
			this.fetchLiveQnh();
		})
		.catch((e) => {
			const offline = e instanceof TypeError && /fetch/i.test(e.message);
			this.fetchFailed(req, offline ? 'Could not reach SimBrief. Check your internet connection.' : (e && e.message) || String(e));
		});
}

this.fetchFailed = (req, message) => {
	if (req !== request_seq || destroyed) return;
	clearTimeout(fetch_timeout);
	loading = false;
	last_error = message;
	this.renderState();
}

// the OFP METAR can be hours old, so ask the sim for its current weather
this.fetchLiveQnh = () => {
	const o = this.store.ofp;
	if (!o) return;
	['dep', 'arr'].forEach((key) => {
		const airport = o[key];
		const icao = airport.icao;
		if (!icao) return;
		const apply = (qnh) => {
			const current = this.store.ofp;
			if (destroyed || !current || current[key].icao !== icao) return;
			live_qnh[key] = { icao: icao, qnh: qnh };
			this.renderQnh(key);
		};

		// at the airport, the sim's own pressure is its QNH; the METAR below replaces it if one comes back
		const nearby = this.pressureNear(airport);
		if (nearby) apply(nearby);

		try {
			// the callback's arguments aren't documented, so look at all of them
			const returned = this.$api.weather.find_metar_by_icao(icao, function () {
				const args = Array.prototype.slice.call(arguments);
				let qnh = null;
				for (let i = 0; i < args.length && !qnh; i++) qnh = liveQNH(args[i]);
				if (qnh) {
					apply(qnh);
				} else if (!metar_logged[icao]) {
					// shows in the Flow editor console; tells a missing report apart from an unexpected format
					metar_logged[icao] = true;
					console.log('SimBrief: no METAR QNH for ' + icao + ', callback got ' + args.length + ' argument(s): ' + describe(args));
				}
			});
			const qnh = liveQNH(returned);
			if (qnh) apply(qnh);
			else if (returned !== undefined) console.log('SimBrief: METAR lookup for ' + icao + ' returned ' + describe(returned));
		} catch (e) {
			console.log('SimBrief: live METAR lookup failed for ' + icao + ': ' + e);
		}
	});
}

// sea level pressure at the aircraft, when the aircraft is at this airport
this.pressureNear = (airport) => {
	const lat = toNumber(airport.lat);
	const lon = toNumber(airport.lon);
	if (lat === null || lon === null) return null;
	let plane_lat, plane_lon, pressure;
	try {
		plane_lat = toNumber(this.$api.variables.get('A:PLANE LATITUDE', 'degrees'));
		plane_lon = toNumber(this.$api.variables.get('A:PLANE LONGITUDE', 'degrees'));
		pressure = toNumber(this.$api.variables.get('A:SEA LEVEL PRESSURE', 'millibars'));
	} catch (e) {
		console.log('SimBrief: could not read sim pressure: ' + e);
		return null;
	}
	if (plane_lat === null || plane_lon === null || pressure === null) return null;
	if (distanceNm(lat, lon, plane_lat, plane_lon) > nearby_nm) return null;
	return formatPressure(pressure, /(^|\s)A\d{4}(\s|=|$)/.test(airport.metar));
}

// keep only what the window shows, so the stored copy stays small
function parseOFP(d) {
	const alternate = Array.isArray(d.alternate) ? d.alternate[0] : d.alternate;
	return {
		time_generated: str(getPath(d, 'params.time_generated')),
		airac: str(getPath(d, 'params.airac')),
		units: str(getPath(d, 'params.units')).toLowerCase().indexOf('lb') === 0 ? 'lb' : 'kg',
		airline: str(getPath(d, 'general.icao_airline')),
		flight_number: str(getPath(d, 'general.flight_number')),
		aircraft: str(getPath(d, 'aircraft.icaocode')),
		distance: str(getPath(d, 'general.route_distance')),
		block_time: str(getPath(d, 'times.sched_block')),
		route: str(getPath(d, 'general.route')),
		dep: parseAirport(d.origin),
		arr: parseAirport(d.destination),
		altn: parseAirport(alternate),
		crz_alt: str(getPath(d, 'general.initial_altitude')),
		tropo_alt: str(getPath(d, 'general.avg_tropopause')),
		pax: str(getPath(d, 'weights.pax_count')),
		cargo: str(getPath(d, 'weights.cargo')),
		payload: str(getPath(d, 'weights.payload')),
		zfw: str(getPath(d, 'weights.est_zfw')),
		tow: str(getPath(d, 'weights.est_tow')),
		ldw: str(getPath(d, 'weights.est_ldw')),
		ramp_fuel: str(getPath(d, 'fuel.plan_ramp')),
		reserve_fuel: str(getPath(d, 'fuel.reserve')),
		altn_burn: str(getPath(d, 'fuel.alternate_burn')),
		wind_dir: str(getPath(d, 'general.avg_wind_dir')),
		wind_spd: str(getPath(d, 'general.avg_wind_spd')),
		wind_comp: str(getPath(d, 'general.avg_wind_comp')),
		isa_dev: str(getPath(d, 'general.avg_temp_dev')),
		costindex: str(getPath(d, 'general.costindex'))
	};
}

function parseAirport(a) {
	a = a || {};
	return {
		icao: str(a.icao_code),
		iata: str(a.iata_code),
		rwy: str(a.plan_rwy),
		elev: str(a.elevation),
		trans_alt: str(a.trans_alt),
		metar: str(a.metar),
		lat: str(a.pos_lat),
		lon: str(a.pos_long)
	};
}

// set all values in the simbrief plan screen
this.render = () => {
	const o = this.store.ofp;
	if (!host_el || !o) {
		this.renderState();
		return;
	}
	const unit = o.units;
	const mt = this.store.show_mt;

	setValue("ofptime", formatOfpTime(o.time_generated));
	setValue("airac", o.airac);

	// Flight section: airline type, time, distance
	setValue("flightno", joinParts([o.airline + o.flight_number]));
	setValue("aircraft", o.aircraft);
	setValue("time", formatDuration(o.block_time));
	setValue("distance", addSuffix(o.distance, "nm"));

	// Departure section: airport, rwy, elevation, qnh
	setValue("dep_airport", joinParts([o.dep.icao, o.dep.iata], " / "));
	setValue("dep_rwy", o.dep.rwy);
	setValue("dep_elev", addSuffix(o.dep.elev, "ft"));
	this.renderQnh('dep');

	// Arrival section: airport, rwy, elevation, qnh, alternate
	setValue("arr_airport", joinParts([o.arr.icao, o.arr.iata], " / "));
	setValue("arr_rwy", o.arr.rwy);
	setValue("arr_elev", addSuffix(o.arr.elev, "ft"));
	this.renderQnh('arr');
	setValue("alt_airport", o.altn.icao);

	// Altitude section: cruise, tropopause, transition
	setValue("crz_alt", formatCruiseAlt(o.crz_alt, o.dep.trans_alt));
	setValue("tropo_alt", addSuffix(o.tropo_alt, "ft"));
	setValue("trans_alt", formatTransAlt(o.dep.trans_alt, o.arr.trans_alt));

	// Cruise section
	setValue("avg_wind", joinParts([o.wind_dir, o.wind_spd], " / "));
	setValue("wind_comp", formatSigned(o.wind_comp, 'H', 'T'));
	setValue("wind_isa", formatSigned(o.isa_dev, 'M', 'P'));
	setValue("costindex", o.costindex);

	// Load section: pax, cargo, payload
	setValue("pax", o.pax);
	setValue("cargo", formatWeight(o.cargo, unit, mt));
	setValue("payload", formatWeight(o.payload, unit, mt));

	// Weight section
	setValue("est_zfw", formatWeight(o.zfw, unit, mt));
	setValue("est_tow", formatWeight(o.tow, unit, mt));
	setValue("est_ldw", formatWeight(o.ldw, unit, mt));

	// Fuel section
	setValue("plan_ramp", formatWeight(o.ramp_fuel, unit, mt));
	setValue("reserve_fuel", formatWeight(o.reserve_fuel, unit, mt));
	const reserve = toNumber(o.reserve_fuel);
	setValue("reserve_alt_fuel", reserve === null ? empty_value : formatWeight(reserve + (toNumber(o.altn_burn) || 0), unit, mt));

	// Route, prefixed and suffixed with airport/runway
	setHtml("route", formatRoute(o, this.store.route_colors));

	this.renderState();
}

// live QNH when the sim has it, otherwise the one from the OFP METAR
this.renderQnh = (key) => {
	const o = this.store.ofp;
	if (!o) return;
	const live = live_qnh[key];
	if (live && live.icao === o[key].icao) {
		setValue(key + "_qnh", live.qnh);
		return;
	}
	const qnh = getQNH(o[key].metar);
	setHtml(key + "_qnh", qnh ? escapeHtml(qnh) + '&nbsp;<span class="tag_class">ofp</span>' : empty_value);
}

// switch between the message panel and the plan, and update the status line
this.renderState = () => {
	if (!host_el) return;
	let message = null;
	if (!getId()) {
		message = 'SimBrief id not set. Set it in the widget settings or type <b>simbrief id &lt;name&gt;</b> in Otto.' + clickToClose;
	} else if (!this.store.ofp) {
		if (loading) {
			message = 'Loading SimBrief OFP...';
		} else {
			message = (last_error ? escapeHtml(last_error) : 'No OFP loaded.') + clickToClose;
		}
	}
	const error_div = host_el.querySelector(".error_div_class");
	const main_div = host_el.querySelector(".main_div_class");
	error_div.style.display = message ? 'flex' : 'none';
	main_div.style.display = message ? 'none' : 'flex';
	if (message) setHtml("errormsg", message);
	setValue("status", loading ? 'refreshing...' : (last_error ? 'update failed: ' + last_error : ''), '');
}

// whether to show/hide the simbrief plan
this.showWindow = (show) => {
	this.store.simbrief_show = show;
	if (host_el) host_el.style.display = show ? 'flex' : 'none';
	// save state in database
	save();
}

// otto: simbrief [on | off | refresh | id <name>]
search(['simbrief'], (query, callback) => {
	const args = str(query).split(/\s+/).slice(1);
	const cmd = (args[0] || '').toLowerCase();
	const usage = 'simbrief [on | off | refresh | id &lt;SimBrief id or name&gt;]';
	let label = 'SimBrief';
	let subtext = usage;
	let action = null;

	if (!cmd) {
		label = this.store.simbrief_show ? 'Hide SimBrief OFP' : 'Show SimBrief OFP';
		action = () => this.store.simbrief_show ? this.showWindow(false) : this.openWindow();
	} else if (cmd === 'on' || cmd === 'show') {
		label = 'Show SimBrief OFP';
		action = () => this.openWindow();
	} else if (cmd === 'off' || cmd === 'hide') {
		label = 'Hide SimBrief OFP';
		action = () => this.showWindow(false);
	} else if (cmd === 'refresh') {
		label = 'Reload latest SimBrief OFP';
		action = () => this.openWindow();
	} else if (cmd === 'id') {
		if (args[1]) {
			label = 'Set SimBrief id to ' + escapeHtml(args[1]);
			subtext = 'Then loads your latest OFP';
			action = () => {
				this.setId(args[1]);
				this.defineSettings(); // let the settings page show the new id
				this.openWindow();
			};
		} else {
			label = 'Set SimBrief id';
			subtext = 'Type: simbrief id &lt;SimBrief id or name&gt;';
		}
	}

	callback([{
		uid: 'simbrief_uid',
		label: label,
		subtext: subtext,
		execute: action ? () => {
			action();
			return false;
		} : null
	}]);
});


// be a good little widget...
exit(() => {
	destroyed = true;
	request_seq++;
	clearTimeout(fetch_timeout);
	clearTimeout(id_change_timeout);
})

// handlers for actions on main window
this.setHandlers = () => {
	// handle wheel scroll to change font
	host_el.onmousewheel = (event) => {
		// scrolling up
		if (event.deltaY < 0) {
			if (this.store.font_size < font_sizes.length - 1) this.store.font_size++;
		} else { // scrolling down
			if (this.store.font_size != 0) this.store.font_size--;
		}
		// update font size
		this.updateSize();

		// save to db
		save();
	}

	// handle double click to dismiss window
	host_el.ondblclick = () => {
		// hide window if double clicked
		this.showWindow(false);
	}
}

this.updateSize = () => {
	if (host_el) {
		host_el.style.fontSize = font_sizes[this.store.font_size];
		host_el.style.maxWidth = max_widths[this.store.font_size];
	}
}

html_created((el) => {
	// look up elements inside this widget only; the sim UI is shared by every Flow widget
	host_el = (el && el.id === 'p42_simbrief') ? el : ((el && el.querySelector && el.querySelector('#p42_simbrief')) || document.querySelector('#p42_simbrief'));
	if (!host_el) return;
	fields = {};
	const nodes = host_el.querySelectorAll('[data-f]');
	for (let i = 0; i < nodes.length; i++) {
		fields[nodes[i].getAttribute('data-f')] = nodes[i];
	}
	// set saved font size
	this.updateSize();
	// event on window handlers
	this.setHandlers();
	if (this.store.simbrief_show) {
		this.openWindow();
	} else {
		this.showWindow(false);
	}
});


// ---- formatting helpers ----

// all values set through these two
function setValue(name, value, empty) {
	const el = fields[name];
	if (el) {
		el.textContent = isEmpty(value) ? (empty === undefined ? empty_value : empty) : String(value);
	} else {
		// for debugging
		console.log("SimBrief: field not found: " + name);
	}
}

function setHtml(name, html) {
	const el = fields[name];
	if (el) {
		el.innerHTML = html;
	} else {
		console.log("SimBrief: field not found: " + name);
	}
}

// format all suffixed values consistently
function addSuffix(value, s) {
	if (isEmpty(value)) return empty_value;
	const n = toNumber(value);
	return (n === null ? value : n) + " " + s;
}

// extract QNH from a METAR, e.g. Q1013 -> "1013 hPa", A2992 -> "29.92 inHg"
function getQNH(metar) {
	if (isEmpty(metar) || typeof metar !== 'string') return null;
	const tokens = metar.toUpperCase().split(/\s+/);
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i].replace(/=+$/, '');
		if (t === 'RMK') break;
		let m = /^Q(\d{4})$/.exec(t);
		if (m) return Number(m[1]) + ' hPa';
		m = /^A(\d{4})$/.exec(t);
		if (m) return m[1].slice(0, 2) + '.' + m[1].slice(2) + ' inHg';
	}
	return null;
}

// the METAR API's result isn't documented: accept a METAR string, a METAR object or a list of them
function liveQNH(result) {
	const m = Array.isArray(result) ? result[0] : result;
	if (isEmpty(m)) return null;
	if (typeof m === 'string') return getQNH(m);
	if (typeof m !== 'object') return null;
	return getQNH(m.metarString) || getQNH(m.metar) || getQNH(m.raw) || altimeterQNH(m.altimeterQ);
}

// altimeter setting as a number, in hPa, inHg or Pa
function altimeterQNH(value) {
	const n = toNumber(value);
	if (n === null) return null;
	if (n > 850 && n < 1100) return Math.round(n) + ' hPa';
	if (n > 25 && n < 35) return n.toFixed(2) + ' inHg';
	if (n > 85000 && n < 110000) return Math.round(n / 100) + ' hPa';
	return null;
}

// in the unit the airport reports in (A2992 METARs use inHg)
function formatPressure(millibars, in_hg) {
	if (!(millibars > 850 && millibars < 1100)) return null;
	return in_hg ? (millibars * 0.02953).toFixed(2) + ' inHg' : Math.round(millibars) + ' hPa';
}

function distanceNm(lat1, lon1, lat2, lon2) {
	const rad = Math.PI / 180;
	const a = Math.pow(Math.sin((lat2 - lat1) * rad / 2), 2) +
		Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.pow(Math.sin((lon2 - lon1) * rad / 2), 2);
	return 3440.065 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function describe(value) {
	try {
		const s = JSON.stringify(value);
		return s === undefined ? String(value) : s.slice(0, 400);
	} catch (e) {
		return String(value);
	}
}

// OFP generation time as "25 Sep 14:32Z (3h ago)"
function formatOfpTime(seconds) {
	const n = toNumber(seconds);
	if (!n) return empty_value;
	const date = new Date(n * 1000);
	return pad2(date.getUTCDate()) + ' ' + months[date.getUTCMonth()] + ' ' +
		pad2(date.getUTCHours()) + ':' + pad2(date.getUTCMinutes()) + 'Z (' + formatAge(Date.now() - date.getTime()) + ')';
}

function formatAge(ms) {
	const minutes = Math.floor(ms / 60000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return minutes + 'm ago';
	const hours = Math.floor(minutes / 60);
	if (hours < 48) return hours + 'h ago';
	return Math.floor(hours / 24) + 'd ago';
}

function formatDuration(seconds) {
	const n = toNumber(seconds);
	if (n === null) return empty_value;
	const total_minutes = Math.floor(n / 60);
	return pad2(Math.floor(total_minutes / 60)) + ':' + pad2(total_minutes % 60);
}

function pad2(num) {
	return (num < 10 ? '0' : '') + num;
}

// to handle cases where we convert something like -57 to H57
function formatSigned(value, neg_char, pos_char) {
	const n = toNumber(value);
	if (n === null) return isEmpty(value) ? empty_value : value;
	return n < 0 ? neg_char + (-n) : pos_char + n;
}

// if trans alts are different show both
function formatTransAlt(dep_trans_alt, arr_trans_alt) {
	const dep = toNumber(dep_trans_alt);
	const arr = toNumber(arr_trans_alt);
	if (dep === null) return addSuffix(arr_trans_alt, "ft");
	if (arr !== null && arr !== dep) return dep + " -> " + arr + " ft";
	return dep + " ft";
}

// show as FL above the transition altitude
function formatCruiseAlt(value, origin_ta) {
	const crz = toNumber(value);
	if (crz === null) return empty_value;
	const ta = toNumber(origin_ta);
	if (crz >= 1000 && crz % 100 === 0 && (ta === null || crz > ta)) {
		const fl = String(crz / 100);
		return "FL" + (fl.length < 3 ? '000'.slice(fl.length) + fl : fl);
	}
	return crz + " ft";
}

function formatWeight(value, unit, show_mt) {
	const n = toNumber(value);
	if (n === null) return empty_value;
	// special handling for metric tons
	if (unit === 'kg' && show_mt && n >= 100) {
		return (Math.round(n / 100) / 10).toFixed(1) + " " + tonne_value;
	}
	return n + " " + unit;
}

// DEP/RWY route ARR/RWY
function formatRoute(o, colors) {
	const paint = (text, color) => (colors && color) ?
		'<span style="color:' + color + '">' + escapeHtml(text) + '</span>' : escapeHtml(text);
	const tokens = str(o.route).split(/\s+/).filter((t) => t);
	const parts = [];
	const dep = joinParts([o.dep.icao, o.dep.rwy], '/', '');
	const arr = joinParts([o.arr.icao, o.arr.rwy], '/', '');
	if (dep) parts.push(paint(dep, dep_airport_color));
	tokens.forEach((t, i) => parts.push(paint(t, routeColor(t, i, tokens.length))));
	if (arr) parts.push(paint(arr, arr_airport_color));
	return parts.length ? parts.join(' ') : empty_value;
}

// null means a plain waypoint (default color)
function routeColor(s, index, count) {
	if (s === 'DCT') return dct_color;
	if (index === 0 && re_procedure.test(s)) return sid_color;
	if (index === count - 1 && re_procedure.test(s)) return star_color;
	if (re_coord.test(s)) return coord_color;
	if (re_airway.test(s)) return airway_color;
	if (re_navaid.test(s)) return vor_color;
	return null;
}

// join the non-empty parts, e.g. ICAO / IATA without a dangling separator
function joinParts(values, conj, empty) {
	const parts = values.filter((v) => !isEmpty(v));
	return parts.length ? parts.join(conj || '') : (empty === undefined ? empty_value : empty);
}

function getPath(obj, path) {
	const keys = path.split('.');
	let v = obj;
	for (let i = 0; i < keys.length; i++) {
		if (v === null || v === undefined) return undefined;
		v = v[keys[i]];
	}
	return v;
}

function toNumber(value) {
	if (isEmpty(value)) return null;
	const n = Number(value);
	return isNaN(n) ? null : n;
}

function str(value) {
	return isEmpty(value) ? '' : String(value).trim();
}

// SimBrief sends empty values as "" or {}
function isEmpty(value) {
	if (value === null || value === undefined) return true;
	if (typeof value === 'string') return value.trim() === '';
	if (typeof value === 'number') return isNaN(value);
	if (typeof value === 'object') return Object.keys(value).length === 0;
	return false;
}

function escapeHtml(s) {
	return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
