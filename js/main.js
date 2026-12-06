/*
 * Half-Light — the sky, computed.
 *
 * Solar altitude from the standard low-precision solar position algorithm
 * (astronomical almanac series). Accurate to a few hundredths of a degree,
 * which is several thousand times better than this page needs.
 *
 * Everything runs locally. Nothing about the reader leaves the page.
 */
(function () {
  "use strict";

  var RAD = Math.PI / 180;
  var DAY = 86400000;

  var REFERENCE = {
    lat: 51.5074,
    lon: -0.1278,
    tz: "Europe/London",
    label: "London"
  };

  var PHASES = [
    { id: "day", name: "Day", range: "Sun above 6°" },
    { id: "golden", name: "Golden hour", range: "6° to 0°" },
    { id: "civil", name: "Civil twilight", range: "0° to −6°" },
    { id: "nautical", name: "Nautical twilight", range: "−6° to −12°" },
    { id: "astronomical", name: "Astronomical twilight", range: "−12° to −18°" },
    { id: "night", name: "Night", range: "Below −18°" }
  ];

  var BOUNDS = [6, 0, -6, -12, -18];

  var state = {
    place: REFERENCE,
    scrubbing: false,
    minutes: 0,
    lastPhase: null
  };

  var els = {};
  var phaseRows = [];

  /* ---------------------------------------------------------------- math */

  function mod(n, m) {
    return ((n % m) + m) % m;
  }

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  function solarAltitude(date, lat, lon) {
    var n = date.getTime() / DAY + 2440587.5 - 2451545.0;
    var meanLon = mod(280.46 + 0.9856474 * n, 360);
    var meanAnom = mod(357.528 + 0.9856003 * n, 360) * RAD;
    var eclipticLon = (meanLon + 1.915 * Math.sin(meanAnom) + 0.02 * Math.sin(2 * meanAnom)) * RAD;
    var obliquity = (23.439 - 0.0000004 * n) * RAD;

    var declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLon));
    var rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLon), Math.cos(eclipticLon));

    var gmst = mod(18.697374558 + 24.06570982441908 * n, 24) * 15;
    var hourAngle = (mod(gmst + lon - rightAscension / RAD + 540, 360) - 180) * RAD;

    var phi = lat * RAD;
    var sinAlt =
      Math.sin(phi) * Math.sin(declination) +
      Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle);

    return Math.asin(clamp(sinAlt, -1, 1)) / RAD;
  }

  function phaseIndex(alt) {
    for (var i = 0; i < BOUNDS.length; i++) {
      if (alt > BOUNDS[i]) return i;
    }
    return BOUNDS.length;
  }

  /* -------------------------------------------------------------- clock */

  var formatters = {};

  function zoneFormatter(tz) {
    if (!formatters[tz]) {
      formatters[tz] = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    }
    return formatters[tz];
  }

  // Minutes ahead of UTC for a place, at a moment.
  function zoneOffset(date, tz) {
    if (!tz) return -date.getTimezoneOffset();
    var parts = zoneFormatter(tz).formatToParts(date);
    var p = {};
    for (var i = 0; i < parts.length; i++) p[parts[i].type] = parts[i].value;
    var asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return Math.round((asUTC - date.getTime()) / 60000);
  }

  function localNow() {
    var now = new Date();
    var offset = zoneOffset(now, state.place.tz);
    var wall = new Date(now.getTime() + offset * 60000);
    return {
      minutes: wall.getUTCHours() * 60 + wall.getUTCMinutes(),
      offset: offset,
      wall: wall
    };
  }

  function instantFrom(minutes, now) {
    var midnight = Date.UTC(now.wall.getUTCFullYear(), now.wall.getUTCMonth(), now.wall.getUTCDate());
    return new Date(midnight + minutes * 60000 - now.offset * 60000);
  }

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function clock(minutes) {
    return pad(Math.floor(minutes / 60) % 24) + ":" + pad(minutes % 60);
  }

  function formatAltitude(alt) {
    var rounded = Math.round(alt * 10) / 10;
    var sign = rounded < 0 ? "−" : rounded > 0 ? "+" : "";
    return sign + Math.abs(rounded).toFixed(1) + "°";
  }

  function formatDuration(minutes) {
    if (minutes < 60) return minutes + " min";
    var hours = Math.floor(minutes / 60);
    return hours + " h " + pad(minutes % 60) + " m";
  }

  // The next phase boundary from a given instant.
  function nextChange(instant, index) {
    var start = instant.getTime();
    for (var m = 1; m <= 1440; m++) {
      var probe = new Date(start + m * 60000);
      var next = phaseIndex(solarAltitude(probe, state.place.lat, state.place.lon));
      if (next !== index) return { minutes: m, phase: PHASES[next] };
    }
    return null;
  }

  /* ------------------------------------------------------------- render */

  var themeColorMeta = document.querySelector("meta[name=theme-color]");

  function setText(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  function render() {
    var now = localNow();
    var minutes = state.scrubbing ? state.minutes : now.minutes;
    var instant = instantFrom(minutes, now);
    var alt = solarAltitude(instant, state.place.lat, state.place.lon);
    var index = phaseIndex(alt);
    var phase = PHASES[index];
    var next = nextChange(instant, index);

    if (state.lastPhase !== phase.id) {
      document.documentElement.setAttribute("data-phase", phase.id);
      state.lastPhase = phase.id;

      window.requestAnimationFrame(function () {
        var bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
        if (themeColorMeta && bg) themeColorMeta.setAttribute("content", bg);
      });

      for (var r = 0; r < phaseRows.length; r++) {
        if (phaseRows[r].getAttribute("data-phase-row") === phase.id) {
          phaseRows[r].setAttribute("aria-current", "true");
        } else {
          phaseRows[r].removeAttribute("aria-current");
        }
      }
    }

    setText(els.chip, phase.name);
    setText(els.time, clock(minutes));
    setText(els.alt, formatAltitude(alt));
    setText(els.altNote, alt >= 0 ? "Degrees above the horizon" : "Degrees below the horizon");
    setText(els.phase, phase.name);
    setText(els.phaseRange, phase.range);
    setText(els.next, next ? formatDuration(next.minutes) : "—");
    setText(els.nextNote, next ? next.phase.name + " begins" : "No change within a day");

    if (els.scrubber && +els.scrubber.value !== minutes) els.scrubber.value = minutes;
    if (els.scrubValue) els.scrubValue.textContent = clock(minutes);
    if (els.scrubber) {
      els.scrubber.style.setProperty("--fill", ((minutes / 1439) * 100).toFixed(2) + "%");
      els.scrubber.setAttribute("aria-valuetext", clock(minutes) + ", " + phase.name);
    }

    // The horizon ruler: +6° at the left edge, −18° at the right.
    if (els.marker) els.marker.style.setProperty("--marker-x", clamp(((6 - alt) / 24) * 100, 0, 100).toFixed(2) + "%");

    // The bloom drifts with the hour and rises with the sun.
    if (els.sun) {
      els.sun.style.setProperty("--sun-x", (26 + (minutes / 1440) * 52).toFixed(1) + "%");
      els.sun.style.setProperty("--sun-y", (96 - clamp((alt + 18) / 66, 0, 1) * 78).toFixed(1) + "%");
    }

    if (els.nowBtn) els.nowBtn.hidden = !state.scrubbing;
  }

  /* ----------------------------------------------------------- starfield */

  function paintStars() {
    var canvas = els.stars;
    if (!canvas || !canvas.getContext) return;

    var box = canvas.parentElement.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var width = Math.max(1, Math.round(box.width));
    var height = Math.max(1, Math.round(box.height));

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";

    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    var count = Math.min(260, Math.round((width * height) / 8600));
    for (var i = 0; i < count; i++) {
      var x = Math.random() * width;
      var y = Math.random() * height * 0.86;
      var bright = Math.random() < 0.12;
      var radius = bright ? 0.9 + Math.random() * 0.9 : 0.25 + Math.random() * 0.55;
      var alpha = bright ? 0.5 + Math.random() * 0.45 : 0.18 + Math.random() * 0.4;

      ctx.beginPath();
      ctx.fillStyle = "rgba(233, 239, 255, " + alpha.toFixed(2) + ")";
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------------------------------------------------------------- wire */

  function setScrubbing(on) {
    state.scrubbing = on;
    document.documentElement.classList.toggle("is-scrubbing", on);
  }

  function setStatus(message) {
    if (els.status) els.status.textContent = message;
  }

  function onLocate() {
    if (!navigator.geolocation) {
      setStatus("This browser cannot share a location — still reading London");
      return;
    }

    els.locate.disabled = true;
    if (els.locateLabel) els.locateLabel.textContent = "Finding you…";

    navigator.geolocation.getCurrentPosition(
      function (position) {
        var lat = position.coords.latitude;
        var lon = position.coords.longitude;

        state.place = { lat: lat, lon: lon, tz: null, label: "device" };
        setScrubbing(false);
        state.lastPhase = null;

        if (els.coords) {
          els.coords.textContent =
            Math.abs(lat).toFixed(1) + "° " + (lat >= 0 ? "N" : "S") + " · " +
            Math.abs(lon).toFixed(1) + "° " + (lon >= 0 ? "E" : "W");
        }
        if (els.place) els.place.textContent = "Your sky · this device";
        if (els.locateLabel) els.locateLabel.textContent = "Location in use";
        setStatus("Reading the sky above your coordinates");

        render();
      },
      function () {
        els.locate.disabled = false;
        if (els.locateLabel) els.locateLabel.textContent = "Use my location";
        setStatus("Location declined — still reading the reference sky at London");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 900000 }
    );
  }

  function setupReveals() {
    var targets = document.querySelectorAll(".reveal");
    if (!targets.length) return;

    if (!("IntersectionObserver" in window)) {
      for (var i = 0; i < targets.length; i++) targets[i].classList.add("is-in");
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            entries[i].target.classList.add("is-in");
            observer.unobserve(entries[i].target);
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
    );

    for (var j = 0; j < targets.length; j++) {
      targets[j].style.setProperty("--reveal-delay", (j % 3) * 70 + "ms");
      observer.observe(targets[j]);
    }
  }

  function setupHeader() {
    var header = document.getElementById("site-header");
    if (!header) return;

    // The hero slides under the header, so the page needs to know how tall
    // it actually is — two rows on small screens, one on wide ones.
    var measure = function () {
      var stuck = window.scrollY > 16;
      header.classList.toggle("is-stuck", stuck);
      document.documentElement.style.setProperty("--header-h", header.offsetHeight + "px");
    };

    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
  }

  function init() {
    els = {
      chip: document.getElementById("chip-label"),
      time: document.getElementById("read-time"),
      place: document.getElementById("read-place"),
      alt: document.getElementById("read-alt"),
      altNote: document.getElementById("read-alt-note"),
      phase: document.getElementById("read-phase"),
      phaseRange: document.getElementById("read-phase-range"),
      next: document.getElementById("read-next"),
      nextNote: document.getElementById("read-next-note"),
      scrubber: document.getElementById("scrubber"),
      scrubValue: document.getElementById("scrub-value"),
      nowBtn: document.getElementById("now-btn"),
      marker: document.getElementById("horizon-marker"),
      sun: document.getElementById("hero-sun"),
      stars: document.getElementById("starfield"),
      locate: document.getElementById("locate-btn"),
      locateLabel: document.getElementById("locate-label"),
      coordLabel: document.getElementById("coords"),
      coords: document.getElementById("coords"),
      status: document.getElementById("hero-status")
    };

    phaseRows = Array.prototype.slice.call(document.querySelectorAll("[data-phase-row]"));

    if (els.scrubber) {
      els.scrubber.addEventListener("input", function () {
        setScrubbing(true);
        state.minutes = +els.scrubber.value;
        render();
      });

      // A minute a press is far too slow for a 24-hour day, so the arrow
      // keys travel in ten-minute steps. Home and End stay native.
      els.scrubber.addEventListener("keydown", function (event) {
        var step = 0;
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") step = -10;
        if (event.key === "ArrowRight" || event.key === "ArrowUp") step = 10;
        if (!step) return;

        event.preventDefault();
        setScrubbing(true);
        state.minutes = Math.min(1439, Math.max(0, +els.scrubber.value + step));
        els.scrubber.value = state.minutes;
        render();
      });
    }

    if (els.nowBtn) {
      els.nowBtn.addEventListener("click", function () {
        setScrubbing(false);
        render();
        if (els.scrubber) els.scrubber.focus();
      });
    }

    if (els.locate) els.locate.addEventListener("click", onLocate);

    render();
    paintStars();
    setupReveals();
    setupHeader();

    // Let the first palette land, then re-enable colour transitions.
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        document.documentElement.classList.remove("preload");
      });
    });

    var resizeTimer = null;
    window.addEventListener("resize", function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(paintStars, 220);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();