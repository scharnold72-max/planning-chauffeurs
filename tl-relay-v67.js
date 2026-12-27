/* AS Calendrier: suivi estimé du prochain relais. Aucun suivi GPS ni numéro de parc. */
(function () {
  'use strict';
  const MIN = 60000, LEAD = 120 * MIN, FRESH = 130000, MAX_WAIT = 120 * MIN;
  const fmt = new Intl.DateTimeFormat('fr-CH', { timeZone: 'Europe/Zurich', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit' });
  const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]+/g, ' ').trim();
  const root = v => String(v || '').trim().replace(/^ch:1:sloid:(\d+).*$/, '$1').replace(/^85(\d{5})$/, '$1').replace(/^0+/, '');
  const short = v => String(v || '').replace(/^(Lausanne|Pully|Prilly|Renens VD|Ecublens VD|Bussigny|Epalinges|Lutry|Chavannes-R\.),\s*/i, '');
  const code = v => String(v || '').trim().toUpperCase().replace(/^(?:BUS|TRAM|METRO|MÉTRO|B|T)\s+(?=\d)/, '');
  const node = (p, n) => p ? Array.from(p.children || []).find(x => x.localName === n) : null;
  const val = (p, n) => (node(p, n)?.textContent || '').trim();
  const txt = (p, n) => val(node(p, n), 'Text') || val(p, n);
  const nodes = (p, n) => p ? Array.from(p.getElementsByTagNameNS('*', n)) : [];
  const stamp = (p, n) => Date.parse(val(p, n));
  const trueVal = (p, n) => /^(true|1)$/i.test(val(p, n));
  const dayString = t => { const p = Object.fromEntries(dateFmt.formatToParts(t).map(x => [x.type, x.value])); return p.year + '-' + p.month + '-' + p.day; };
  const minute = t => Math.floor(t / MIN);
  const sameMinute = (a, b) => Number.isFinite(a) && minute(a) === minute(b);
  const stopName = v => norm(short(v));

  function resolve(net, label, line, refsMap = {}) {
    const raw = String(label || '').split(' · ')[0].replace(/\s+\[rail m1\]/i, '').replace(/\s+(Montée|Nord|Sud|Poste)$/i, '');
    if (!raw || /d[eé]p[oô]t/i.test(raw)) return null;
    const quai = (String(label).match(/\bQuai\s+([A-Za-z0-9]+)/i) || [])[1] || '';
    const l = net.lines.find(x => code(x.id) === code(line));
    if (!l) return null;
    const all = [...new Set(l.patterns.flatMap(p => p.s))].map(i => net.stops[i]);
    const desired = stopName(raw), full = norm(raw);
    const sameStop = s => norm(s[0]) === full ||
      (full === 'prilly malley gare' && norm(s[0]) === 'prilly malley gare arena') ||
      (full === 'prilly malley gare arena' && norm(s[0]) === 'prilly malley gare');
    // A full name keeps Renens, Pully and Lausanne gare apart.
    let candidates = raw.includes(',') ? all.filter(sameStop) : all.filter(s => sameStop(s) || stopName(s[0]) === desired);
    if (quai) {
      const exact = candidates.filter(s => String(s[3] || '').toUpperCase() === quai.toUpperCase());
      if (exact.length) candidates = exact;
      else {
        const platforms = new Set(candidates.map(s => String(s[3] || '').toUpperCase()));
        const lettered = [...platforms].filter(Boolean);
        // Only accept the line's stop when that platform has no letter in the timetable.
        // A relief code can name another quay: line 6 serves Sallaz only on quay A,
        // while SA2 is quay B. Keep the quay this line actually publishes.
        if (lettered.length === 1) candidates = candidates.filter(s => String(s[3] || '').toUpperCase() === lettered[0]);
        else if (!(platforms.size === 1 && [...platforms][0] === '')) return null;
      }
    }
    const refs = new Set(candidates.map(s => root(s[4])));
    if (!candidates.length || refs.size !== 1) return null;
    const s = candidates[0];
    return { name: s[0], ref: refsMap[s[4]] || s[4], quai: String(s[3] || '').toUpperCase(), root: root(s[4]) };
  }

  function parse(payload, c, now, expected) {
    if (typeof payload?.xml !== 'string') throw Error('Réponse invalide');
    const doc = new DOMParser().parseFromString(payload.xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('XML invalide');
    const delivery = nodes(doc, 'OJPStopEventDelivery')[0];
    if (!delivery || val(delivery, 'Status') === 'false' || val(delivery, 'DeliveryStatus') === 'false') throw Error('Horaires indisponibles');
    const results = [];
    for (const result of nodes(delivery, 'StopEventResult')) {
      const e = node(result, 'StopEvent'), call = node(node(e, 'ThisCall'), 'CallAtStop'), service = node(e, 'Service');
      if (!call || !service) continue;
      if (!['PublishedLineName', 'PublishedServiceName', 'PublicCode'].some(k => code(txt(service, k)) === c.line)) continue;
      const ref = val(call, 'StopPointRef');
      if (root(ref) !== c.stop.root) continue;
      const plannedQuay = txt(call, 'PlannedQuay'), estimatedQuay = txt(call, 'EstimatedQuay');
      if (c.stop.quai && (!plannedQuay || norm(plannedQuay.replace(/^Quai\s+/i, '')) !== norm(c.stop.quai))) continue;
      if (c.stop.quai && estimatedQuay && norm(estimatedQuay.replace(/^Quai\s+/i, '')) !== norm(c.stop.quai)) continue;
      if (c.direction && !norm(txt(service, 'DestinationText')).includes(norm(c.direction))) continue;
      const journey = val(service, 'JourneyRef'), operatingDay = val(service, 'OperatingDayRef');
      if (expected && (journey !== expected.journey || operatingDay !== expected.operatingDay)) continue;
      const arrival = node(call, 'ServiceArrival'), departure = node(call, 'ServiceDeparture');
      const ap = stamp(arrival, 'TimetabledTime'), dp = stamp(departure, 'TimetabledTime');
      if (!sameMinute(ap, c.planned) && !sameMinute(dp, c.planned)) continue;
      const timeNode = Number.isFinite(ap) ? arrival : departure;
      const planned = stamp(timeNode, 'TimetabledTime'), estimate = stamp(timeNode, 'EstimatedTime');
      const actual = stamp(arrival, 'ActualTime');
      const actualDeparture = stamp(departure, 'ActualTime');
      const departed = Number.isFinite(actualDeparture) && actualDeparture <= now;
      const arrived = !departed && ((Number.isFinite(actual) && actual <= now + 5000) || (trueVal(call, 'VehicleAtStop') && now >= planned - 5 * MIN));
      const cancelled = ['Cancelled', 'Cancellation'].some(k => trueVal(service, k) || trueVal(e, k)) || trueVal(call, 'NotServicedStop');
      const prev = nodes(e, 'PreviousCall').map(n => node(n, 'CallAtStop')).filter(Boolean).map(p => {
        const a = node(p, 'ServiceArrival'), d = node(p, 'ServiceDeparture');
        return { name: txt(p, 'StopPointName'), actual: stamp(a, 'ActualTime'), dep: stamp(d, 'ActualTime'), atStop: trueVal(p, 'VehicleAtStop') };
      });
      const seen = prev.filter(p => p.name && (p.atStop || (Number.isFinite(p.actual) && p.actual <= now && now - p.actual <= 2 * MIN && (!Number.isFinite(p.dep) || p.dep >= now)))).pop();
      results.push({ journey, operatingDay, planned, estimate, arrived, departed, cancelled, isArrival: timeNode === arrival, position: seen ? seen.name : '', positionActual: !!seen });
    }
    const unique = new Map();
    for (const r of results) {
      const k = r.journey ? r.journey + '|' + r.operatingDay : 'missing-' + unique.size;
      unique.set(k, r);
    }
    return unique.size === 1 ? [...unique.values()][0] : null;
  }

  let schedulePromise;
  function schedule() {
    if (!schedulePromise) {
      schedulePromise = fetch('./tl-relay-schedule-v1.json', { cache: 'force-cache' })
        .then(r => { if (!r.ok) throw Error('Horaires'); return r.json(); })
        .then(d => {
          if (!d.gzip) return d;
          if (typeof DecompressionStream !== 'function') throw Error('Compression non prise en charge');
          const bytes = Uint8Array.from(atob(d.gzip), v => v.charCodeAt(0));
          return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
        })
        .catch(() => null);
    }
    return schedulePromise;
  }

  function position(data, c, result, now) {
    if (!data || !Number.isFinite(result.estimate) || !result.journey) return '';
    const line = data.lines[c.line];
    if (!line) return '';
    const d = dayString(c.planned), parts = fmt.formatToParts(c.planned);
    const localMinute = Number(parts.find(p => p.type === 'hour').value) * 60 + Number(parts.find(p => p.type === 'minute').value);
    const day = Math.round((Date.parse(d) - Date.parse(data.start)) / 86400000);
    const candidates = [];
    for (const row of line[1]) {
      const pattern = line[0][row[0]], first = row[1], mask = data.masks[row[2]], ref = row[3];
      for (const shift of [0, 1]) {
        const di = day - shift;
        if (di < 0 || di >= data.days || !mask || !(atob(mask).charCodeAt(di >> 3) & (1 << (di & 7)))) continue;
        const m = localMinute + 1440 * shift;
        for (let i = 0; i < pattern.length; i += 3) {
          const s = data.stops[pattern[i]];
          if (root(s[2]) !== c.stop.root || (c.stop.quai && norm(s[1]) !== norm(c.stop.quai))) continue;
          if (Math.floor((first + pattern[i + 1]) / 60) !== m && Math.floor((first + pattern[i + 2]) / 60) !== m) continue;
          candidates.push({ pattern, i, anchor: result.isArrival ? pattern[i + 1] : pattern[i + 2], ref });
        }
      }
    }
    const exact = candidates.filter(x => x.ref && x.ref === result.journey);
    const matched = exact.length ? exact : candidates;
    if (matched.length !== 1) return '';
    const a = matched[0], seconds = (now - result.estimate) / 1000 + a.anchor;
    if (seconds < a.pattern[1] || seconds >= a.anchor) return '';
    for (let i = 0; i <= a.i; i += 3) {
      if (a.pattern[i + 1] >= seconds) {
        const s = data.stops[a.pattern[i]];
        if (!s || i === a.i) return '';
        const n = short(s[0]);
        return n;
      }
    }
    return '';
  }

  function plannedDirection(data, date, line, stop, minutes, atEnd = false) {
    if (!data || !stop || !Number.isFinite(minutes)) return '';
    const services = data.lines[code(line)];
    const day = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(data.start + 'T00:00:00Z')) / 86400000);
    if (!services || !Number.isFinite(day)) return '';
    const actualDay = day + Math.floor(minutes / 1440), clockMinute = ((minutes % 1440) + 1440) % 1440;
    const destinations = new Map(), masks = new Map();
    const before = { gap: Infinity, names: new Map() }, after = { gap: Infinity, names: new Map() };
    for (const row of services[1]) {
      const pattern = services[0][row[0]], base = row[1];
      if (!pattern || pattern.length < 6) continue;
      let mask = masks.get(row[2]);
      if (mask === undefined) { mask = atob(data.masks[row[2]] || ''); masks.set(row[2], mask); }
      for (const shift of [0, 1]) {
        const di = actualDay - shift;
        if (di < 0 || di >= data.days || !(mask.charCodeAt(di >> 3) & (1 << (di & 7)))) continue;
        const target = clockMinute + 1440 * shift;
        for (let i = atEnd ? 3 : 0; i < pattern.length - (atEnd ? 0 : 3); i += 3) {
          const place = data.stops[pattern[i]];
          if (!place || root(place[2]) !== stop.root || (stop.quai && norm(place[1]) !== norm(stop.quai))) continue;
          const offset = atEnd ? pattern[i + 1] : pattern[i + 2];
          const delta = Math.floor((base + offset) / 60) - target;
          const terminal = data.stops[pattern[pattern.length - 3]];
          if (!terminal || !terminal[0]) continue;
          const terminalKey = root(terminal[2]) || norm(terminal[0]);
          if (delta === 0) { destinations.set(terminalKey, terminal[0]); continue; }
          if (!atEnd && Math.abs(delta) <= 15) {
            const side = delta < 0 ? before : after, gap = Math.abs(delta);
            if (gap < side.gap) { side.gap = gap; side.names.clear(); }
            if (gap === side.gap) side.names.set(terminalKey, terminal[0]);
          }
        }
      }
    }
    if (destinations.size) return destinations.size === 1 ? [...destinations.values()][0] : '';
    if (!atEnd && before.names.size === 1 && after.names.size === 1) {
      const k = [...before.names.keys()][0];
      if (after.names.has(k)) return before.names.get(k);
    }
    return '';
  }

  async function trancheDirection(date, line, startStop, startMinute, endStop, endMinute) {
    if (!startStop && !endStop) return null;
    const data = await schedule();
    const first = plannedDirection(data, date, line, startStop, startMinute, false);
    if (first) return { name: first, atEnd: false };
    const last = plannedDirection(data, date, line, endStop, endMinute, true);
    return last ? { name: last, atEnd: true } : null;
  }

  let state = null;
  function key(c) { return [c.driver, c.date, c.planned, c.line, c.vehicle, c.code].join('|'); }
  function clear() { state = null; }
  function hold(c) {
    const id = key(c);
    if (state && state.id === id) {
      if (state.dismissed || state.departed) return false;
      const r = state.result, now = Date.now();
      if (r && now - state.fetched <= FRESH && (r.arrived || (Number.isFinite(r.estimate) && now <= r.estimate + MIN))) return true;
      return now <= c.planned + MIN || (state.hold && !r);
    }
    if (Date.now() <= c.planned + MIN) return true;
    try { return sessionStorage.getItem('as-relay-hold:' + id) === '1' && sessionStorage.getItem('as-relay-dismissed:' + id) !== '1'; }
    catch (e) { return false; }
  }
  function saveHold(s) {
    try {
      if (s.hold) sessionStorage.setItem('as-relay-hold:' + s.id, '1');
      else sessionStorage.removeItem('as-relay-hold:' + s.id);
    } catch (e) {}
  }
  function dismiss(id) {
    if (state && state.id === id) {
      state.dismissed = true; state.hold = false; state.result = null;
      saveHold(state);
      try { sessionStorage.setItem('as-relay-dismissed:' + id, '1'); } catch (e) {}
    }
  }

  function tick(c, now = Date.now()) {
    if (!c || !c.driver || !c.vehicle || !c.stop || now < c.planned - LEAD || now >= c.planned + MAX_WAIT || now >= c.end) {
      clear();
      return null;
    }
    const id = key(c);
    if (!state || state.id !== id) {
      state = { id, c, lastTry: 0, fetched: 0, result: null, expected: null, hold: false, dismissed: false, busy: false, arrived: false };
      state.hold = hold(c);
      try { state.dismissed = sessionStorage.getItem('as-relay-dismissed:' + id) === '1'; } catch (e) {}
    }
    const s = state;
    if (s.dismissed || s.departed) return null;
    const ctx = window.asDeplacementsAPI?.session?.();
    if (!ctx || ctx.driver !== c.driver || !ctx.isCurrent()) { clear(); return null; }
    if (now - s.lastTry >= MIN && !s.busy && !document.hidden && navigator.onLine !== false) {
      s.lastTry = now;
      s.busy = true;
      const when = new Date(c.planned - 2 * MIN).toISOString();
      ctx.request('ojpDepartures', { ref: c.stop.ref, name: c.stop.name, time: when }).then(async payload => {
        if (state !== s || !ctx.isCurrent() || s.dismissed) return;
        const r = parse(payload, c, Date.now(), s.expected);
        if (!r) return;
        if (r.cancelled || r.departed) { s.result = null; s.hold = false; s.arrived = false; s.departed = true; saveHold(s); return; }
        if (r.journey) s.expected = { journey: r.journey, operatingDay: r.operatingDay };
        if (r.arrived) {
          s.arrived = true;
          s.hold = true;
          s.result = r;
          s.fetched = Date.now();
          saveHold(s);
          return;
        }
        s.arrived = false;
        if (!Number.isFinite(r.estimate) || !r.journey) return;
        if (r.estimate > r.planned && r.estimate > c.planned) s.hold = true;
        else if (Date.now() < c.planned) s.hold = false;
        saveHold(s);
        s.result = r;
        s.fetched = Date.now();
        if (!r.positionActual) {
          const data = await schedule();
          if (state === s && s.result === r) s.schedule = data;
        }
      }).catch(() => {}).finally(() => { s.busy = false; });
    }
    const r = now - s.fetched <= FRESH ? s.result : null;
    const arrivedNow = Boolean(s.arrived && r && r.arrived);
    const estimatedArrival = Boolean(!arrivedNow && r && Number.isFinite(r.estimate) && now >= r.estimate && now <= r.estimate + 60000);
    const fresh = Boolean(!arrivedNow && r && Number.isFinite(r.estimate) && (r.estimate >= now || estimatedArrival));
    const plannedGrace = now >= c.planned && now <= c.planned + MIN && !r;
    if (!arrivedNow && !fresh && !plannedGrace) return null;
    if (fresh && !r.positionActual && s.schedule && (!s.positionAt || now - s.positionAt >= 15000 || s.positionResult !== r)) {
      s.estimatedPosition = position(s.schedule, c, r, now);
      s.positionAt = now;
      s.positionResult = r;
    }
    return {
      id: s.id,
      hold: arrivedNow || fresh || plannedGrace,
      confirmed: arrivedNow,
      arrived: arrivedNow,
      estimatedArrival,
      estimate: fresh ? r.estimate : null,
      delay: fresh ? Math.round((r.estimate - r.planned) / MIN) : null,
      isArrival: fresh && r.isArrival,
      position: fresh ? (r.positionActual ? r.position : (s.positionResult === r ? s.estimatedPosition : '')) : '',
      positionActual: fresh && r.positionActual,
      pending: !arrivedNow && !fresh
    };
  }

  window.asRelayTracker = Object.freeze({ resolve, tick, dismiss, clear, hold, trancheDirection, clock: t => fmt.format(t) });
  if (typeof module !== 'undefined' && module.exports) module.exports = { resolve, parse, position, key, plannedDirection };
})();
