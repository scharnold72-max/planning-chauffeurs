// Public XML request builder fixture from the existing Cloudflare route patch. Not a deployable Worker.
function xml(s) {
  return String(s).replace(/[<>&"']/g, c => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;'
  })[c]);
}

function checkedText(value, max = 160) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw Error('Texte invalide');
  }

  return value.trim();
}

function coordinates(p) {
  if (
    !p ||
    typeof p.lat !== 'number' ||
    typeof p.lon !== 'number' ||
    !Number.isFinite(p.lat) ||
    !Number.isFinite(p.lon) ||
    Math.abs(p.lat) > 90 ||
    Math.abs(p.lon) > 180
  ) {
    throw Error('Position invalide');
  }

  return '<GeoPosition><siri:Longitude>' +
    p.lon.toFixed(6) +
    '</siri:Longitude><siri:Latitude>' +
    p.lat.toFixed(6) +
    '</siri:Latitude></GeoPosition>';
}

function place(p) {
  if (!p || typeof p !== 'object') {
    throw Error('Lieu invalide');
  }

  if (p.kind === 'stop') {
    const ref = checkedText(p.ref, 100);

    if (!/^(?:ch:1:sloid:[0-9]+(?::[a-zA-Z0-9_-]+)*|[0-9]{5,12})$/.test(ref)) {
      throw Error('Identifiant arrêt invalide');
    }

    return '<PlaceRef><StopPlaceRef>' +
      xml(ref) +
      '</StopPlaceRef><Name><Text>' +
      xml(checkedText(p.name)) +
      '</Text></Name></PlaceRef>';
  }

  if (p.kind === 'gps') {
    return '<PlaceRef>' +
      coordinates(p) +
      '</PlaceRef>';
  }

  throw Error('Sélectionnez un lieu');
}

function envelope(tag, content) {
  const now = new Date().toISOString();

  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<OJP xmlns="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri" version="2.0">' +
    '<OJPRequest><siri:ServiceRequest><siri:RequestTimestamp>' +
    now +
    '</siri:RequestTimestamp><siri:RequestorRef>ASCalendrier</siri:RequestorRef><' +
    tag +
    '><siri:RequestTimestamp>' +
    now +
    '</siri:RequestTimestamp><siri:MessageIdentifier>' +
    crypto.randomUUID() +
    '</siri:MessageIdentifier>' +
    content +
    '</' + tag + '>' +
    '</siri:ServiceRequest></OJPRequest></OJP>';
}

function buildRequest(name, args) {

  if (
    args.length !== 1 ||
    !args[0] ||
    typeof args[0] !== 'object'
  ) {
    throw Error('Paramètres invalides');
  }

  const p = args[0];

  // Recherche des arrêts, adresses et lieux.

  if (name === 'ojpLocations') {

    const nearby = p.kind === 'gps';

    const input = nearby
      ? coordinates(p)
      : '<Name>' + xml(checkedText(p.query)) + '</Name>';

    const types = nearby
      ? '<Type>stop</Type>'
      : '<Type>stop</Type><Type>address</Type><Type>poi</Type>';

    return envelope(
      'OJPLocationInformationRequest',
      '<InitialInput>' +
      input +
      '</InitialInput><Restrictions>' +
      types +
      '<NumberOfResults>8</NumberOfResults></Restrictions>'
    );
  }

  // Tableau des prochains départs, OJP 2.0.
  if (name === 'ojpDepartures') {
    // Fiche de route : mode explicite, sans modifier les départs ordinaires.
    const routeMode = p.route === true;
    const ref = checkedText(p.ref, 100);
    if (!/^(?:ch:1:sloid:[0-9]+(?::[a-zA-Z0-9_-]*)*|[0-9]{5,12})$/.test(ref)) {
      throw Error('Identifiant arrêt invalide');
    }
    const stopName = checkedText(p.name);
    // Départ immédiat ou pagination de la fenêtre de départs.
    let date = new Date();
    if (p.time != null) {
      if (typeof p.time !== 'string' ||
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(p.time)) {
        throw Error('Date invalide');
      }
      date = new Date(p.time);
      if (!Number.isFinite(date.getTime()) ||
          (routeMode
            ? date.getTime() < Date.now() - 48 * 3600000 ||
              date.getTime() > Date.now() + 370 * 86400000
            : Math.abs(date.getTime() - Date.now()) > 24 * 3600000)) {
        throw Error('Date hors limites');
      }
    }
    const localDate = d => new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d);
    const realtime = routeMode
      ? (localDate(date) === localDate(new Date()) ? 'explanatory' : 'none')
      : 'full';
    return envelope(
      'OJPStopEventRequest',
      '<Location><PlaceRef><siri:StopPointRef>' + xml(ref) +
      '</siri:StopPointRef><Name><Text>' + xml(stopName) +
      '</Text></Name></PlaceRef><DepArrTime>' + date.toISOString() +
      '</DepArrTime></Location><Params>' +
      '<NumberOfResults>25</NumberOfResults>' +
      '<StopEventType>' + (routeMode ? 'both' : 'departure') + '</StopEventType>' +
      (routeMode ? '<IncludePreviousCalls>true</IncludePreviousCalls>' : '') +
      '<IncludeOnwardCalls>true</IncludeOnwardCalls>' +
      '<UseRealtimeData>' + realtime + '</UseRealtimeData></Params>'
    );
  }

  // Recherche des itinéraires.

  if (name === 'ojpTrip') {

    if (!['dep', 'arr'].includes(p.moment)) {
      throw Error('Type horaire invalide');
    }

    if (
      typeof p.time !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(p.time)
    ) {
      throw Error('Date invalide');
    }

    const date = new Date(p.time);

    if (
      !Number.isFinite(date.getTime()) ||
      Math.abs(date.getTime() - Date.now()) > 370 * 86400000
    ) {
      throw Error('Date hors limites');
    }

    const time = '<DepArrTime>' +
      date.toISOString() +
      '</DepArrTime>';

    return envelope(
      'OJPTripRequest',
      '<Origin>' +
      place(p.from) +
      (p.moment === 'dep' ? time : '') +
      '</Origin>' +
      '<Destination>' +
      place(p.to) +
      (p.moment === 'arr' ? time : '') +
      '</Destination>' +
      '<Params>' +
      '<NumberOfResults>3</NumberOfResults>' +
      '<IncludeIntermediateStops>true</IncludeIntermediateStops>' +
      '</Params>'
    );
  }

  throw Error('Opération non autorisée');
}

