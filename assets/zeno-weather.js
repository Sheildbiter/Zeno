/* ============================================================
   Zeno Weather — first tool (adopted spec Dec 17, 2026;
   built in sandbox Dec 20, 2026). Read-only by construction:
   this module can only GET public weather for ONE set place.
   - Town-level only: coordinates are rounded to 2 decimals
     (~1 km) before storage or any request. No GPS, ever —
     this file contains no geolocation call.
   - Offline-honest: every answer carries when data was
     fetched; stale data is labeled stale, never refreshed
     by invention. No data = Zeno says so.
   - Alerts are a pointer: official alerts come from the
     National Weather Service (api.weather.gov, free, no key,
     US only). Zeno relays "check the official warning with
     Mom/Dad", never his own severe-weather call.
   - Forecast data: Open-Meteo (free, no key). If it is
     rate-limited or down, the error is surfaced plainly.
   Pure logic + injectable fetch => Node-testable.
   ============================================================ */
(function(){
  "use strict";
  var root = (typeof window !== "undefined") ? window : globalThis;

  var STALE_MS = 30 * 60 * 1000; // older than 30 min = labeled stale

  function round2(n){ return Math.round(Number(n) * 100) / 100; }

  /* One set place. Andrew/Dad set it; Zeno never moves it. */
  function setPlace(place){
    if (!place || !isFinite(place.lat) || !isFinite(place.lon))
      throw new Error("weather place needs lat/lon numbers");
    var lat = round2(place.lat), lon = round2(place.lon);
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180)
      throw new Error("weather place out of range");
    return { name: String(place.name || "home").slice(0, 60), lat: lat, lon: lon };
  }

  function forecastUrl(place){
    var p = setPlace(place);
    return "https://api.open-meteo.com/v1/forecast?latitude=" + p.lat +
      "&longitude=" + p.lon +
      "&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure" +
      "&hourly=precipitation_probability,surface_pressure,temperature_2m" +
      "&daily=sunrise,sunset,precipitation_probability_max,temperature_2m_max,temperature_2m_min" +
      "&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=2";
  }

  function alertsUrl(place){
    var p = setPlace(place);
    return "https://api.weather.gov/alerts/active?point=" + p.lat + "," + p.lon;
  }

  var COMPASS = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
  function compass(deg){
    if (!isFinite(deg)) return "?";
    return COMPASS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
  }

  /* Pressure trend from the hourly series around "now":
     compare pressure ~3h ago vs ~3h ahead when available. */
  function pressureTrend(hourly, nowIso){
    if (!hourly || !hourly.time || !hourly.surface_pressure) return "unknown";
    var times = hourly.time, press = hourly.surface_pressure;
    var idx = 0;
    for (var i = 0; i < times.length; i++){ if (times[i] <= nowIso) idx = i; }
    var past = press[Math.max(0, idx - 3)], future = press[Math.min(press.length - 1, idx + 3)];
    if (!isFinite(past) || !isFinite(future)) return "unknown";
    var d = future - past;
    if (d >= 1.5) return "rising";
    if (d <= -1.5) return "falling";
    return "steady";
  }

  /* Rain chance for a local hour window today (e.g. training 16-18). */
  function rainChanceWindow(hourly, dateStr, startHour, endHour){
    if (!hourly || !hourly.time || !hourly.precipitation_probability) return null;
    var best = null;
    for (var i = 0; i < hourly.time.length; i++){
      var t = hourly.time[i]; // "2026-12-20T16:00"
      if (t.slice(0, 10) !== dateStr) continue;
      var h = parseInt(t.slice(11, 13), 10);
      if (h >= startHour && h < endHour){
        var v = hourly.precipitation_probability[i];
        if (isFinite(v) && (best === null || v > best)) best = v;
      }
    }
    return best;
  }

  function parseForecast(json, place, fetchedAt){
    if (!json || json.error)
      throw new Error("weather service said: " + (json && json.reason || "no data"));
    var c = json.current || {}, d = json.daily || {};
    var nowIso = c.time || new Date(fetchedAt).toISOString().slice(0, 16);
    var dateStr = nowIso.slice(0, 10);
    return {
      place: setPlace(place),
      fetchedAt: fetchedAt,
      observedAt: c.time || null,
      tempF: isFinite(c.temperature_2m) ? Math.round(c.temperature_2m) : null,
      windMph: isFinite(c.wind_speed_10m) ? Math.round(c.wind_speed_10m) : null,
      windDir: compass(c.wind_direction_10m),
      pressureHpa: isFinite(c.surface_pressure) ? Math.round(c.surface_pressure) : null,
      pressureTrend: pressureTrend(json.hourly, nowIso),
      rainChanceTraining: rainChanceWindow(json.hourly, dateStr, 16, 18),
      rainChanceToday: (d.precipitation_probability_max || [])[0],
      tempMaxF: (d.temperature_2m_max || [])[0],
      tempMinF: (d.temperature_2m_min || [])[0],
      sunrise: (d.sunrise || [])[0] || null,
      sunset: (d.sunset || [])[0] || null,
      alerts: []
    };
  }

  /* NWS GeoJSON -> plain alert list. Only official alerts count. */
  function parseAlerts(json){
    var feats = (json && json.features) || [];
    return feats.map(function(f){
      var p = f.properties || {};
      return { event: String(p.event || "Weather alert"),
               severity: String(p.severity || "Unknown"),
               headline: String(p.headline || p.event || "").slice(0, 200),
               ends: p.ends || p.expires || null };
    });
  }

  function isSevere(alert){
    return /severe|extreme/i.test(alert.severity) ||
      /tornado warning|hurricane warning|flash flood warning|severe thunderstorm warning/i.test(alert.event);
  }

  /* Interruption budget (spec): 1 silent note, 2 short flag,
     3 full interruption — official severe alerts ONLY. */
  function classify(reading){
    if (!reading) return { level: 1, reasons: ["no data"] };
    var severe = (reading.alerts || []).filter(isSevere);
    if (severe.length)
      return { level: 3, reasons: severe.map(function(a){ return "official alert: " + a.event; }) };
    var reasons = [];
    if (isFinite(reading.rainChanceTraining) && reading.rainChanceTraining >= 50)
      reasons.push("rain " + reading.rainChanceTraining + "% during training hours");
    if (isFinite(reading.windMph) && reading.windMph >= 25)
      reasons.push("wind " + reading.windMph + " mph");
    if (isFinite(reading.tempMaxF) && isFinite(reading.tempMinF) &&
        reading.tempMaxF - reading.tempMinF >= 20)
      reasons.push("big temperature swing " + Math.round(reading.tempMinF) + "–" + Math.round(reading.tempMaxF) + "°F");
    if ((reading.alerts || []).length)
      reasons.push("official alert (not severe): " + reading.alerts[0].event);
    return { level: reasons.length ? 2 : 1, reasons: reasons };
  }

  /* Thunder's weather diary line (spec format). */
  function diaryLine(reading){
    var when = new Date(reading.fetchedAt).toISOString().slice(0, 16).replace("T", " ");
    var cls = classify(reading);
    return when + " · " + (reading.tempF == null ? "?" : reading.tempF + "°F") +
      " · wind " + (reading.windMph == null ? "?" : reading.windMph + " mph " + reading.windDir) +
      " · pressure " + (reading.pressureHpa == null ? "?" : reading.pressureHpa + " hPa " + reading.pressureTrend) +
      " · rain(training) " + (reading.rainChanceTraining == null ? "?" : reading.rainChanceTraining + "%") +
      " · alert? " + ((reading.alerts || []).length ? reading.alerts.map(function(a){return a.event;}).join(", ") : "no") +
      " · level " + cls.level;
  }

  function clock(ms){
    var d = new Date(ms), h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
    return h + ":" + (m < 10 ? "0" : "") + m + " " + ap;
  }

  /* The spoken answer. Stale is labeled; missing is admitted. */
  function formatAnswer(reading, nowMs){
    if (!reading)
      return "I don't have weather data right now, and I won't invent a forecast. " +
        "When there's a connection I'll check again.";
    var stale = (nowMs - reading.fetchedAt) > STALE_MS;
    var cls = classify(reading);
    var out = (stale ? "Last checked " + clock(reading.fetchedAt) + " — this may have changed. " : "") +
      "Weather for " + reading.place.name + ": " +
      (reading.tempF == null ? "temperature unknown" : reading.tempF + "°F") +
      ", wind " + (reading.windMph == null ? "unknown" : reading.windMph + " mph from the " + reading.windDir) +
      ", pressure " + reading.pressureTrend +
      (reading.rainChanceTraining == null ? "" :
        ", rain chance during training hours " + reading.rainChanceTraining + "%") + ".";
    if (cls.level === 3)
      out += " There's an official severe-weather alert (" + cls.reasons.join("; ") +
        ") — please check the official warning with Mom or Dad.";
    else if (cls.level === 2)
      out += " Worth flagging: " + cls.reasons.join("; ") + ".";
    return out;
  }

  /* Fetch both sources. fetchFn injectable for tests.
     Forecast failure = throw (surfaced). Alerts failure =
     empty list + flag, because forecast alone is still useful
     and Zeno must not claim "no alerts" he couldn't check. */
  function fetchWeather(place, fetchFn, nowMs){
    var p = setPlace(place);
    var doFetch = fetchFn || (typeof fetch !== "undefined" ? fetch : null);
    if (!doFetch) return Promise.reject(new Error("no fetch available on this device"));
    return doFetch(forecastUrl(p)).then(function(r){ return r.json(); })
      .then(function(json){
        var reading = parseForecast(json, p, nowMs || Date.now());
        return doFetch(alertsUrl(p)).then(function(r){ return r.json(); })
          .then(function(aj){ reading.alerts = parseAlerts(aj); reading.alertsChecked = true; return reading; })
          .catch(function(){ reading.alerts = []; reading.alertsChecked = false; return reading; });
      });
  }

  /* 14-day test scoring (spec): forecast score, interruption
     noise, diary completeness. Pure math over logged lines. */
  function scoreTrial(days){
    // days: [{diaryLogged:bool, rainPredicted:bool|null, rainHappened:bool|null,
    //         flags:[{level:2|3, worthIt:bool}]}]
    var logged = days.filter(function(d){ return d.diaryLogged; }).length;
    var scored = days.filter(function(d){ return d.rainPredicted != null && d.rainHappened != null; });
    var hits = scored.filter(function(d){ return d.rainPredicted === d.rainHappened; }).length;
    var flags = [], noise = 0;
    days.forEach(function(d){ (d.flags || []).forEach(function(f){
      flags.push(f); if (!f.worthIt) noise++;
    }); });
    return {
      days: days.length,
      diaryCompletenessPct: days.length ? Math.round(100 * logged / days.length) : 0,
      forecastScorePct: scored.length ? Math.round(100 * hits / scored.length) : null,
      flagsRaised: flags.length,
      noiseInterruptions: noise
    };
  }

  var api = {
    setPlace: setPlace, forecastUrl: forecastUrl, alertsUrl: alertsUrl,
    compass: compass, parseForecast: parseForecast, parseAlerts: parseAlerts,
    classify: classify, diaryLine: diaryLine, formatAnswer: formatAnswer,
    fetchWeather: fetchWeather, scoreTrial: scoreTrial, STALE_MS: STALE_MS,
    VERSION: "weather-20261220"
  };
  root.ZenoWeather = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
