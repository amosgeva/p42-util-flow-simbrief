// SimBrief OFP widget v__VERSION__
// Edit the files in src/ and run `node tools/build.js` to pack them into Flow/templates/*.json.
// Flow runs in Coherent GT (Chrome 49): avoid async/await, padStart, Object.values, NodeList.forEach and similar newer APIs.

//---- route colours: defaults for the colour settings ('#RRGGBBAA', like Flow's colour picker) ---
const default_colors = {
	sid: '#FFE4E1FF',       // mistyrose
	star: '#8FBC8FFF',      // darkseagreen
	airway: '#ADD8E6FF',    // lightblue
	navaid: '#FAFAD2FF',    // lightgoldenrodyellow
	coord: '#5F9EA0FF'      // cadetblue
};
const dct_color = '#8A929C';
const dep_airport_color = '#DB7093'; // palevioletred
const arr_airport_color = '#90EE90'; // lightgreen
// ----------

const empty_value = "--"; // what to display for empty values
const tonne_value = 'mt';	// how to display metric tons
const close_wheel_ms = 200;  //ms delay to close
const fetch_timeout_ms = 15000; // SimBrief can be slow; only report a timeout after this long
const id_change_delay_ms = 1500; // wait for the user to finish typing the id before reloading
const nearby_nm = 10; // within this distance of an airport, the sim's pressure at the aircraft is its QNH
const copied_ms = 1500; // how long the header shows "Copied"
const watchdog_ms = fetch_timeout_ms + 2000; // a load still running after this is reported as failed, whatever went wrong
const weight_warn_ratio = 0.97; // weights this close to their limit turn amber
const ofp_schema = 2; // bump when parseOFP changes shape, so older saved OFPs are dropped
const simbrief_url = 'https://www.simbrief.com/';
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const tabs = ['overview', 'fuel', 'route', 'weather', 'perf'];

// valid font sizes cycled through scroll wheel
const font_sizes = ["medium", "large", "x-large", "xx-large"];

// route token patterns, used when the OFP has no navlog
const re_procedure = /^[A-Z]{3,6}\d[A-Z]?$/;         // SID/STAR, e.g. DOCK1B, PAITH6
const re_airway = /^[A-Z]{1,2}\d{1,4}[A-Z]?$/;       // e.g. UL607, Q29, J80
const re_coord = /^(\d{2}|\d{4})[NS](\d{3}|\d{5})[EW]$|^[NS]\d{2,4}[EW]\d{3,5}$/; // e.g. 50N020W, 5530N02000W
const re_navaid = /^[A-Z]{2,3}$/;                     // VOR/NDB

let host_el = null;
let fetch_timeout = null;
let id_change_timeout = null;
let request_seq = 0;      // only the latest request may update the window
let loading = false;
let last_error = null;
let live_qnh = {};        // live QNH from the sim, by 'dep'/'arr'/'altn'
let metar_logged = {};    // airports already reported as having no METAR, logged once per session
let copied_until = 0;     // header shows "Copied" until this time
let badge_minute = -1;    // last minute the age badge was drawn
let loading_since = 0;    // when the current request started, for the watchdog

// storage
this.store = {
	simbrief_show: false,    // enable/disable window
	simbrief_id: null,		// storage of simbrief id or name
	// settings
	route_colors: true,         // colorize route
	show_mt: false,       //  show metric tons
	close_wheel: true,         // whether to close wheel
	font_size: 2,            // font size value corresponding to font_sizes array
	colors: Object.assign({}, default_colors),
	tab: 'overview',
	ofp: null               // summary of the last OFP (see parseOFP), shown right away on the next session
}

// load from storage
const stored = this.$api.datastore.import(this.store);
if (stored && typeof stored === 'object') Object.assign(this.store, stored);
this.store.colors = Object.assign({}, default_colors, this.store.colors || {});
if (tabs.indexOf(this.store.tab) < 0) this.store.tab = 'overview';
if (this.store.ofp && this.store.ofp.schema !== ofp_schema) this.store.ofp = null;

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
	return 'SimBrief<br>' + escapeHtml(joinParts([o.callsign, o.aircraft], ' ')) +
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

// keeps the OFP age current and ends the "Copied" note
loop_1hz(() => {
	if (loading && Date.now() - loading_since > watchdog_ms) {
		console.log('SimBrief: request ' + request_seq + ' still loading after ' + (watchdog_ms / 1000) + ' s, giving up');
		this.fetchFailed(request_seq, 'SimBrief did not respond within ' + (fetch_timeout_ms / 1000) + ' seconds.');
	}
	if (!host_el || !this.store.simbrief_show || !this.store.ofp) return;
	const minute = Math.floor(Date.now() / 60000);
	if (minute !== badge_minute || copied_until) this.renderBadge();
});

const colorSetting = (key, label) => ({
	type: 'color',
	label: label,
	value: this.store.colors[key],
	changed: (value) => {
		this.store.colors[key] = value;
		save();
		this.render();
	}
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
	},
	color_sid: colorSetting('sid', 'Route color: SID'),
	color_star: colorSetting('star', 'Route color: STAR'),
	color_airway: colorSetting('airway', 'Route color: airways'),
	color_navaid: colorSetting('navaid', 'Route color: navaids'),
	color_coord: colorSetting('coord', 'Route color: coordinates')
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
	loading_since = Date.now();
	last_error = null;
	console.log('SimBrief: loading OFP (request ' + req + ')');
	this.renderState();

	clearTimeout(fetch_timeout);
	fetch_timeout = setTimeout(() => {
		// a late response is still accepted and clears this error
		if (req === request_seq && loading) this.fetchFailed(req, 'SimBrief did not respond within ' + (fetch_timeout_ms / 1000) + ' seconds.');
	}, fetch_timeout_ms);

	fetch(url)
		.then((response) => response.text())
		.then((text) => {
			if (req !== request_seq) {
				console.log('SimBrief: ignored the reply to request ' + req + ', request ' + request_seq + ' is newer');
				return;
			}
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
			console.log('SimBrief: OFP loaded (request ' + req + ', ' + (Date.now() - loading_since) + ' ms)');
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
	if (req !== request_seq) return;
	console.log('SimBrief: update failed (request ' + req + '): ' + message);
	clearTimeout(fetch_timeout);
	loading = false;
	last_error = message;
	this.renderState();
}

// the OFP METAR can be hours old, so ask the sim for its current weather
this.fetchLiveQnh = () => {
	const o = this.store.ofp;
	if (!o) return;
	['dep', 'arr', 'altn'].forEach((key) => {
		const airport = o[key];
		const icao = airport.icao;
		if (!icao) return;
		const apply = (qnh) => {
			const current = this.store.ofp;
			if (!current || current[key].icao !== icao) return;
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
	const airline = str(getPath(d, 'general.icao_airline'));
	const flight_number = str(getPath(d, 'general.flight_number'));
	const origin_rwy = str(getPath(d, 'origin.plan_rwy'));
	const dest_rwy = str(getPath(d, 'destination.plan_rwy'));
	const pdf = str(getPath(d, 'files.pdf.link'));
	return {
		schema: ofp_schema,
		time_generated: str(getPath(d, 'params.time_generated')),
		airac: str(getPath(d, 'params.airac')),
		units: str(getPath(d, 'params.units')).toLowerCase().indexOf('lb') === 0 ? 'lb' : 'kg',
		callsign: str(getPath(d, 'atc.callsign')) || (airline + flight_number),
		aircraft: str(getPath(d, 'aircraft.icaocode')),
		distance: str(getPath(d, 'general.route_distance')),
		air_distance: str(getPath(d, 'general.air_distance')),
		block_time: str(getPath(d, 'times.sched_block')),
		sched_out: str(getPath(d, 'times.sched_out')),
		sched_in: str(getPath(d, 'times.sched_in')),
		route: str(getPath(d, 'general.route')),
		route_parts: classifyRoute(d),
		stepclimbs: str(getPath(d, 'general.stepclimb_string')),
		fpl: str(getPath(d, 'atc.flightplan_text')),
		pdf_url: pdf ? str(getPath(d, 'files.directory')) + pdf : '',
		dep: parseAirport(d.origin),
		arr: parseAirport(d.destination),
		altn: parseAirport(alternate),
		crz_alt: str(getPath(d, 'general.initial_altitude')),
		tropo_alt: str(getPath(d, 'general.avg_tropopause')),
		wind_dir: str(getPath(d, 'general.avg_wind_dir')),
		wind_spd: str(getPath(d, 'general.avg_wind_spd')),
		wind_comp: str(getPath(d, 'general.avg_wind_comp')),
		isa_dev: str(getPath(d, 'general.avg_temp_dev')),
		costindex: str(getPath(d, 'general.costindex')),
		cruise_tas: str(getPath(d, 'general.cruise_tas')),
		cruise_mach: str(getPath(d, 'general.cruise_mach')),
		pax: str(getPath(d, 'weights.pax_count')),
		cargo: str(getPath(d, 'weights.cargo')),
		payload: str(getPath(d, 'weights.payload')),
		oew: str(getPath(d, 'weights.oew')),
		zfw: str(getPath(d, 'weights.est_zfw')),
		max_zfw: str(getPath(d, 'weights.max_zfw')),
		tow: str(getPath(d, 'weights.est_tow')),
		max_tow: str(getPath(d, 'weights.max_tow')),
		ldw: str(getPath(d, 'weights.est_ldw')),
		max_ldw: str(getPath(d, 'weights.max_ldw')),
		fuel: {
			taxi: str(getPath(d, 'fuel.taxi')),
			trip: str(getPath(d, 'fuel.enroute_burn')),
			cont: str(getPath(d, 'fuel.contingency')),
			altn: str(getPath(d, 'fuel.alternate_burn')),
			reserve: str(getPath(d, 'fuel.reserve')),
			etops: str(getPath(d, 'fuel.etops')),
			extra: str(getPath(d, 'fuel.extra')),
			min_takeoff: str(getPath(d, 'fuel.min_takeoff')),
			plan_takeoff: str(getPath(d, 'fuel.plan_takeoff')),
			plan_landing: str(getPath(d, 'fuel.plan_landing')),
			ramp: str(getPath(d, 'fuel.plan_ramp'))
		},
		tlr: parseTlr(d.tlr, origin_rwy, dest_rwy)
	};
}

function parseAirport(a) {
	a = a || {};
	return {
		icao: str(a.icao_code),
		iata: str(a.iata_code),
		name: str(a.name),
		rwy: str(a.plan_rwy),
		elev: str(a.elevation),
		trans_alt: str(a.trans_alt),
		metar: str(a.metar),
		lat: str(a.pos_lat),
		lon: str(a.pos_long)
	};
}

// takeoff and landing performance, when SimBrief calculated it for this aircraft
function parseTlr(tlr, dep_rwy, arr_rwy) {
	let takeoff = null;
	let landing = null;
	const to = getPath(tlr, 'takeoff');
	if (!isEmpty(to)) {
		const cond = to.conditions || {};
		const runways = toArray(to.runway);
		const want = str(cond.planned_runway) || dep_rwy;
		const r = runways.filter((x) => str(x && x.identifier) === want)[0] || runways[0];
		if (r) {
			takeoff = {
				rwy: str(r.identifier), flaps: str(r.flap_setting), thrust: str(r.thrust_setting), flex: str(r.flex_temperature),
				v1: str(r.speeds_v1), vr: str(r.speeds_vr), v2: str(r.speeds_v2), bleed: str(r.bleed_setting),
				anti_ice: str(r.anti_ice_setting), weight: str(cond.planned_weight), tora: str(r.length_tora || r.length)
			};
		}
	}
	const ldg = getPath(tlr, 'landing');
	if (!isEmpty(ldg)) {
		const cond = ldg.conditions || {};
		const dist = ldg.distance_dry || {};
		const want = str(cond.planned_runway) || arr_rwy;
		const r = toArray(ldg.runway).filter((x) => str(x && x.identifier) === want)[0];
		landing = {
			rwy: want, flaps: str(dist.flap_setting || cond.flap_setting), vref: str(dist.speeds_vref), brake: str(dist.brake_setting),
			distance: str(dist.actual_distance), factored: str(dist.factored_distance), lda: r ? str(r.length_lda) : '',
			weight: str(cond.planned_weight)
		};
		if (!landing.vref && !landing.distance) landing = null;
	}
	return (takeoff || landing) ? { takeoff: takeoff, landing: landing } : null;
}

// route tokens with their kind: sid, star, airway, navaid, coord, dct or waypoint.
// SimBrief's navlog knows each fix type and airway; the patterns cover OFPs without one.
function classifyRoute(d) {
	const tokens = str(getPath(d, 'general.route')).split(/\s+/).filter((t) => t);
	const fixes = (Array.isArray(d.navlog) ? d.navlog : toArray(getPath(d, 'navlog.fix'))).filter((f) => f && typeof f === 'object');
	const types = {};
	const airways = {};
	const procedures = [];
	let first_enroute = -1;
	let last_enroute = -1;
	fixes.forEach((f, i) => {
		const ident = str(f.ident);
		if (ident && !types[ident]) types[ident] = str(f.type).toLowerCase();
		const via = str(f.via_airway);
		if (str(f.is_sid_star) === '1') {
			if (via) procedures.push({ name: via, index: i });
		} else if (str(f.type).toLowerCase() !== 'apt') { // the airports at either end aren't en route
			if (first_enroute < 0) first_enroute = i;
			last_enroute = i;
			if (via && via !== 'DCT') airways[via] = true;
		}
	});
	let sid = str(getPath(d, 'general.sid_ident'));
	let star = str(getPath(d, 'general.star_ident'));
	// without a STAR, SimBrief files the destination as a procedure leg named after the last fix; that's no procedure
	procedures.filter((p) => !types[p.name]).forEach((p) => {
		if (!sid && p.index < first_enroute) sid = p.name;
		if (!star && p.index > last_enroute) star = p.name;
	});
	return tokens.map((t, i) => [t, routeKind(t, i, tokens.length, types, airways, sid, star)]);
}

function routeKind(s, index, count, types, airways, sid, star) {
	if (s === 'DCT') return 'dct';
	if (sid && s === sid) return 'sid';
	if (star && s === star) return 'star';
	if (airways[s]) return 'airway';
	const type = types[s];
	if (type === 'vor' || type === 'ndb') return 'navaid';
	if (type === 'ltlg') return 'coord';
	if (type) return 'waypoint';
	if (index === 0 && re_procedure.test(s)) return 'sid';
	if (index === count - 1 && re_procedure.test(s)) return 'star';
	if (re_coord.test(s)) return 'coord';
	if (re_airway.test(s)) return 'airway';
	if (re_navaid.test(s)) return 'navaid';
	return 'waypoint';
}

// ---- rendering ----

// rebuild every page from the OFP, then the header and state
this.render = () => {
	const o = this.store.ofp;
	if (host_el && o) {
		const f = {
			unit: o.units,
			mt: this.store.show_mt && o.units === 'kg',
			colors: this.store.route_colors ? this.routeColors() : null
		};
		setPage('overview', pageOverview(o, f));
		setPage('fuel', pageFuel(o, f));
		setPage('route', pageRoute(o, f));
		setPage('weather', pageWeather(o));
		setPage('perf', pagePerf(o, f));
		['dep', 'arr', 'altn'].forEach((key) => this.renderQnh(key));
	}
	this.renderState();
}

this.routeColors = () => {
	const c = this.store.colors;
	return {
		sid: cssColor(c.sid, default_colors.sid),
		star: cssColor(c.star, default_colors.star),
		airway: cssColor(c.airway, default_colors.airway),
		navaid: cssColor(c.navaid, default_colors.navaid),
		coord: cssColor(c.coord, default_colors.coord),
		dct: dct_color,
		waypoint: null
	};
}

// live QNH when the sim has it, otherwise the one from the OFP METAR
this.renderQnh = (key) => {
	const o = this.store.ofp;
	if (!host_el || !o) return;
	const live = live_qnh[key];
	let html = empty_value;
	if (live && live.icao === o[key].icao) {
		html = escapeHtml(live.qnh) + '<span class="sb_tag live">LIVE</span>';
	} else {
		const qnh = getQNH(o[key].metar);
		if (qnh) html = escapeHtml(qnh) + '<span class="sb_tag">OFP</span>';
	}
	const nodes = host_el.querySelectorAll('[data-qnh="' + key + '"]');
	for (let i = 0; i < nodes.length; i++) nodes[i].innerHTML = html;
}

// header, message panel, tabs and status line
this.renderState = () => {
	if (!host_el) return;
	const o = this.store.ofp;
	let message = null;
	let retry = false;
	if (!getId()) {
		message = 'SimBrief id not set. Set it in the widget settings or type <b>simbrief id &lt;name&gt;</b> in Otto.';
	} else if (!o) {
		if (loading) {
			message = 'Loading SimBrief OFP...';
		} else {
			message = last_error ? escapeHtml(last_error) : 'No OFP loaded.';
			retry = true;
		}
	}
	show(field('message_box'), !!message);
	show(field('main'), !message);
	if (message) field('message').innerHTML = message;
	field('retry').style.display = retry ? '' : 'none';

	setText('callsign', o ? o.callsign || 'SimBrief' : 'SimBrief');
	setText('aircraft', o ? o.aircraft : '');
	setText('citypair', o ? joinParts([o.dep.icao, o.arr.icao], ' › ', '') : '');
	field('refresh_btn').className = 'sb_btn' + (loading ? ' spinning' : '');
	field('copy_btn').className = 'sb_btn' + (o && o.route ? '' : ' hidden');
	this.renderBadge();

	const status = field('status');
	const status_text = !o ? '' : (loading ? 'Refreshing...' : (last_error ? 'Update failed: ' + last_error : ''));
	status.textContent = status_text;
	status.style.display = status_text ? 'block' : 'none';

	this.renderTabs();
}

// OFP age, coloured by how old the plan is; briefly "Copied" after a copy
this.renderBadge = () => {
	if (!host_el) return;
	const badge = field('badge');
	const o = this.store.ofp;
	const now = Date.now();
	badge_minute = Math.floor(now / 60000);
	if (copied_until && now < copied_until) {
		badge.textContent = 'Copied';
		badge.className = 'sb_badge copied';
		return;
	}
	copied_until = 0;
	const generated = o ? toNumber(o.time_generated) : null;
	if (!generated) {
		badge.textContent = '';
		badge.className = 'sb_badge';
		return;
	}
	const age_ms = now - generated * 1000;
	const hours = age_ms / 3600000;
	badge.textContent = 'OFP ' + formatAge(age_ms);
	badge.className = 'sb_badge ' + (hours < 12 ? 'fresh' : hours < 24 ? 'old' : 'stale');
}

this.renderTabs = () => {
	if (!host_el) return;
	const current = this.store.tab;
	const tab_nodes = host_el.querySelectorAll('.sb_tab');
	for (let i = 0; i < tab_nodes.length; i++) {
		tab_nodes[i].className = 'sb_tab' + (tab_nodes[i].getAttribute('data-tab') === current ? ' active' : '');
	}
	const pages = host_el.querySelectorAll('.sb_page');
	for (let i = 0; i < pages.length; i++) {
		pages[i].className = 'sb_page' + (pages[i].getAttribute('data-page') === current ? ' active' : '');
	}
}

this.showTab = (name) => {
	if (tabs.indexOf(name) < 0) return;
	this.store.tab = name;
	save();
	this.renderTabs();
}

this.copy = (text) => {
	if (!text) return;
	try {
		this.$api.command.copy_text(text);
	} catch (e) {
		console.log('SimBrief: copy failed: ' + e);
		return;
	}
	copied_until = Date.now() + copied_ms;
	this.renderBadge();
}

this.openUrl = (url) => {
	if (!url) return;
	try {
		this.$api.command.open_browser(url);
	} catch (e) {
		console.log('SimBrief: could not open ' + url + ': ' + e);
	}
}

// what the header and route tab buttons do
this.doAction = (action, el) => {
	const o = this.store.ofp;
	if (action === 'tab') this.showTab(el.getAttribute('data-tab'));
	else if (action === 'refresh') this.refresh();
	else if (action === 'close') this.showWindow(false);
	else if (action === 'copy_route' && o) this.copy(joinParts([o.dep.icao, o.route, o.arr.icao], ' ', ''));
	else if (action === 'copy_fpl' && o) this.copy(o.fpl);
	else if (action === 'open_pdf' && o) this.openUrl(o.pdf_url);
	else if (action === 'open_simbrief') this.openUrl(simbrief_url);
}

// whether to show/hide the simbrief plan
this.showWindow = (show_it) => {
	this.store.simbrief_show = show_it;
	if (host_el) host_el.style.display = show_it ? 'flex' : 'none';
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
// cancels what is in flight, but Flow may still call this instance afterwards, so nothing here is permanent
exit(() => {
	request_seq++;
	loading = false;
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

	// buttons and tabs carry a data-action attribute
	host_el.onclick = (event) => {
		const el = closestWith(event.target, 'data-action', host_el);
		if (el) this.doAction(el.getAttribute('data-action'), el);
	}

	// double-click the title bar to close, like before the close button existed
	host_el.ondblclick = (event) => {
		if (closestWith(event.target, 'data-dragarea', host_el)) this.showWindow(false);
	}
}

this.updateSize = () => {
	if (host_el) host_el.style.fontSize = font_sizes[this.store.font_size];
}

html_created((el) => {
	// look up elements inside this widget only; the sim UI is shared by every Flow widget
	host_el = (el && el.id === 'p42_simbrief') ? el : ((el && el.querySelector && el.querySelector('#p42_simbrief')) || document.querySelector('#p42_simbrief'));
	if (!host_el) return;
	// set saved font size
	this.updateSize();
	// event on window handlers
	this.setHandlers();
	if (this.store.simbrief_show) {
		this.openWindow();
	} else {
		this.showWindow(false);
		this.render();
	}
});


// ---- pages ----

function pageOverview(o, f) {
	const dep = card('Departure', airportTitle(o.dep) +
		qnhLine('dep') +
		line('Elev', addSuffix(o.dep.elev, 'ft')) +
		line('TA', addSuffix(o.dep.trans_alt, 'ft')) +
		optionalLine('Out', formatZulu(o.sched_out)));
	const arr = card('Arrival', airportTitle(o.arr) +
		qnhLine('arr') +
		line('Elev', addSuffix(o.arr.elev, 'ft')) +
		line('Altn', o.altn.icao) +
		optionalLine('In', formatZulu(o.sched_in)));
	const tiles = row([
		tile('Crz', formatCruiseAlt(o.crz_alt, o.dep.trans_alt)),
		tile('Block', formatDuration(o.block_time)),
		tile('Dist', addSuffix(o.distance, 'nm')),
		tile('CI', o.costindex)
	]);
	const fuel = card('Block fuel<i>' + escapeHtml(formatWeight(o.fuel.ramp, f.unit, f.mt)) + '</i>', fuelBar(o.fuel, f));
	const weights = card('Weights', weightBar('ZFW', o.zfw, o.max_zfw, f) + weightBar('TOW', o.tow, o.max_tow, f) + weightBar('LW', o.ldw, o.max_ldw, f));
	return row([dep, arr]) + tiles + fuel + weights;
}

function pageFuel(o, f) {
	const fu = o.fuel;
	const w = (v) => formatWeight(v, f.unit, f.mt);
	let fuel_rows = kv('Taxi', w(fu.taxi)) + kv('Trip', w(fu.trip)) + kv('Contingency', w(fu.cont)) +
		kv('Alternate', w(fu.altn)) + kv('Final reserve', w(fu.reserve));
	if (toNumber(fu.etops)) fuel_rows += kv('ETOPS', w(fu.etops));
	fuel_rows += kv('Extra', w(fu.extra)) + kv('Block', w(fu.ramp), 'total') +
		kv('Min takeoff', w(fu.min_takeoff)) + kv('Plan takeoff', w(fu.plan_takeoff)) + kv('Plan landing', w(fu.plan_landing));
	const weight_rows = kv('Passengers', o.pax) + kv('Cargo', w(o.cargo)) + kv('Payload', w(o.payload)) + kv('OEW', w(o.oew)) +
		limitRow('ZFW', o.zfw, o.max_zfw, f, 'sep') + limitRow('TOW', o.tow, o.max_tow, f) + limitRow('LW', o.ldw, o.max_ldw, f);
	return card('Fuel plan', fuelBar(fu, f)) + row([card('Fuel', fuel_rows), card('Weights', weight_rows)]);
}

function pageRoute(o, f) {
	const procs = joinParts([o.route_parts.some((p) => p[1] === 'sid') ? 'SID ' + routeWord(o.route_parts, 'sid') : '',
		o.route_parts.some((p) => p[1] === 'star') ? 'STAR ' + routeWord(o.route_parts, 'star') : ''], '  ·  ', '');
	let body = '<div class="sb_routetext">' + formatRoute(o, f.colors) + '</div>';
	if (f.colors) body += routeLegend(f.colors);
	const info = kv('Route distance', addSuffix(o.distance, 'nm')) + kv('Air distance', addSuffix(o.air_distance, 'nm')) +
		kv('Initial cruise', formatCruiseAlt(o.crz_alt, o.dep.trans_alt)) + kv('Level changes', formatStepClimbs(o.stepclimbs));
	let actions = '<span class="sb_pill" data-action="copy_route">Copy route</span>';
	if (o.fpl) actions += '<span class="sb_pill" data-action="copy_fpl">Copy ATC flight plan</span>';
	if (o.pdf_url) actions += '<span class="sb_pill" data-action="open_pdf">Open OFP PDF</span>';
	actions += '<span class="sb_pill" data-action="open_simbrief">Open SimBrief</span>';
	return card('Route' + (procs ? '<i>' + escapeHtml(procs) + '</i>' : ''), body) + card('Profile', info) +
		'<div class="sb_actions">' + actions + '</div>';
}

function pageWeather(o) {
	const block = (title, key) => {
		const a = o[key];
		if (!a.icao) return '';
		return card(title + '<i>' + escapeHtml(joinParts([a.icao, a.name], '  ')) + '</i>',
			qnhLine(key) +
			(a.metar ? '<div class="sb_metar">' + escapeHtml(a.metar) + '</div>' : '<div class="sb_note">No METAR in the OFP.</div>'));
	};
	return block('Departure', 'dep') + block('Arrival', 'arr') + block('Alternate', 'altn') +
		'<div class="sb_note" style="margin: 0.3em 0.4em;">METARs are from when the OFP was generated. QNH marked LIVE comes from the sim.</div>';
}

function pagePerf(o, f) {
	const t = o.tlr && o.tlr.takeoff;
	const l = o.tlr && o.tlr.landing;
	let html = '';
	if (t || l) {
		const cards = [];
		if (t) {
			const thrust = t.thrust && t.flex && t.thrust.toUpperCase() !== 'TOGA' ? t.thrust + ' ' + t.flex + '°C' : t.thrust;
			cards.push(card('Takeoff<i>RWY ' + escapeHtml(t.rwy) + '</i>',
				kv('V1 / VR / V2', joinParts([t.v1, t.vr, t.v2], ' / ')) + kv('Flaps', t.flaps) + kv('Thrust', thrust) +
				kv('Bleeds', t.bleed) + kv('Anti-ice', t.anti_ice) + kv('Weight', formatWeight(t.weight, f.unit, f.mt)) +
				kv('TORA', addSuffix(t.tora, 'ft'))));
		}
		if (l) {
			cards.push(card('Landing<i>RWY ' + escapeHtml(l.rwy) + '</i>',
				kv('Vref', l.vref) + kv('Flaps', l.flaps) + kv('Brakes', l.brake) +
				kv('Distance', addSuffix(l.distance, 'ft')) + kv('Factored', addSuffix(l.factored, 'ft')) +
				kv('LDA', addSuffix(l.lda, 'ft')) + kv('Weight', formatWeight(l.weight, f.unit, f.mt))));
		}
		html += row(cards);
	} else {
		html += card('Takeoff & landing', '<div class="sb_note">This OFP has no takeoff or landing performance. SimBrief only calculates it for supported aircraft when it is enabled in the flight planning options.</div>');
	}
	html += card('Cruise',
		kv('Cost index', o.costindex) + kv('Cruise speed', joinParts([addSuffix(o.cruise_tas, 'kt'), formatMach(o.cruise_mach)], '  ·  ')) +
		kv('Average wind', joinParts([o.wind_dir, o.wind_spd], ' / ')) + kv('Wind component', formatSigned(o.wind_comp, 'H', 'T')) +
		kv('ISA deviation', formatSigned(o.isa_dev, 'M', 'P')) + kv('Tropopause', addSuffix(o.tropo_alt, 'ft')));
	return html;
}

// ---- page building blocks (all OFP text is escaped here) ----

function row(items) {
	return '<div class="sb_row">' + items.join('') + '</div>';
}

// title may contain markup from the callers; content is already built markup
function card(title, content) {
	return '<div class="sb_card"><div class="sb_label">' + title + '</div>' + content + '</div>';
}

function tile(label, value) {
	return '<div class="sb_card sb_tile"><div class="sb_label">' + escapeHtml(label) + '</div><div class="sb_value">' +
		escapeHtml(isEmpty(value) ? empty_value : value) + '</div></div>';
}

function airportTitle(a) {
	return '<div class="sb_big">' + escapeHtml(a.icao || empty_value) + (a.rwy ? '<small>' + escapeHtml(a.rwy) + '</small>' : '') + '</div>';
}

function line(label, value) {
	return '<div class="sb_line"><i>' + escapeHtml(label) + '</i>' + escapeHtml(isEmpty(value) ? empty_value : value) + '</div>';
}

function optionalLine(label, value) {
	return isEmpty(value) || value === empty_value ? '' : line(label, value);
}

// filled in by renderQnh
function qnhLine(key) {
	return '<div class="sb_line"><i>QNH</i><span data-qnh="' + key + '">' + empty_value + '</span></div>';
}

function kv(label, value, cls) {
	return '<div class="sb_kv' + (cls ? ' ' + cls : '') + '"><span>' + escapeHtml(label) + '</span><span>' +
		escapeHtml(isEmpty(value) ? empty_value : value) + '</span></div>';
}

// weight against its structural limit, e.g. "ZFW  59,778 / 61,000 kg"
function limitRow(label, value, max, f, cls) {
	const n = toNumber(value);
	const m = toNumber(max);
	let text = formatWeight(value, f.unit, f.mt);
	if (n !== null && m) text = formatNumber(n, f.mt) + ' / ' + formatWeight(m, f.unit, f.mt);
	return kv(label, text, cls);
}

function weightBar(label, value, max, f) {
	const n = toNumber(value);
	const m = toNumber(max);
	const ratio = (n !== null && m) ? n / m : null;
	const cls = ratio === null ? '' : ratio > 1 ? ' over' : ratio >= weight_warn_ratio ? ' warn' : '';
	const text = (n !== null && m) ? formatNumber(n, f.mt) + ' / ' + formatWeight(m, f.unit, f.mt) : formatWeight(value, f.unit, f.mt);
	const width = ratio === null ? 0 : Math.round(Math.min(ratio, 1) * 1000) / 10;
	return '<div class="sb_weight' + cls + '"><span class="sb_wname">' + escapeHtml(label) + '</span>' +
		'<span class="sb_wvalue">' + escapeHtml(text) + '</span>' +
		'<span class="sb_track"><span class="sb_fill" style="display:block;width:' + width + '%"></span></span>' +
		'<span class="sb_flag">' + (cls ? '!' : '') + '</span></div>';
}

// block fuel split into its parts, with a legend
function fuelBar(fuel, f) {
	const parts = [
		['Trip', fuel.trip, '#4f8fe0'], ['Cont', fuel.cont, '#4cc27a'], ['Altn', fuel.altn, '#e8a93a'],
		['Res', fuel.reserve, '#9b72d0'], ['ETOPS', fuel.etops, '#c46fa0'], ['Extra', fuel.extra, '#8a929c'], ['Taxi', fuel.taxi, '#5f656d']
	].filter((p) => toNumber(p[1]) > 0);
	const total = parts.reduce((sum, p) => sum + toNumber(p[1]), 0);
	if (!total) return '<div class="sb_note">No fuel breakdown in this OFP.</div>';
	const bar = parts.map((p) => '<span style="width:' + (Math.round(toNumber(p[1]) / total * 1000) / 10) + '%;background-color:' + p[2] + '"></span>').join('');
	const legend = parts.map((p) => '<span><b style="background-color:' + p[2] + '"></b>' + escapeHtml(p[0]) +
		'<em>' + escapeHtml(formatNumber(toNumber(p[1]), f.mt)) + '</em></span>').join('');
	return '<div class="sb_stack">' + bar + '</div><div class="sb_legend">' + legend + '</div>';
}

function routeLegend(colors) {
	const kinds = [['SID', colors.sid], ['STAR', colors.star], ['Airway', colors.airway], ['Navaid', colors.navaid], ['Coordinate', colors.coord]];
	return '<div class="sb_legend" style="margin-top:0.4em">' + kinds.map((k) =>
		'<span><b style="background-color:' + k[1] + '"></b>' + k[0] + '</span>').join('') + '</div>';
}

function routeWord(parts, kind) {
	const p = parts.filter((x) => x[1] === kind)[0];
	return p ? p[0] : '';
}

// DEP/RWY route ARR/RWY
function formatRoute(o, colors) {
	const paint = (text, color) => color ?
		'<span style="color:' + color + '">' + escapeHtml(text) + '</span>' : escapeHtml(text);
	const parts = [];
	const dep = joinParts([o.dep.icao, o.dep.rwy], '/', '');
	const arr = joinParts([o.arr.icao, o.arr.rwy], '/', '');
	if (dep) parts.push(paint(dep, colors && dep_airport_color));
	o.route_parts.forEach((p) => parts.push(paint(p[0], colors && colors[p[1]])));
	if (arr) parts.push(paint(arr, colors && arr_airport_color));
	return parts.length ? parts.join(' ') : empty_value;
}

// "EGLL/0350/KONAN/0370" -> "FL350 EGLL, FL370 KONAN"; SimBrief lists descents here too
function formatStepClimbs(s) {
	const t = str(s).split(/[\/\s]+/).filter((x) => x);
	const steps = [];
	for (let i = 0; i + 1 < t.length; i += 2) {
		const level = toNumber(t[i + 1]);
		steps.push((level === null ? t[i + 1] : 'FL' + pad3(level)) + ' ' + t[i]);
	}
	return steps.length ? steps.join(', ') : empty_value;
}


// ---- formatting helpers ----

function field(name) {
	return host_el.querySelector('[data-f="' + name + '"]');
}

function setText(name, value) {
	const el = field(name);
	if (el) el.textContent = isEmpty(value) ? '' : String(value);
}

function setPage(name, html) {
	const el = host_el.querySelector('[data-page="' + name + '"]');
	if (el) el.innerHTML = html;
}

function show(el, visible) {
	if (el) el.style.display = visible ? 'flex' : 'none';
}

// nearest element (starting at el) that has the attribute, stopping at the widget root
function closestWith(el, attribute, root) {
	while (el && el !== root) {
		if (el.getAttribute && el.getAttribute(attribute) !== null) return el;
		el = el.parentNode;
	}
	return null;
}

// Flow colour settings are '#RRGGBBAA', which Chrome 49 can't read; also keeps odd values out of style attributes
function cssColor(value, fallback) {
	const v = str(value);
	let m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v);
	if (!m) m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(fallback);
	const rgb = m[1];
	const r = parseInt(rgb.slice(0, 2), 16);
	const g = parseInt(rgb.slice(2, 4), 16);
	const b = parseInt(rgb.slice(4, 6), 16);
	const a = m[2] ? Math.round(parseInt(m[2], 16) / 255 * 100) / 100 : 1;
	return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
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

function formatAge(ms) {
	const minutes = Math.floor(ms / 60000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return minutes + 'm ago';
	const hours = Math.floor(minutes / 60);
	if (hours < 48) return hours + 'h ago';
	return Math.floor(hours / 24) + 'd ago';
}

// SimBrief sends times as unix seconds; some tools pass ISO dates instead
function parseTime(value) {
	const n = toNumber(value);
	if (n !== null) return n > 100000000 ? new Date(n * 1000) : null;
	const t = Date.parse(str(value));
	return isNaN(t) ? null : new Date(t);
}

function formatZulu(value) {
	const d = parseTime(value);
	return d ? pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + 'Z' : empty_value;
}

// seconds, or "hh:mm:ss"
function toSeconds(value) {
	const n = toNumber(value);
	if (n !== null) return n;
	const m = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(str(value));
	return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0) : null;
}

function formatDuration(value) {
	const n = toSeconds(value);
	if (n === null) return empty_value;
	const total_minutes = Math.floor(n / 60);
	return pad2(Math.floor(total_minutes / 60)) + ':' + pad2(total_minutes % 60);
}

function pad2(num) {
	return (num < 10 ? '0' : '') + num;
}

function pad3(num) {
	const s = String(num);
	return s.length < 3 ? '000'.slice(s.length) + s : s;
}

// to handle cases where we convert something like -57 to H57
function formatSigned(value, neg_char, pos_char) {
	const n = toNumber(value);
	if (n === null) return isEmpty(value) ? empty_value : value;
	return n < 0 ? neg_char + (-n) : pos_char + n;
}

// ".78" -> "M.78"
function formatMach(value) {
	const n = toNumber(value);
	return n ? 'M' + n.toFixed(2).replace(/^0/, '') : '';
}

// show as FL above the transition altitude
function formatCruiseAlt(value, origin_ta) {
	const crz = toNumber(value);
	if (crz === null) return empty_value;
	const ta = toNumber(origin_ta);
	if (crz >= 1000 && crz % 100 === 0 && (ta === null || crz > ta)) return "FL" + pad3(crz / 100);
	return crz + " ft";
}

// a weight without its unit: "59,778", or "59.8" in tonnes
function formatNumber(n, show_mt) {
	if (show_mt && n >= 100) return (Math.round(n / 100) / 10).toFixed(1);
	return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatWeight(value, unit, show_mt) {
	const n = toNumber(value);
	if (n === null) return empty_value;
	// special handling for metric tons
	if (show_mt && n >= 100) return formatNumber(n, true) + " " + tonne_value;
	return formatNumber(n, false) + " " + unit;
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

// SimBrief sends a single item where a list has one entry
function toArray(value) {
	if (Array.isArray(value)) return value;
	return isEmpty(value) ? [] : [value];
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
