const { SITE_CONFIG, getRouteBySlug, routes, faqs, routeMetrics, trackEvent } = window;

const rideStyles = {
  leisure: { label: "Leisure Ride", description: "Relaxed pace, photography, food and village stops.", multiplier: 0.92 },
  active: { label: "Active Ride", description: "Regular riding with moderate daily distance and climbing.", multiplier: 1 },
  performance: { label: "Performance Ride", description: "Longer distance and more elevation for experienced cyclists.", multiplier: 1.12 },
};

const packageMultipliers = { essential: 1, "supported-private": 1 };
const packageAliases = {
  supported: "supported-private",
  premium: "supported-private",
  "premium-private": "supported-private",
};
const SIGNATURE_CAROUSEL_INTERVAL_MS = 7000;
const defaultState = {
  routeSlug: "guizhou-cycling",
  explorerMode: "map",
  plannerStep: "rideStyle",
  rideStyle: "active",
  packageId: "supported-private",
  startDate: "",
  endDate: "",
  adults: 2,
  children: 0,
  bikeRental: "yes",
  notes: "",
  expandedSlug: "",
  modalSlug: "",
  modalTab: "overview",
  modalMode: "map",
  consentOpen: false,
  privacyOpen: false,
  tripSheetOpen: false,
  summaryOpen: false,
  resetOpen: false,
  videoLoaded: false,
  videoPlaying: false,
  videoMuted: true,
  pdfStatus: "idle",
  enquiryName: "",
  enquiryPhone: "",
  enquiryEmail: "",
  enquiryMessage: "",
  enquiryConsent: false,
  marketingConsent: false,
};

let state = loadState();
const initialPackageParam = new URLSearchParams(location.search).get("package");
if (initialPackageParam && packageAliases[initialPackageParam]) {
  saveState();
}
let lastFocus = null;
let scrollBeforeModal = 0;
let signatureIndex = Math.max(0, routes.findIndex((route) => route.slug === state.routeSlug));
let signatureTimer = null;
let signatureStartedAt = Date.now();
let signaturePaused = isReducedMotion();

const $ = (selector) => document.querySelector(selector);
const formatMoney = (value) => {
  if (!Number.isFinite(value) || value <= 0) return "Price on request";
  return `SGD ${Math.round(value).toLocaleString("en-SG")}`;
};
const selectedRoute = () => getRouteBySlug(state.routeSlug);
const metricsFor = (route) => routeMetrics.derive(route);

function loadState() {
  const saved = localStorage.getItem("yowhere.routeDrop");
  const params = new URLSearchParams(location.search);
  const fromStorage = saved ? JSON.parse(saved) : {};
  const merged = { ...defaultState, ...fromStorage };
  merged.modalSlug = "";
  merged.consentOpen = false;
  merged.privacyOpen = false;
  merged.tripSheetOpen = false;
  merged.resetOpen = false;
  merged.summaryOpen = false;
  const aliases = { route: "routeSlug", style: "rideStyle", package: "packageId" };
  for (const key of Object.keys(defaultState)) {
    const queryKey = Object.entries(aliases).find(([, value]) => value === key)?.[0] || key;
    if (params.has(queryKey)) {
      const value = params.get(queryKey);
      merged[key] = ["adults", "children"].includes(key) ? Number(value) : value;
    }
  }
  if (params.has("journey")) merged.modalSlug = params.get("journey");
  merged.packageId = normalizePackageId(merged.packageId);
  return merged;
}

function normalizePackageId(id) {
  return packageAliases[id] || id || defaultState.packageId;
}

function saveState({ push = false } = {}) {
  const persisted = { ...state, modalSlug: "", consentOpen: false, privacyOpen: false, tripSheetOpen: false, resetOpen: false, summaryOpen: false };
  localStorage.setItem("yowhere.routeDrop", JSON.stringify(persisted));
  const params = new URLSearchParams();
  params.set("route", state.routeSlug);
  params.set("style", state.rideStyle);
  params.set("package", state.packageId);
  if (state.startDate) params.set("startDate", state.startDate);
  if (state.endDate) params.set("endDate", state.endDate);
  params.set("adults", String(state.adults));
  params.set("children", String(state.children));
  params.set("bikeRental", state.bikeRental);
  if (state.modalSlug) params.set("journey", state.modalSlug);
  const url = `${location.pathname}?${params.toString()}${location.hash}`;
  history[push ? "pushState" : "replaceState"](null, "", url);
}

function setState(patch, options = {}) {
  const nextPatch = { ...patch };
  if (nextPatch.packageId) nextPatch.packageId = normalizePackageId(nextPatch.packageId);
  state = { ...state, ...nextPatch };
  saveState(options);
  render();
  publishStateChange();
}

function setStatePreservingScroll(patch, options = {}) {
  const top = window.scrollY;
  const active = document.activeElement;
  setState(patch, options);
  const restore = () => {
    window.scrollTo({ top, behavior: "instant" });
    if (options.restoreFocus !== false) active?.focus?.({ preventScroll: true });
  };
  requestAnimationFrame(() => {
    restore();
    requestAnimationFrame(restore);
  });
}

function isReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

function isMobileViewport() {
  return window.matchMedia?.("(max-width: 720px)")?.matches;
}

function estimatePrice(route = selectedRoute()) {
  const pkg = route.packages.find((item) => item.id === normalizePackageId(state.packageId)) || route.packages[0];
  if (!Number.isFinite(pkg.priceFromSgd)) return NaN;
  const people = state.adults + state.children * 0.55;
  const rental = state.bikeRental === "yes" ? 160 * Math.max(1, state.adults + state.children) : 0;
  return pkg.priceFromSgd * people * (rideStyles[state.rideStyle].multiplier || 1) * (packageMultipliers[normalizePackageId(state.packageId)] || 1) + rental;
}

function estimatePerPerson(route = selectedRoute()) {
  const pkg = route.packages.find((item) => item.id === normalizePackageId(state.packageId)) || route.packages[0];
  if (!Number.isFinite(pkg.priceFromSgd)) return NaN;
  const rentalPerPerson = state.bikeRental === "yes" ? 160 : 0;
  return pkg.priceFromSgd * (rideStyles[state.rideStyle].multiplier || 1) * (packageMultipliers[normalizePackageId(state.packageId)] || 1) + rentalPerPerson;
}

function priceText(route = selectedRoute(), { perPerson = false } = {}) {
  const value = perPerson ? estimatePerPerson(route) : estimatePrice(route);
  if (!Number.isFinite(value) || value <= 0) return "Price on request";
  return `${formatMoney(value)}${perPerson ? " per person" : ""}`;
}

function packagePriceText(pkg) {
  if (!Number.isFinite(pkg.priceFromSgd) || pkg.priceFromSgd <= 0) return "Price on request";
  return `From ${formatMoney(pkg.priceFromSgd)} per person`;
}

function monthNames(months) {
  return months.map((month) => new Date(2027, month - 1, 1).toLocaleString("en", { month: "short" })).join(", ");
}

function difficultyLabel(difficulty) {
  return { leisure: "Leisure", active: "Active", performance: "Performance" }[difficulty];
}

function routeMetricsSummary(route) {
  const metrics = metricsFor(route);
  return {
    days: `${route.durationDays.min}-${route.durationDays.max} days`,
    distance: `${metrics.distanceKm} km`,
    climb: `${metrics.elevationGainM.toLocaleString()} m`,
    highest: `${metrics.highestElevationM.toLocaleString()} m`,
    season: monthNames(route.bestMonths),
  };
}

function packageName(route, id = state.packageId) {
  return route.packages.find((pkg) => pkg.id === normalizePackageId(id))?.name || "Supported Private";
}

function dateText() {
  if (state.startDate && state.endDate) return `${state.startDate} to ${state.endDate}`;
  if (state.startDate) return `From ${state.startDate}`;
  if (state.endDate) return `Until ${state.endDate}`;
  return "Not selected";
}

function friendlyDate(value, { withYear = true } = {}) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: withYear ? "numeric" : undefined });
}

function tripDateText() {
  if (state.startDate && state.endDate) {
    const sameYear = state.startDate.slice(0, 4) === state.endDate.slice(0, 4);
    return `${friendlyDate(state.startDate, { withYear: !sameYear })}–${friendlyDate(state.endDate)}`;
  }
  if (state.startDate) return `From ${friendlyDate(state.startDate)}`;
  if (state.endDate) return `Until ${friendlyDate(state.endDate)}`;
  return "Not selected";
}

function travellerText() {
  const adultLabel = state.adults === 1 ? "adult" : "adults";
  const childLabel = state.children === 1 ? "child" : "children";
  return `${state.adults} ${adultLabel}${state.children ? `, ${state.children} ${childLabel}` : ""}`;
}

function summaryRows(route = selectedRoute()) {
  return [
    ["Route", route.name],
    ["Ride style", rideStyles[state.rideStyle].label],
    ["Package", packageName(route)],
    ["Dates", dateText()],
    ["Travellers", `${state.adults} adults${state.children ? `, ${state.children} children` : ""}`],
    ["Bike rental", state.bikeRental === "yes" ? "Yes" : "No"],
    ["Estimated price", priceText(route)],
  ];
}

function whatsappMessage(route = selectedRoute()) {
  return [
    "Hello YoWhereTravel,",
    "",
    `I'm interested in ${route.name}.`,
    "",
    `Ride style: ${rideStyles[state.rideStyle].label}`,
    `Package: ${packageName(route)}`,
    `Dates: ${dateText()}`,
    `Travellers: ${state.adults} adults${state.children ? `, ${state.children} children` : ""}`,
    `Bike rental: ${state.bikeRental === "yes" ? "Yes" : "No"}`,
    `Estimated price shown: ${priceText(route)}`,
    state.enquiryMessage ? `Notes: ${state.enquiryMessage}` : "",
    "",
    "Please help me confirm availability and prepare a quotation.",
  ].filter(Boolean).join("\n");
}

function whatsappUrl(route = selectedRoute()) {
  return `https://wa.me/${SITE_CONFIG.whatsappNumber}?text=${encodeURIComponent(whatsappMessage(route))}`;
}

function metric(label, value) {
  return `<div class="metric"><strong>${value}</strong><span>${label}</span></div>`;
}

function routeStrip() {
  const target = $("#routeStrip");
  if (target) target.remove();
}

function elevationSvg(route) {
  const metrics = metricsFor(route);
  const width = 420;
  const height = 168;
  const pad = 28;
  const maxD = Math.max(...metrics.elevationProfile.map((p) => p.distanceKm), 1);
  const minE = metrics.lowestElevationM;
  const maxE = metrics.highestElevationM;
  const pointFor = (point) => {
    const x = pad + (point.distanceKm / maxD) * (width - pad * 2);
    const y = height - pad - ((point.elevationM - minE) / (maxE - minE || 1)) * (height - pad * 2);
    return { x, y };
  };
  const points = metrics.elevationProfile.map((point) => {
    const { x, y } = pointFor(point);
    return `${x},${y}`;
  }).join(" ");
  const dots = metrics.elevationProfile.map((point) => {
    const { x, y } = pointFor(point);
    const high = point.elevationM === maxE ? " high-point" : "";
    return `<circle class="${high}" cx="${x}" cy="${y}" r="${high ? 5 : 4}"><title>${point.distanceKm} km, ${point.elevationM} m</title></circle>`;
  }).join("");
  return `<svg class="elevation-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${route.name} elevation profile. Distance ${metrics.distanceKm} km, climb ${metrics.elevationGainM} m.">
    <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" />
    <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${height - pad}" />
    <text x="${width / 2}" y="${height - 4}">Distance / km</text>
    <text x="4" y="18">Elevation / m</text>
    <polyline points="${points}" />
    ${dots}
  </svg>`;
}

function miniMapSvg(route) {
  const coords = route.routeTrack;
  const googleConfigured = Boolean(SITE_CONFIG.googleMapsApiKey);
  const width = 420;
  const height = 168;
  const pad = 28;
  const lats = coords.map((c) => c.lat);
  const lngs = coords.map((c) => c.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const position = ({ lat, lng }) => {
    const x = pad + ((lng - minLng) / (maxLng - minLng || 1)) * (width - pad * 2);
    const y = height - pad - ((lat - minLat) / (maxLat - minLat || 1)) * (height - pad * 2);
    return { x, y };
  };
  const points = coords.map((point) => {
    const { x, y } = position(point);
    return `${x},${y}`;
  }).join(" ");
  const waypoints = route.waypoints.map((point) => {
    const { x, y } = position(point);
    return `<button class="waypoint ${point.type}" type="button" style="left:${(x / width) * 100}%;top:${(y / height) * 100}%" data-waypoint="${point.id}" aria-label="${point.title}"><span>${point.day || ""}</span></button>`;
  }).join("");
  const waypointList = route.waypoints.map((point) => `<li><strong>${point.title}</strong><span>${point.description}</span></li>`).join("");
  return `<div class="map-wrap ${googleConfigured ? "google-ready" : ""}" role="group" aria-label="${route.name} route map fallback">
    <svg class="mini-map" viewBox="0 0 ${width} ${height}" aria-hidden="true">
      <defs><pattern id="grid-${route.id}" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M 28 0 L 0 0 0 28" /></pattern></defs>
      <rect width="${width}" height="${height}" rx="20" />
      <rect width="${width}" height="${height}" fill="url(#grid-${route.id})" opacity=".45" />
      <polyline points="${points}" />
    </svg>
    ${waypoints}
    <p class="map-note">${googleConfigured ? "Google Maps key is configured. Production map initialization can use this same routeTrack data source." : "Demo route preview from routeTrack. Add a restricted Google Maps key and production GPX/GeoJSON before launch."}</p>
    <ul class="map-summary">${waypointList}</ul>
  </div>`;
}

function renderRouteExplorer() {
  const route = selectedRoute();
  const metrics = metricsFor(route);
  $("#routeExplorer").innerHTML = `
    <div class="route-top"><span>Featured ride</span><strong>${route.name}</strong></div>
    <div class="route-selector" role="tablist" aria-label="Select featured route">
      ${routes.map((item) => `<button type="button" class="${item.slug === route.slug ? "selected" : ""}" data-route="${item.slug}">${item.region}</button>`).join("")}
    </div>
    <div class="explorer-tabs" role="tablist" aria-label="Explorer view">
      <button type="button" class="${state.explorerMode === "map" ? "selected" : ""}" data-mode="map">Map</button>
      <button type="button" class="${state.explorerMode === "elevation" ? "selected" : ""}" data-mode="elevation">Elevation</button>
    </div>
    <div class="explorer-visual">${state.explorerMode === "map" ? miniMapSvg(route) : elevationSvg(route)}</div>
    <div class="route-stats">
      ${metric("distance", `${metrics.distanceKm} km`)}
      ${metric("climb", `${metrics.elevationGainM.toLocaleString()} m`)}
      ${metric("highest", `${metrics.highestElevationM.toLocaleString()} m`)}
      ${metric("days", `${route.durationDays.min}-${route.durationDays.max}`)}
      ${metric("season", monthNames(route.bestMonths))}
    </div>`;
}

function renderVideoModule() {
  const route = selectedRoute();
  const target = $("#routeVideo");
  if (!target) return;
  const hasVideo = Boolean(route.video.url);
  const canAutoplay = hasVideo && state.videoLoaded && state.videoPlaying && !isReducedMotion() && !isMobileViewport();
  const label = !state.videoLoaded ? "Play route preview" : state.videoPlaying ? "Pause preview" : "Resume preview";
  const youtube = hasVideo && route.video.type === "youtube";
  target.innerHTML = `
    <div class="video-module ${state.videoLoaded ? "is-loaded" : ""} ${hasVideo ? "" : "poster-only"}" aria-label="${route.video.title}">
      <img src="${route.video.poster}" alt="" />
      ${youtube && state.videoLoaded ? `<iframe title="${route.video.title}" src="${route.video.url}${route.video.url.includes("?") ? "&" : "?"}autoplay=${state.videoPlaying ? "1" : "0"}&mute=${state.videoMuted ? "1" : "0"}" loading="lazy" allow="autoplay; encrypted-media" allowfullscreen></iframe>` : ""}
      ${hasVideo && !youtube && state.videoLoaded ? `<video ${canAutoplay ? "autoplay" : ""} ${state.videoMuted ? "muted" : ""} loop playsinline src="${route.video.url}" title="${route.video.title}"></video>` : ""}
      <div class="video-controls">
        <button type="button" data-video-play aria-label="${label}">${label}</button>
        <button type="button" data-video-mute aria-label="${state.videoMuted ? "Unmute route preview" : "Mute route preview"}" ${hasVideo ? "" : "disabled"}>${state.videoMuted ? "Unmute" : "Mute"}</button>
      </div>
      ${hasVideo ? "" : `<span class="video-fallback">Poster preview until a real route video is configured.</span>`}
    </div>`;
}

function stepSummary(step) {
  const route = selectedRoute();
  return {
    rideStyle: rideStyles[state.rideStyle].label,
    package: packageName(route),
    details: `${dateText()} · ${state.adults} adults${state.children ? `, ${state.children} children` : ""}`,
    summary: `${route.name} · ${formatMoney(estimatePrice(route))}`,
    consent: state.enquiryConsent ? "Ready for WhatsApp" : "Privacy notice required",
  }[step];
}

function plannerStep(title, key, content) {
  const open = state.plannerStep === key;
  const done = key === "rideStyle" || key === "package" || (key === "details" && (state.startDate || state.endDate || state.adults));
  return `<section class="planner-step ${open ? "open" : ""}">
    <button class="step-head" type="button" data-planner-step="${key}" aria-expanded="${open}">
      <span>${done ? "✓" : "•"} ${title}</span><strong>${stepSummary(key)}</strong>
    </button>
    <div class="step-body">${content}</div>
  </section>`;
}

function tripSheetFields(route = selectedRoute()) {
  const stats = routeMetricsSummary(route);
  return [
    ["Region", route.region],
    ["Days", stats.days],
    ["Distance", stats.distance],
    ["Cumulative climb", stats.climb],
    ["Highest elevation", stats.highest],
    ["Best season", stats.season],
    ["Ride Style", rideStyles[state.rideStyle].label],
    ["Package", packageName(route)],
    ["Dates", dateText()],
    ["Travellers", `${state.adults} adults${state.children ? `, ${state.children} children` : ""}`],
    ["Bike rental", state.bikeRental === "yes" ? "Yes" : "No"],
    ["Estimated price", formatMoney(estimatePrice(route))],
  ];
}

function tripSheetPreview(route = selectedRoute(), { large = false, collapsible = true } = {}) {
  const stats = routeMetricsSummary(route);
  const gallery = [route.heroImage, ...(route.gallery || [])].filter(Boolean).slice(0, 4);
  const body = `
    <article class="trip-sheet ${large ? "large" : ""}">
      <div class="trip-sheet-cover">
        <img src="${route.heroImage}" alt="${route.name} trip preview" loading="lazy" />
        <div>
          <span>YoWhereTravel</span>
          <h3>${route.name}</h3>
          <p>${route.region} · ${stats.days} · ${stats.distance} · ${stats.climb}</p>
        </div>
      </div>
      <dl class="trip-sheet-grid">${tripSheetFields(route).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      <div class="trip-thumbs">${gallery.map((image, index) => `<img src="${image}" alt="${route.name} preview ${index + 1}" loading="lazy" />`).join("")}</div>
      <div class="trip-sheet-actions">
        <button type="button" data-open-trip-sheet>Preview trip sheet</button>
        <button type="button" data-download-pdf>Download PDF</button>
        <button class="primary" type="button" data-open-consent>Send this plan to WhatsApp</button>
      </div>
    </article>`;
  if (!collapsible) return body;
  return `<details class="trip-sheet-shell" ${isMobileViewport() ? "" : "open"}>
    <summary>Live Trip Sheet Preview</summary>
    ${body}
  </details>`;
}

function tripSheetIdeaRows(route = selectedRoute()) {
  return [
    ["Ride style", rideStyles[state.rideStyle].label],
    ["Package", packageName(route)],
    ["Travel dates", tripDateText()],
    ["Travellers", travellerText()],
    ["Bike rental", state.bikeRental === "yes" ? "Yes" : "No"],
  ];
}

function tripSheetStatusText() {
  const ready = Boolean(state.startDate || state.endDate);
  return {
    idle: ready ? "Your trip sheet is ready." : "Select your travel dates to create a personalised trip sheet.",
    preparing: "Preparing your trip sheet...",
    downloaded: "Trip sheet downloaded.",
    failed: "We couldn't create the PDF. Your selections are still saved. Please try again.",
  }[state.pdfStatus] || "";
}

function tripSheetPreviewV2(route = selectedRoute(), { large = false, collapsible = true } = {}) {
  const stats = routeMetricsSummary(route);
  const gallery = [route.heroImage, ...(route.gallery || [])].filter(Boolean).slice(0, 4);
  const pdfReady = Boolean(state.startDate || state.endDate);
  const body = `
    <article class="trip-sheet magazine ${large ? "large" : ""}">
      <div class="trip-sheet-cover">
        <img src="${route.heroImage}" alt="${route.name} trip preview" loading="lazy" />
        <div>
          <span>YOWHERETRAVEL</span>
          <small>PRIVATE CHINA CYCLING JOURNEY</small>
          <h3>${route.name}</h3>
          <p>${route.shortDescription}</p>
        </div>
      </div>
      <div class="trip-stat-line" aria-label="Core route data">
        <span><strong>${stats.days}</strong> days</span>
        <span><strong>${stats.distance}</strong> distance</span>
        <span><strong>${stats.climb}</strong> climbing</span>
        <span><strong>${stats.highest}</strong> highest</span>
      </div>
      <section class="trip-idea">
        <h4>Your route idea</h4>
        <dl>${tripSheetIdeaRows(route).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      </section>
      <section class="trip-price">
        <span>Estimated from</span>
        <strong>${formatMoney(estimatePerPerson(route))} per person</strong>
        <p>Final quotation depends on confirmed dates, hotel availability and final trip arrangements.</p>
      </section>
      <div class="trip-thumbs collage">
        ${gallery.map((image, index) => `<figure><img src="${image}" alt="${["Coastal ride", "Local food", "Beach hotel or route map", "Journey detail"][index] || `${route.name} preview`}" loading="lazy" /><figcaption>${["Coastal ride", "Local food", "Beach hotel / route map", "Journey detail"][index] || "Trip view"}</figcaption></figure>`).join("")}
      </div>
      <p class="trip-pdf-status" data-pdf-status>${tripSheetStatusText()}</p>
      <div class="trip-sheet-actions">
        <button class="preview-cta" type="button" data-open-trip-sheet>Preview trip sheet</button>
        <button class="download-cta" type="button" data-download-pdf ${pdfReady ? "" : "disabled"}>Download PDF</button>
        <button class="primary whatsapp-cta" type="button" data-open-consent>Send this plan to WhatsApp</button>
      </div>
    </article>`;
  if (!collapsible) return body;
  return `<details class="trip-sheet-shell" ${isMobileViewport() ? "" : "open"}>
    <summary>Live Trip Sheet Preview</summary>
    ${body}
  </details>`;
}

function tripSheetPreviewV3(route = selectedRoute(), { large = false, collapsible = true } = {}) {
  const stats = routeMetricsSummary(route);
  const pdfReady = Boolean(state.startDate || state.endDate);
  const miniDays = route.itinerary.slice(0, 4).map((day) => `<li><span>Day ${day.day}</span><strong>${day.title}</strong></li>`).join("");
  const body = `
    <article class="trip-sheet text-sheet ${large ? "large" : ""}">
      <header class="text-sheet-head">
        <span>YOWHERETRAVEL</span>
        <small>YOUR TRIP SHEET</small>
        <h3>${route.name}</h3>
        <p>${route.region}</p>
      </header>
      <p class="text-sheet-route">${stats.days} · ${stats.distance} · ${stats.climb} climbing</p>
      <section class="text-sheet-idea">
        <dl>${tripSheetIdeaRows(route).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      </section>
      <section class="text-sheet-price">
        <span>${priceText(route, { perPerson: true }) === "Price on request" ? "Price" : "Estimated price"}</span>
        <strong>${priceText(route, { perPerson: true })}</strong>
        <p>Final quotation depends on confirmed dates, hotel availability and final trip arrangements.</p>
      </section>
      <section class="mini-itinerary">
        <h4>Mini itinerary</h4>
        <ul>${miniDays}</ul>
      </section>
      <p class="trip-pdf-status" data-pdf-status>${tripSheetStatusText()}</p>
      <div class="trip-sheet-actions">
        <button class="preview-cta" type="button" data-open-trip-sheet>Preview full itinerary</button>
        <button class="download-cta" type="button" data-download-pdf ${pdfReady ? "" : "disabled"}>Download PDF</button>
        <button class="primary whatsapp-cta" type="button" data-open-consent>Send to WhatsApp</button>
      </div>
    </article>`;
  if (!collapsible) return body;
  return `<details class="trip-sheet-shell text-only" ${isMobileViewport() ? "" : "open"}>
    <summary>Live Trip Sheet Preview</summary>
    ${body}
  </details>`;
}

function renderTripPlanner() {
  const route = selectedRoute();
  $("#tripPlanner").innerHTML = `
    <div class="planner-layout">
      <div class="planner-flow">
        ${plannerStep("Ride Style", "rideStyle", selectionButtons("rideStyle", rideStyles, state.rideStyle))}
        ${plannerStep("Support Package", "package", packageCardsV4(route))}
        ${plannerStep("Travel Details", "details", travelDetails())}
        ${plannerStep("Planning Summary", "summary", summaryPanel(route, true))}
        ${plannerStep("Consent and Contact", "consent", `<p>Please confirm the privacy notice before continuing to WhatsApp.</p><button class="primary" type="button" data-open-consent>Open consent form</button>`)}
      </div>
      <aside class="planner-preview" aria-label="Live Trip Sheet Preview">${tripSheetPreviewV3(route)}</aside>
    </div>`;
}

function selectionButtons(key, options, selected) {
  return `<div class="selection-cards">${Object.entries(options).map(([id, option]) => `
    <button type="button" class="${selected === id ? "selected" : ""}" data-select="${key}" data-value="${id}">
      <strong>${option.label}</strong><span>${option.description}</span>
    </button>`).join("")}</div>`;
}

function packageCards(route) {
  return `<div class="selection-cards packages">${route.packages.map((pkg) => {
    const selected = normalizePackageId(state.packageId) === pkg.id;
    return `<button type="button" class="package-card ${selected ? "selected" : ""}" data-select="packageId" data-value="${pkg.id}">
      <strong>${pkg.name}</strong>${pkg.id === "supported-private" ? `<em> Private support</em>` : ""}
      <span>${packagePriceText(pkg)}</span>
      <small>${pkg.bestFor}</small>
      <ul>${pkg.details.map((item) => `<li>${item}</li>`).join("")}</ul>
      <b>${selected ? "Selected ✓" : "Select package"}</b>
    </button>`;
  }).join("")}</div>`;
}

function packageCardsV2(route) {
  return `<div class="selection-cards packages">${route.packages.map((pkg) => {
    const selected = normalizePackageId(state.packageId) === pkg.id;
    return `<button type="button" class="package-card ${selected ? "selected" : ""}" data-select="packageId" data-value="${pkg.id}">
      <strong>${pkg.name}</strong>${pkg.id === "supported-private" ? `<em>Private support</em>` : ""}
      <span>${packagePriceText(pkg)}</span>
      <small>${pkg.bestFor}</small>
      ${selected ? `<ul>${pkg.details.map((item) => `<li>${item}</li>`).join("")}</ul>` : ""}
      <b>${selected ? "Selected ✓" : "Select package"}</b>
    </button>`;
  }).join("")}</div>`;
}

function packageCardsV3(route) {
  return `<div class="selection-cards packages">${route.packages.map((pkg) => {
    const selected = normalizePackageId(state.packageId) === pkg.id;
    return `<button type="button" class="package-card ${selected ? "selected" : ""}" data-select="packageId" data-value="${pkg.id}">
      <strong>${pkg.name}</strong>${pkg.id === "supported-private" ? `<em> Private support</em>` : ""}
      <span>${packagePriceText(pkg)}</span>
      <small>${pkg.bestFor}</small>
      ${selected ? `<ul>${pkg.details.map((item) => `<li>${item}</li>`).join("")}</ul>` : ""}
      <b>${selected ? "Selected ✓" : "Select package"}</b>
    </button>`;
  }).join("")}</div>`;
}

function packageCardsV4(route) {
  return `<div class="selection-cards packages">${route.packages.map((pkg) => {
    const selected = normalizePackageId(state.packageId) === pkg.id;
    return `<button type="button" class="package-card ${selected ? "selected" : ""}" data-select="packageId" data-value="${pkg.id}">
      <strong>${pkg.name}</strong>${pkg.id === "supported-private" ? `<em> Private support</em>` : ""}
      <span>${packagePriceText(pkg)}</span>
      <small>${pkg.bestFor}</small>
      <ul>${pkg.details.map((item) => `<li>${item}</li>`).join("")}</ul>
      <b>${selected ? "Selected ✓" : "Select package"}</b>
    </button>`;
  }).join("")}</div>`;
}

function travelDetails() {
  return `<div class="travel-details">
    <div class="two">
      <label>Start date<input type="date" value="${state.startDate}" data-field="startDate" /></label>
      <label>End date<input type="date" value="${state.endDate}" data-field="endDate" /></label>
    </div>
    <div class="stepper-grid">${stepper("Adults", "adults", state.adults)}${stepper("Children", "children", state.children)}</div>
    <div class="segmented" role="group" aria-label="Bike rental required">
      ${["yes", "no"].map((value) => `<button type="button" class="${state.bikeRental === value ? "selected" : ""}" data-bike="${value}">Bike rental: ${value === "yes" ? "Yes" : "No"}</button>`).join("")}
    </div>
    <label>Optional notes<textarea data-field="notes" placeholder="Hotel style, family needs, riding experience...">${state.notes}</textarea></label>
  </div>`;
}

function stepper(label, field, value) {
  return `<div class="stepper"><span>${label}</span><button type="button" data-step="${field}" data-delta="-1" aria-label="Decrease ${label}">-</button><strong>${value}</strong><button type="button" data-step="${field}" data-delta="1" aria-label="Increase ${label}">+</button></div>`;
}

function summaryPanel(route = selectedRoute(), withActions = false) {
  return `<div class="compact-summary">
    <dl>${summaryRows(route).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <p>Final quotation depends on dates, hotel level and group size.</p>
    ${withActions ? `<div class="summary-actions"><button type="button" data-planner-step="details">Edit</button><button type="button" data-reset-request>Reset</button><button class="primary" type="button" data-open-consent>Plan on WhatsApp</button></div>` : ""}
  </div>`;
}

function recommendedRoutes() {
  const rank = { leisure: 0, active: 1, performance: 2 };
  return [...routes].sort((a, b) => Math.abs(rank[a.difficulty] - rank[state.rideStyle]) - Math.abs(rank[b.difficulty] - rank[state.rideStyle]) || estimatePrice(a) - estimatePrice(b));
}

function renderJourneyBento() {
  const hasExpanded = Boolean(state.expandedSlug);
  $("#journeyBento").innerHTML = `<div class="journey-grid standard ${hasExpanded ? "has-expanded" : ""}">
    ${recommendedRoutes().map((route) => journeyCardV3(route, hasExpanded && route.slug === state.expandedSlug)).join("")}
  </div>`;
}

function journeyCard(route, expanded) {
  const metrics = metricsFor(route);
  return `<article class="journey ${route.id} ${expanded ? "expanded" : ""}" tabindex="0" role="button" data-open-modal="${route.slug}" data-card="${route.slug}">
    <div class="journey-media"><img src="${route.heroImage}" alt="${route.name} destination preview" loading="lazy" /></div>
    <div class="journey-content">
      <div class="journey-main"><span>${route.durationDays.min}-${route.durationDays.max} days · ${metrics.distanceKm} km · ${metrics.elevationGainM.toLocaleString()} m</span><h3>${route.name}</h3><p>${route.shortDescription}</p><small>Explore journey →</small></div>
      ${expanded ? expandedContent(route) : ""}
    </div>
    <footer class="journey-footer">
      <div class="journey-price"><span>From ${formatMoney(estimatePrice(route))} per person</span><small>Based on the selected package and travellers.</small></div>
      <button type="button" data-open-consent data-stop-card>Plan on WhatsApp</button>
    </footer>
  </article>`;
}

function expandedContent(route) {
  const metrics = metricsFor(route);
  return `<div class="quick-facts">
    <div><span>Route</span><strong>${metrics.distanceKm} km · ${metrics.elevationGainM.toLocaleString()} m · ${route.durationDays.min}-${route.durationDays.max} days</strong></div>
    <div><span>Experience</span><strong>${route.highlights.slice(0, 2).join(" · ")}</strong></div>
    <div><span>Support</span><strong>Guide · Vehicle · Luggage transfer · Accommodation</strong></div>
    <div><span>Best season</span><strong>${monthNames(route.bestMonths)}</strong></div>
  </div>`;
}

function journeyCardV2(route, expanded) {
  const stats = routeMetricsSummary(route);
  return `<article class="journey ${route.id} ${expanded ? "expanded" : ""}" tabindex="0" role="button" data-open-modal="${route.slug}" data-card="${route.slug}">
    <div class="journey-media"><img src="${route.heroImage}" alt="${route.name} destination preview" loading="lazy" /></div>
    <div class="journey-content">
      <div class="journey-main">
        <span>${stats.days} · ${stats.distance} · ${stats.climb} climb</span>
        <h3>${route.name}</h3>
        <p>${route.shortDescription}</p>
        <small>Highest ${stats.highest} · Best ${stats.season}</small>
      </div>
      ${expanded ? expandedContentV2(route) : ""}
    </div>
    <footer class="journey-footer">
      <div class="journey-price"><span>From ${formatMoney(estimatePrice(route))} per person</span><small>Based on the selected package and travellers.</small></div>
      <button type="button" data-open-consent data-stop-card>Plan on WhatsApp</button>
    </footer>
  </article>`;
}

function expandedContentV2(route) {
  const stats = routeMetricsSummary(route);
  return `<div class="quick-facts">
    <div><span>Route</span><strong>${stats.distance} · ${stats.climb} climb · ${stats.days}</strong></div>
    <div><span>Highest</span><strong>${stats.highest}</strong></div>
    <div><span>Experience</span><strong>${route.highlights.slice(0, 2).join(" · ")}</strong></div>
    <div><span>Support</span><strong>Guide · Vehicle · Luggage transfer · Accommodation</strong></div>
    <div><span>Best season</span><strong>${stats.season}</strong></div>
  </div>`;
}

function journeyCardV3(route) {
  const stats = routeMetricsSummary(route);
  const climbValue = Number.parseInt(stats.climb, 10);
  const rideDays = route.itinerary.filter((day) => day.distanceKm).length || Math.max(1, route.durationDays.min - 1);
  const cardFacts = [
    ["Duration", stats.days],
    ["Ride days", rideDays],
    ["Distance", stats.distance],
    ...(climbValue > 0 ? [["Climbing", stats.climb]] : []),
  ];
  return `<article class="journey standard-card ${route.id}" tabindex="0" role="button" data-open-modal="${route.slug}" data-card="${route.slug}">
    <div class="journey-media"><img src="${route.heroImage}" alt="${route.name} destination preview" loading="lazy" /></div>
    <div class="journey-content">
      <div class="journey-main">
        <span>${route.region}</span>
        <h3>${route.name}</h3>
        <p>${route.shortDescription}</p>
        <dl class="journey-card-facts">${cardFacts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
      </div>
    </div>
    <footer class="journey-footer">
      <div class="journey-price"><span>${priceText(route, { perPerson: true })}</span><small>Final quotation after dates are confirmed.</small></div>
      <div class="journey-actions">
        <button class="btn-secondary" type="button" data-open-modal="${route.slug}" data-stop-card>View itinerary</button>
        <button class="primary btn-primary" type="button" data-open-consent data-stop-card>Plan this ride</button>
      </div>
    </footer>
  </article>`;
}

function renderStickyRouteStory() {
  const target = $("#stickyRouteStory");
  if (!target) return;
  const route = selectedRoute();
  const days = route.itinerary.map((day, index) => {
    const image = day.image || route.gallery[index % route.gallery.length] || route.heroImage;
    return `<article class="story-day ${index === 0 ? "active" : ""}">
      <span>Day ${day.day}</span>
      <h3>${day.title}</h3>
      <p>${day.location}${day.distanceKm ? ` · ${day.distanceKm} km` : ""}${day.elevationGainM ? ` · ${day.elevationGainM} m` : ""}</p>
      <p>${day.description}</p>
      <img src="${image}" alt="${day.title}" loading="lazy" />
    </article>`;
  }).join("");
  target.innerHTML = `<div class="story-layout">
    <figure class="story-media"><img src="${route.heroImage}" alt="${route.name} route story" loading="lazy" /><figcaption>${route.name} · ${route.region}</figcaption></figure>
    <div class="story-days">${days}</div>
  </div>`;
}

function renderFAQSection() {
  const target = $("#faqList");
  if (!target) return;
  target.innerHTML = faqs.map((faq) => `<details class="faq-item" data-faq="${faq.id}"><summary>${faq.q}</summary><p>${faq.a}</p></details>`).join("");
}

function renderSignatureCarousel() {
  const target = $("#stickyRouteStory");
  if (!target) return;
  const route = routes[signatureIndex] || selectedRoute();
  const stats = routeMetricsSummary(route);
  const days = route.itinerary.slice(0, 2).map((day, index) => {
    const image = day.image || route.gallery[index % route.gallery.length] || route.heroImage;
    return `<article class="story-day ${index === 0 ? "active" : ""}" style="--delay:${index * 90}ms">
      <span>Day ${day.day}</span>
      <h3>${day.title}</h3>
      <p>${day.location}${day.distanceKm ? ` · ${day.distanceKm} km` : ""}${day.elevationGainM ? ` · ${day.elevationGainM} m` : ""}</p>
      <p>${day.description}</p>
      <img src="${image}" alt="${day.title}" loading="lazy" />
    </article>`;
  }).join("");
  target.innerHTML = `<div class="signature-carousel" tabindex="0" aria-roledescription="carousel" aria-label="Signature Journey Carousel" data-signature-carousel>
    <figure class="story-media"><img src="${route.heroImage}" alt="${route.name} route story" loading="lazy" /><figcaption>${route.region} · ${route.name}</figcaption></figure>
    <div class="story-panel">
      <div class="story-copy" aria-live="polite">
        <span>Signature Journey</span>
        <h3>${route.name}</h3>
        <p>${route.longDescription}</p>
      </div>
      <div class="story-metrics">
        ${metric("days", stats.days)}
        ${metric("distance", stats.distance)}
        ${metric("climb", stats.climb)}
        ${metric("highest", stats.highest)}
        ${metric("best season", stats.season)}
      </div>
      <div class="story-days">${days}</div>
      <div class="story-actions">
        <button class="primary" type="button" data-carousel-route="${route.slug}">Plan this route</button>
        <button type="button" data-open-modal="${route.slug}">View journey detail</button>
      </div>
      <div class="carousel-indicators">${routes.map((item, index) => `<button type="button" class="${index === signatureIndex ? "selected" : ""}" data-carousel-index="${index}" aria-label="Show ${item.name}"></button>`).join("")}</div>
      <div class="carousel-progress" aria-hidden="true"><span></span></div>
    </div>
  </div>`;
}

function renderSignatureCarouselV3() {
  const target = $("#stickyRouteStory");
  if (!target) return;
  const route = routes[signatureIndex] || selectedRoute();
  const stats = routeMetricsSummary(route);
  const days = route.itinerary.slice(0, 2).map((day) => `<article class="story-day compact">
    <span>Day ${day.day}</span>
    <h3>${day.title}</h3>
    <p>${day.distanceKm ? `${day.distanceKm} km · ` : ""}${day.elevationGainM ? `${day.elevationGainM} m climbing · ` : ""}${day.description}</p>
  </article>`).join("");
  target.innerHTML = `<div class="signature-carousel compact" tabindex="0" aria-roledescription="carousel" aria-label="Signature Journey Carousel" data-signature-carousel>
    <figure class="story-media"><img src="${route.heroImage}" alt="${route.name} route story" loading="lazy" /><figcaption>${route.region}</figcaption></figure>
    <div class="story-panel">
      <div class="story-copy" aria-live="polite">
        <span>${route.region}</span>
        <h3>${route.name}</h3>
        <p>${route.shortDescription}</p>
      </div>
      <div class="story-metrics compact">
        ${metric("duration", stats.days)}
        ${metric("distance", stats.distance)}
        ${metric("climbing", stats.climb)}
        ${metric("difficulty", difficultyLabel(route.difficulty))}
        ${route.bestMonths?.length ? metric("best season", stats.season) : ""}
      </div>
      <div class="story-days compact-days">${days}</div>
      <div class="story-actions">
        <button type="button" data-open-modal="${route.slug}">Explore journey</button>
        <button class="primary" type="button" data-carousel-route="${route.slug}">Plan this ride</button>
      </div>
      <div class="carousel-indicators">${routes.map((item, index) => `<button type="button" class="${index === signatureIndex ? "selected" : ""}" data-carousel-index="${index}" aria-label="Show ${item.name}"></button>`).join("")}</div>
      <div class="carousel-progress" aria-hidden="true"><span></span></div>
    </div>
  </div>`;
}

function showSignature(index, { user = false } = {}) {
  signatureIndex = (index + routes.length) % routes.length;
  signatureStartedAt = Date.now();
  renderSignatureCarouselV3();
  if (user) restartSignatureTimer();
}

function nextSignature(user = false) {
  showSignature(signatureIndex + 1, { user });
}

function previousSignature() {
  showSignature(signatureIndex - 1, { user: true });
}

function restartSignatureTimer() {
  window.clearInterval(signatureTimer);
  signatureTimer = null;
  if (isReducedMotion() || signaturePaused || document.hidden) return;
  signatureStartedAt = Date.now();
  signatureTimer = window.setInterval(() => nextSignature(false), SIGNATURE_CAROUSEL_INTERVAL_MS);
}

function renderEnquirySummary() {
  const target = $("#enquirySummary");
  if (!target) return;
  target.innerHTML = summaryPanel(selectedRoute(), true);
}

function renderStickyContact() {
  const route = selectedRoute();
  $("#stickyContact").innerHTML = `<div><span>${priceText(route)}</span><strong>${route.name}</strong></div><button class="primary" type="button" data-open-consent>Plan this ride</button>`;
}

function renderMobileSummary() {
  $("#mobileSummary").innerHTML = `<div><strong>${priceText()}</strong><span>${selectedRoute().name}</span></div><button type="button" data-open-summary>Review</button>`;
}

function renderJourneyModal() {
  const root = $("#modalRoot");
  if (!state.modalSlug) return;
  const route = getRouteBySlug(state.modalSlug);
  const metrics = metricsFor(route);
  const routeFaqs = route.faqIds.map((id) => faqs.find((faq) => faq.id === id)).filter(Boolean);
  root.insertAdjacentHTML("beforeend", `<div class="modal-backdrop" data-modal-backdrop>
    <section class="journey-modal compact" role="dialog" aria-modal="true" aria-labelledby="modalTitle" aria-describedby="modalDesc" tabindex="-1">
      <button class="modal-close" type="button" data-close-journey aria-label="Close journey detail">&times;</button>
      <nav class="modal-tabs" aria-label="Journey detail sections">${["overview", "itinerary", "packages", "included", "faq"].map((tab) => `<button type="button" class="${state.modalTab === tab ? "selected" : ""}" data-modal-tab="${tab}">${tab[0].toUpperCase()}${tab.slice(1)}</button>`).join("")}</nav>
      <header class="modal-hero">
        <div><span class="eyebrow">${route.region}</span><h2 id="modalTitle">${route.name}</h2><p id="modalDesc">${route.longDescription}</p></div>
        <img src="${route.gallery[0]}" alt="${route.name} route image" />
      </header>
      <div class="modal-metrics">${metric("days", `${route.durationDays.min}-${route.durationDays.max}`)}${metric("distance", `${metrics.distanceKm} km`)}${metric("climb", `${metrics.elevationGainM.toLocaleString()} m`)}${metric("difficulty", difficultyLabel(route.difficulty))}</div>
      <section class="tab-panel ${state.modalTab === "overview" ? "active" : ""}" id="overview">
        <div class="explorer-tabs"><button type="button" class="${state.modalMode === "map" ? "selected" : ""}" data-modal-mode="map">Map</button><button type="button" class="${state.modalMode === "elevation" ? "selected" : ""}" data-modal-mode="elevation">Elevation</button></div>
        ${state.modalMode === "map" ? miniMapSvg(route) : elevationSvg(route)}
      </section>
      <section class="tab-panel ${state.modalTab === "itinerary" ? "active" : ""}" id="itinerary">
        <div class="accordion">${route.itinerary.map((day, i) => `<details ${i === 0 ? "open" : ""}><summary>Day ${day.day} · ${day.title}<span>${day.location}${day.distanceKm ? ` · ${day.distanceKm} km` : ""}${day.elevationGainM ? ` · ${day.elevationGainM} m` : ""}</span></summary><p>${day.description}</p><ul>${day.meals ? `<li>Meals: ${day.meals.join(", ")}</li>` : ""}${day.accommodation ? `<li>Accommodation: ${day.accommodation}</li>` : ""}</ul></details>`).join("")}</div>
      </section>
      <section class="tab-panel ${state.modalTab === "packages" ? "active" : ""}" id="packages">${packageComparisonV3(route)}</section>
      <section class="tab-panel ${state.modalTab === "included" ? "active" : ""}" id="included"><div class="included-grid"><div><h3>Included</h3><ul>${route.included.map((x) => `<li>${x}</li>`).join("")}</ul></div><div><h3>Not included</h3><ul>${route.excluded.map((x) => `<li>${x}</li>`).join("")}</ul></div></div></section>
      <section class="tab-panel ${state.modalTab === "faq" ? "active" : ""}" id="faq">${routeFaqs.map((faq) => `<details class="faq-item"><summary>${faq.q}</summary><p>${faq.a}</p></details>`).join("")}</section>
      <footer class="modal-sticky"><div><span>From</span><strong>${formatMoney(estimatePrice(route))} per person</strong></div><button class="primary" type="button" data-open-consent>Plan this ride</button></footer>
    </section>
  </div>`);
  $(".journey-modal").focus();
}

function renderJourneyModalV3() {
  const root = $("#modalRoot");
  if (!state.modalSlug) return;
  const route = getRouteBySlug(state.modalSlug);
  const stats = routeMetricsSummary(route);
  const routeFaqs = route.faqIds.map((id) => faqs.find((faq) => faq.id === id)).filter(Boolean);
  const overviewStats = [
    ["Days", stats.days],
    ["Distance", stats.distance],
    Number.parseInt(stats.climb, 10) > 0 ? ["Climbing", stats.climb] : ["Support", packageName(route)],
    ["Difficulty", difficultyLabel(route.difficulty)],
  ];
  root.insertAdjacentHTML("beforeend", `<div class="modal-backdrop" data-modal-backdrop>
    <section class="journey-modal compact" role="dialog" aria-modal="true" aria-labelledby="modalTitle" aria-describedby="modalDesc" tabindex="-1">
      <button class="modal-close" type="button" data-close-journey aria-label="Close journey detail">&times;</button>
      <nav class="modal-tabs" aria-label="Journey detail sections">${["overview", "itinerary", "packages", "included", "faq"].map((tab) => `<button type="button" class="${state.modalTab === tab ? "selected" : ""}" data-modal-tab="${tab}">${tab[0].toUpperCase()}${tab.slice(1)}</button>`).join("")}</nav>
      <section class="tab-panel ${state.modalTab === "overview" ? "active" : ""}" id="overview">
        <div class="modal-overview-clean">
          <div>
            <span class="eyebrow">${route.region}</span>
            <h2 id="modalTitle">${route.name}</h2>
            <p id="modalDesc">${route.shortDescription}</p>
          </div>
          <img src="${route.heroImage}" alt="${route.name} route image" />
        </div>
        <div class="modal-metrics clean">${overviewStats.map(([label, value]) => metric(label, value)).join("")}</div>
        <section class="modal-highlights">
          <h3>Journey highlights</h3>
          <ul>${route.highlights.slice(0, 4).map((item) => `<li>${item}</li>`).join("")}</ul>
        </section>
        <div class="modal-overview-actions">
          <button type="button" data-modal-tab="itinerary">View itinerary</button>
          <button class="primary" type="button" data-open-consent>Plan this ride</button>
        </div>
      </section>
      <section class="tab-panel ${state.modalTab === "itinerary" ? "active" : ""}" id="itinerary">
        <div class="accordion">${route.itinerary.map((day, i) => `<details ${i === 0 ? "open" : ""}><summary>Day ${day.day} · ${day.title}<span>${day.location}${day.distanceKm ? ` · ${day.distanceKm} km` : ""}${day.elevationGainM ? ` · ${day.elevationGainM} m` : ""}</span></summary><p>${day.description}</p><ul>${day.meals ? `<li>Meals: ${day.meals.join(", ")}</li>` : ""}${day.accommodation ? `<li>Accommodation: ${day.accommodation}</li>` : ""}</ul></details>`).join("")}</div>
      </section>
      <section class="tab-panel ${state.modalTab === "packages" ? "active" : ""}" id="packages">${packageComparisonV2(route)}</section>
      <section class="tab-panel ${state.modalTab === "included" ? "active" : ""}" id="included"><div class="included-grid"><div><h3>Included</h3><ul>${route.included.map((x) => `<li>${x}</li>`).join("")}</ul></div><div><h3>Not included</h3><ul>${route.excluded.map((x) => `<li>${x}</li>`).join("")}</ul></div></div></section>
      <section class="tab-panel ${state.modalTab === "faq" ? "active" : ""}" id="faq">${routeFaqs.map((faq) => `<details class="faq-item"><summary>${faq.q}</summary><p>${faq.a}</p></details>`).join("")}</section>
      <footer class="modal-sticky"><div><span>From</span><strong>${priceText(route, { perPerson: true })}</strong></div><button class="primary" type="button" data-open-consent>Plan this ride</button></footer>
    </section>
  </div>`);
  $(".journey-modal").focus({ preventScroll: true });
}

function packageComparison(route) {
  return `<div class="package-comparison compact-packages">${route.packages.map((pkg) => {
    const selected = normalizePackageId(state.packageId) === pkg.id;
    return `<article class="${selected ? "selected" : ""}">
      <div class="package-card__content"><h4>${pkg.name}</h4><p>${pkg.bestFor}</p></div>
      <div class="package-details"><p>${pkg.description}</p><ul>${pkg.details.map((item) => `<li>${item}</li>`).join("")}</ul></div>
      <footer class="package-card__footer"><div><strong>From ${formatMoney(pkg.priceFromSgd)} per person</strong><small>Based on package base price.</small></div><button type="button" data-select-package="${pkg.id}">${selected ? "Selected ✓" : "Select package"}</button></footer>
    </article>`;
  }).join("")}</div>`;
}

function packageComparisonV2(route) {
  return `<div class="package-comparison compact-packages">${route.packages.map((pkg) => {
    const selected = normalizePackageId(state.packageId) === pkg.id;
    return `<article class="${selected ? "selected" : ""}">
      <div class="package-card__content"><h4>${pkg.name}</h4><p>${pkg.bestFor}</p></div>
      <div class="package-details"><p>${pkg.description}</p><ul>${pkg.details.map((item) => `<li>${item}</li>`).join("")}</ul></div>
      <footer class="package-card__footer"><div><strong>From ${formatMoney(pkg.priceFromSgd)} per person</strong><small>Based on package base price.</small></div><button type="button" data-select-package="${pkg.id}">${selected ? "Selected ✓" : "Select package"}</button></footer>
    </article>`;
  }).join("")}</div>`;
}

function packageComparisonV3(route) {
  return `<div class="package-comparison compact-packages two-packages">${route.packages.map((pkg) => {
    const selected = normalizePackageId(state.packageId) === pkg.id;
    return `<article class="${selected ? "selected" : ""}">
      <div class="package-card__content"><h4>${pkg.name}</h4><p>${pkg.bestFor}</p></div>
      <div class="package-details"><p>${pkg.description}</p><ul>${pkg.details.map((item) => `<li>${item}</li>`).join("")}</ul></div>
      <footer class="package-card__footer">
        <div><strong>${packagePriceText(pkg)}</strong><small>${pkg.id === "supported-private" ? "Final quote after guide, vehicle and hotel level are confirmed." : "Based on package base price."}</small></div>
        <button type="button" data-select-package="${pkg.id}">${selected ? "Selected ✓" : "Select package"}</button>
      </footer>
    </article>`;
  }).join("")}</div>`;
}

function renderConsentModal() {
  if (!state.consentOpen) return;
  const route = selectedRoute();
  $("#modalRoot").insertAdjacentHTML("beforeend", `<div class="modal-backdrop" data-consent-backdrop>
    <section class="consent-modal" role="dialog" aria-modal="true" aria-labelledby="consentTitle" aria-describedby="consentDesc" tabindex="-1">
      <button class="modal-close" type="button" data-close-consent aria-label="Close contact consent">&times;</button>
      <h2 id="consentTitle">Your route enquiry</h2>
      <p id="consentDesc">Please confirm the privacy notice before continuing.</p>
      ${summaryPanel(route)}
      <form class="consent-form">
        <label>Name<input value="${state.enquiryName}" data-field="enquiryName" placeholder="Your name" /></label>
        <label>WhatsApp number<input value="${state.enquiryPhone}" data-field="enquiryPhone" placeholder="+65 / +60 ..." /></label>
        <label>Email optional<input value="${state.enquiryEmail}" data-field="enquiryEmail" placeholder="you@example.com" /></label>
        <label class="wide">Optional message<textarea data-field="enquiryMessage" placeholder="Tell us your preferred month, hotel style or riding experience.">${state.enquiryMessage}</textarea></label>
        <label class="consent wide"><input type="checkbox" data-check="enquiryConsent" ${state.enquiryConsent ? "checked" : ""} /> <span>I agree that YoWhereTravel may use the information above to respond to this travel enquiry.</span></label>
        <label class="consent wide"><input type="checkbox" data-check="marketingConsent" ${state.marketingConsent ? "checked" : ""} /> <span>I would also like to receive future travel updates and route offers.</span></label>
        <button type="button" class="text-link wide" data-open-privacy>View Privacy Notice</button>
        <a class="primary wide-cta ${state.enquiryConsent ? "" : "disabled"}" ${state.enquiryConsent ? `href="${whatsappUrl(route)}" target="_blank" rel="noreferrer" data-whatsapp-final` : `aria-disabled="true"`}>Continue to WhatsApp</a>
      </form>
    </section>
  </div>`);
  $(".consent-modal").focus({ preventScroll: true });
}

function renderPrivacyModal() {
  if (!state.privacyOpen) return;
  $("#modalRoot").insertAdjacentHTML("beforeend", `<div class="modal-backdrop" data-privacy-backdrop>
    <section class="privacy-modal" role="dialog" aria-modal="true" aria-labelledby="privacyTitle" aria-describedby="privacyDesc" tabindex="-1">
      <button class="modal-close" type="button" data-close-privacy aria-label="Close privacy notice">&times;</button>
      <h2 id="privacyTitle">Privacy Notice</h2>
      <p id="privacyDesc">Draft for product interaction. Final PDPA wording requires legal review.</p>
      <p>We use your enquiry details to reply about the selected YoWhereTravel route. Future travel updates are sent only if you separately opt in. We do not record permanent personal data in this static demo.</p>
    </section>
  </div>`);
  $(".privacy-modal").focus({ preventScroll: true });
}

function renderTripSheetModal() {
  if (!state.tripSheetOpen) return;
  const route = selectedRoute();
  $("#modalRoot").insertAdjacentHTML("beforeend", `<div class="modal-backdrop" data-trip-sheet-backdrop>
    <section class="trip-sheet-modal" role="dialog" aria-modal="true" aria-labelledby="tripSheetTitle" tabindex="-1">
      <button class="modal-close" type="button" data-close-trip-sheet aria-label="Close trip sheet preview">&times;</button>
      <h2 id="tripSheetTitle">Trip Sheet Preview</h2>
      ${tripSheetPreviewV3(route, { large: true, collapsible: false })}
    </section>
  </div>`);
  $(".trip-sheet-modal").focus({ preventScroll: true });
}

function pdfEscape(text) {
  return String(text).replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, " ");
}

function pdfLine(stream, x, y, size, text, color = "18 47 44") {
  stream.push(`BT /F1 ${size} Tf ${color} rg ${x} ${y} Td (${pdfEscape(text)}) Tj ET`);
}

function downloadTripSheetPdf() {
  const route = selectedRoute();
  const stats = routeMetricsSummary(route);
  const pages = [];
  const addPage = (title, lines) => {
    const stream = [];
    stream.push("0.94 0.91 0.84 rg 0 0 595 842 re f");
    stream.push("0.06 0.84 0.78 rg 48 744 64 6 re f");
    stream.push("1 0.68 0.08 rg 122 744 64 6 re f");
    pdfLine(stream, 48, 782, 14, "YoWhereTravel", "18 47 44");
    pdfLine(stream, 48, 720, 24, title, "18 47 44");
    let y = 678;
    lines.forEach((line) => {
      if (y < 72) return;
      pdfLine(stream, 56, y, line.heading ? 15 : 11, line.text, line.heading ? "18 47 44" : "70 82 78");
      y -= line.heading ? 28 : 18;
    });
    pages.push(stream.join("\n"));
  };
  addPage(`${route.name} Trip Sheet`, [
    { text: `${route.region} | ${stats.days} | ${stats.distance} | ${stats.climb} climb` },
    { text: route.longDescription },
    { heading: true, text: "Contact" },
    { text: `WhatsApp: +${SITE_CONFIG.whatsappNumber}` },
  ]);
  addPage("Route overview", [
    { text: `Distance: ${stats.distance}` },
    { text: `Cumulative climb: ${stats.climb}` },
    { text: `Highest elevation: ${stats.highest}` },
    { text: `Best season: ${stats.season}` },
    { heading: true, text: "Highlights" },
    ...route.highlights.map((item) => ({ text: `- ${item}` })),
  ]);
  addPage("Customer selection summary", tripSheetFields(route).map(([label, value]) => ({ text: `${label}: ${value}` })));
  addPage("Daily outline", route.itinerary.map((day) => ({ text: `Day ${day.day}: ${day.title} - ${day.description}` })));
  addPage("Package and estimated price", [
    { text: `Package: ${packageName(route)}` },
    { text: `Estimated price: ${formatMoney(estimatePrice(route))}` },
    { text: "Final quotation depends on dates, hotel level and group size." },
  ]);
  addPage("Included and not included", [
    { heading: true, text: "Included" },
    ...route.included.map((item) => ({ text: `- ${item}` })),
    { heading: true, text: "Not included" },
    ...route.excluded.map((item) => ({ text: `- ${item}` })),
  ]);
  addPage("Important notes", [
    { text: "Route, hotels and support are confirmed after availability checks." },
    { text: "Travellers are responsible for flights, insurance and valid entry documents." },
    { text: "PDPA wording is a product draft and should be reviewed before paid traffic." },
    { text: `WhatsApp: +${SITE_CONFIG.whatsappNumber}` },
  ]);

  const objects = ["<< /Type /Catalog /Pages 2 0 R >>"];
  const kids = [];
  pages.forEach((content, index) => {
    const pageObj = 3 + index * 2;
    const contentObj = pageObj + 1;
    kids.push(`${pageObj} 0 R`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents ${contentObj} 0 R >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  objects.splice(1, 0, `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`);
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, "0")} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const blob = new Blob([pdf], { type: "application/pdf" });
  const link = document.createElement("a");
  const datePart = (state.endDate || state.startDate || new Date().toISOString().slice(0, 7)).slice(0, 7);
  link.href = URL.createObjectURL(blob);
  link.download = `YoWhereTravel-${route.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}-${datePart}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1200);
}

function drawPdfRouteTrack(stream, route, x, y, width, height) {
  const coords = route.routeTrack || [];
  if (coords.length < 2) return;
  const lats = coords.map((point) => point.lat);
  const lngs = coords.map((point) => point.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const pt = ({ lat, lng }) => {
    const px = x + ((lng - minLng) / (maxLng - minLng || 1)) * width;
    const py = y + ((lat - minLat) / (maxLat - minLat || 1)) * height;
    return `${px.toFixed(1)} ${py.toFixed(1)}`;
  };
  stream.push("0.91 0.97 0.96 rg", `${x} ${y} ${width} ${height} re f`);
  stream.push("0.08 0.77 0.72 RG 4 w");
  coords.forEach((point, index) => stream.push(`${pt(point)} ${index ? "l" : "m"}`));
  stream.push("S");
}

function drawPdfElevation(stream, route, x, y, width, height) {
  const profile = metricsFor(route).elevationProfile;
  const maxD = Math.max(...profile.map((p) => p.distanceKm), 1);
  const minE = Math.min(...profile.map((p) => p.elevationM));
  const maxE = Math.max(...profile.map((p) => p.elevationM));
  const pt = (point) => {
    const px = x + (point.distanceKm / maxD) * width;
    const py = y + ((point.elevationM - minE) / (maxE - minE || 1)) * height;
    return `${px.toFixed(1)} ${py.toFixed(1)}`;
  };
  stream.push("1 0.97 0.90 rg", `${x} ${y} ${width} ${height} re f`);
  stream.push("1 0.55 0.03 RG 3 w");
  profile.forEach((point, index) => stream.push(`${pt(point)} ${index ? "l" : "m"}`));
  stream.push("S");
}

function downloadTripSheetPdfV2() {
  if (!(state.startDate || state.endDate)) {
    setStatePreservingScroll({ pdfStatus: "idle" });
    return;
  }
  setStatePreservingScroll({ pdfStatus: "preparing" });
  window.setTimeout(() => {
    try {
      const route = selectedRoute();
      const stats = routeMetricsSummary(route);
      const pages = [];
      const addPage = (title, draw) => {
        const stream = [];
        stream.push("0.98 0.95 0.89 rg 0 0 595 842 re f");
        stream.push("0.08 0.77 0.72 rg 48 784 64 6 re f");
        stream.push("1 0.65 0.05 rg 122 784 64 6 re f");
        pdfLine(stream, 48, 806, 13, "YOWHERETRAVEL", "18 47 44");
        pdfLine(stream, 48, 748, 24, title, "18 47 44");
        draw(stream);
        pages.push(stream.join("\n"));
      };
      addPage(`${route.name}`, (stream) => {
        stream.push("0.87 0.93 0.90 rg 48 430 499 250 re f");
        pdfLine(stream, 68, 640, 11, "PRIVATE CHINA CYCLING JOURNEY", "18 47 44");
        pdfLine(stream, 68, 606, 30, route.name, "18 47 44");
        pdfLine(stream, 68, 578, 13, tripDateText(), "70 82 78");
        pdfLine(stream, 68, 552, 12, `Prepared for: ${state.enquiryName || "Customer name"}`, "70 82 78");
        pdfLine(stream, 68, 504, 11, route.shortDescription, "70 82 78");
      });
      addPage("Journey overview", (stream) => {
        [["Days", stats.days], ["Distance", stats.distance], ["Climbing", stats.climb], ["Highest", stats.highest]].forEach(([label, value], index) => {
          const x = 48 + index * 125;
          stream.push("1 1 1 rg", `${x} 652 112 58 re f`);
          pdfLine(stream, x + 12, 684, 15, value, "18 47 44");
          pdfLine(stream, x + 12, 666, 9, label.toUpperCase(), "70 82 78");
        });
        pdfLine(stream, 48, 618, 11, `Best season: ${stats.season}`, "70 82 78");
        drawPdfRouteTrack(stream, route, 48, 382, 230, 170);
        drawPdfElevation(stream, route, 318, 382, 230, 170);
        pdfLine(stream, 48, 344, 12, `Ride Style: ${rideStyles[state.rideStyle].label}`, "18 47 44");
        pdfLine(stream, 48, 320, 12, `Package: ${packageName(route)}`, "18 47 44");
      });
      addPage("Daily itinerary", (stream) => {
        let y = 690;
        route.itinerary.slice(0, 5).forEach((day) => {
          pdfLine(stream, 56, y, 15, `Day ${day.day} - ${day.title}`, "18 47 44");
          y -= 24;
          if (day.distanceKm || day.elevationGainM) {
            pdfLine(stream, 56, y, 11, `${day.distanceKm || 0} km | ${day.elevationGainM || 0} m climbing`, "70 82 78");
            y -= 20;
          }
          pdfLine(stream, 56, y, 11, day.description, "70 82 78");
          y -= 42;
        });
      });
      addPage("Price and contact", (stream) => {
        const pkg = route.packages.find((item) => item.id === state.packageId) || route.packages[1];
        pdfLine(stream, 56, 690, 12, "Selected package", "70 82 78");
        pdfLine(stream, 56, 662, 22, pkg.name, "18 47 44");
        pdfLine(stream, 56, 620, 16, `Estimated from ${formatMoney(estimatePerPerson(route))} per person`, "18 47 44");
        pdfLine(stream, 56, 588, 10, "Final quotation depends on confirmed dates, hotel availability and final trip arrangements.", "70 82 78");
        pdfLine(stream, 56, 544, 13, "Package contents", "18 47 44");
        let y = 518;
        pkg.details.slice(0, 6).forEach((item) => { pdfLine(stream, 68, y, 10, `- ${item}`, "70 82 78"); y -= 18; });
        pdfLine(stream, 56, y - 12, 13, "Included", "18 47 44");
        y -= 38;
        route.included.slice(0, 5).forEach((item) => { pdfLine(stream, 68, y, 10, `- ${item}`, "70 82 78"); y -= 18; });
        pdfLine(stream, 318, 544, 13, "Not included", "18 47 44");
        let y2 = 518;
        route.excluded.slice(0, 5).forEach((item) => { pdfLine(stream, 330, y2, 10, `- ${item}`, "70 82 78"); y2 -= 18; });
        pdfLine(stream, 318, 362, 13, "WhatsApp", "18 47 44");
        pdfLine(stream, 318, 336, 12, `+${SITE_CONFIG.whatsappNumber}`, "70 82 78");
        pdfLine(stream, 318, 292, 10, "Privacy Notice: enquiry details are used to respond to this trip request unless future marketing is separately selected.", "70 82 78");
      });
      const objects = ["<< /Type /Catalog /Pages 2 0 R >>"];
      const kids = [];
      pages.forEach((content, index) => {
        const pageObj = 3 + index * 2;
        const contentObj = pageObj + 1;
        kids.push(`${pageObj} 0 R`);
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents ${contentObj} 0 R >>`);
        objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      });
      objects.splice(1, 0, `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`);
      let pdf = "%PDF-1.4\n";
      const offsets = [0];
      objects.forEach((object, index) => {
        offsets.push(pdf.length);
        pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
      });
      const xref = pdf.length;
      pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, "0")} 00000 n \n`; });
      pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
      const blob = new Blob([pdf], { type: "application/pdf" });
      const link = document.createElement("a");
      const datePart = (state.endDate || state.startDate || new Date().toISOString().slice(0, 7)).slice(0, 7);
      link.href = URL.createObjectURL(blob);
      link.download = `YoWhereTravel-${route.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}-${datePart}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1200);
      setStatePreservingScroll({ pdfStatus: "downloaded" });
    } catch (error) {
      setStatePreservingScroll({ pdfStatus: "failed" });
    }
  }, 350);
}

function renderResetModal() {
  if (!state.resetOpen) return;
  $("#modalRoot").insertAdjacentHTML("beforeend", `<div class="modal-backdrop" data-reset-backdrop><section class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="resetTitle" tabindex="-1"><h2 id="resetTitle">Reset planner?</h2><p>This clears your current route idea on this device.</p><div class="summary-actions"><button type="button" data-close-reset>Keep editing</button><button class="primary" type="button" data-reset-confirm>Reset</button></div></section></div>`);
  $(".confirm-modal").focus();
}

function renderSummarySheet() {
  if (!state.summaryOpen) return;
  $("#modalRoot").insertAdjacentHTML("beforeend", `<div class="modal-backdrop" data-summary-backdrop><section class="summary-sheet" role="dialog" aria-modal="true" aria-labelledby="summaryTitle" tabindex="-1"><button class="modal-close" type="button" data-close-summary aria-label="Close summary">&times;</button><h2 id="summaryTitle">Planning Summary</h2>${summaryPanel(selectedRoute(), true)}</section></div>`);
  $(".summary-sheet").focus();
}

function renderModals() {
  $("#modalRoot").innerHTML = "";
  document.body.classList.toggle("modal-open", Boolean(state.modalSlug || state.consentOpen || state.privacyOpen || state.tripSheetOpen || state.resetOpen || state.summaryOpen));
  renderJourneyModalV3();
  renderConsentModal();
  renderPrivacyModal();
  renderTripSheetModal();
  renderResetModal();
  renderSummarySheet();
}

function render() {
  routeStrip();
  renderRouteExplorer();
  renderVideoModule();
  renderSignatureCarouselV3();
  renderTripPlanner();
  renderJourneyBento();
  renderFAQSection();
  renderEnquirySummary();
  renderStickyContact();
  renderMobileSummary();
  renderModals();
}

function publishStateChange() {
  window.yowhereState = { ...state };
  document.dispatchEvent(new CustomEvent("yowhere:state-change", { detail: window.yowhereState }));
}

function openJourney(slug, trigger) {
  lastFocus = trigger || document.activeElement;
  scrollBeforeModal = scrollY;
  trackEvent("route_modal_opened", { route: slug });
  setState({ modalSlug: slug, routeSlug: slug, modalTab: "overview" }, { push: true });
}

function closeJourney() {
  trackEvent("route_modal_closed", { route: state.modalSlug });
  setState({ modalSlug: "" });
  scrollTo({ top: scrollBeforeModal, behavior: "instant" });
  lastFocus?.focus?.();
}

function openConsent(trigger) {
  lastFocus = trigger || document.activeElement;
  setStatePreservingScroll({ consentOpen: true }, { restoreFocus: false });
}

document.addEventListener("click", (event) => {
  const prevCarousel = event.target.closest("[data-carousel-prev]");
  if (prevCarousel) {
    previousSignature();
    return;
  }
  const nextCarousel = event.target.closest("[data-carousel-next]");
  if (nextCarousel) {
    nextSignature(true);
    return;
  }
  const carouselIndex = event.target.closest("[data-carousel-index]");
  if (carouselIndex) {
    showSignature(Number(carouselIndex.dataset.carouselIndex), { user: true });
    return;
  }
  const carouselRoute = event.target.closest("[data-carousel-route]");
  if (carouselRoute) {
    const slug = carouselRoute.dataset.carouselRoute;
    setStatePreservingScroll({ routeSlug: slug, expandedSlug: slug, videoLoaded: false, videoPlaying: false });
    return;
  }
  const routeButton = event.target.closest("[data-route]");
  if (routeButton) {
    signatureIndex = Math.max(0, routes.findIndex((route) => route.slug === routeButton.dataset.route));
    setState({ routeSlug: routeButton.dataset.route, expandedSlug: routeButton.dataset.route, videoLoaded: false, videoPlaying: false, modalMode: "map" });
    return;
  }
  const modeButton = event.target.closest("[data-mode]");
  if (modeButton) {
    trackEvent(modeButton.dataset.mode === "map" ? "map_viewed" : "elevation_viewed", { route: state.routeSlug });
    setState({ explorerMode: modeButton.dataset.mode });
    return;
  }
  const modalMode = event.target.closest("[data-modal-mode]");
  if (modalMode) {
    trackEvent(modalMode.dataset.modalMode === "map" ? "map_viewed" : "elevation_viewed", { route: state.modalSlug || state.routeSlug });
    setState({ modalMode: modalMode.dataset.modalMode });
    return;
  }
  const selectButton = event.target.closest("[data-select]");
  if (selectButton) {
    const key = selectButton.dataset.select;
    const value = selectButton.dataset.value;
    const patch = { [key]: value };
    if (key === "rideStyle") {
      patch.plannerStep = "package";
      trackEvent("ride_style_selected", { style: value });
    }
    if (key === "packageId") {
      patch.plannerStep = "details";
      trackEvent("package_selected", { package: value, route: state.routeSlug });
    }
    setState({ ...patch, pdfStatus: "idle" });
    return;
  }
  const stepButton = event.target.closest("[data-planner-step]");
  if (stepButton) {
    setState({ plannerStep: stepButton.dataset.plannerStep });
    return;
  }
  const bikeButton = event.target.closest("[data-bike]");
  if (bikeButton) {
    setState({ bikeRental: bikeButton.dataset.bike, plannerStep: "summary", pdfStatus: "idle" });
    return;
  }
  const counter = event.target.closest("[data-step]");
  if (counter) {
    const field = counter.dataset.step;
    const next = Math.max(field === "adults" ? 1 : 0, Number(state[field]) + Number(counter.dataset.delta));
    setState({ [field]: next, plannerStep: "summary", pdfStatus: "idle" });
    return;
  }
  const waypoint = event.target.closest("[data-waypoint]");
  if (waypoint) {
    trackEvent("route_waypoint_clicked", { waypoint: waypoint.dataset.waypoint, route: state.routeSlug });
    waypoint.classList.toggle("active");
    return;
  }
  const packageButton = event.target.closest("[data-select-package]");
  if (packageButton) {
    trackEvent("package_selected", { package: packageButton.dataset.selectPackage, route: state.modalSlug || state.routeSlug });
    setState({ packageId: packageButton.dataset.selectPackage });
    return;
  }
  if (event.target.closest("[data-open-trip-sheet]")) {
    lastFocus = event.target.closest("[data-open-trip-sheet]");
    setStatePreservingScroll({ tripSheetOpen: true }, { restoreFocus: false });
    return;
  }
  if (event.target.closest("[data-download-pdf]")) {
    downloadTripSheetPdfV2();
    return;
  }
  if (event.target.closest("[data-open-consent]")) {
    event.stopPropagation();
    openConsent(event.target);
    return;
  }
  const card = event.target.closest("[data-card]");
  if (card && !event.target.closest("[data-stop-card]")) {
    trackEvent("route_card_clicked", { route: card.dataset.card });
    openJourney(card.dataset.card, card);
    return;
  }
  const modalButton = event.target.closest("[data-open-modal]");
  if (modalButton) {
    openJourney(modalButton.dataset.openModal, modalButton);
    return;
  }
  if (event.target.closest("[data-video-play]")) {
    trackEvent("video_played", { route: state.routeSlug });
    setState({ videoLoaded: true, videoPlaying: !state.videoPlaying });
    return;
  }
  if (event.target.closest("[data-video-mute]")) {
    setState({ videoMuted: !state.videoMuted });
    return;
  }
  if (event.target.closest("[data-modal-tab]")) {
    setState({ modalTab: event.target.closest("[data-modal-tab]").dataset.modalTab });
    return;
  }
  if (event.target.closest("[data-close-journey]") || event.target.matches("[data-modal-backdrop]")) {
    closeJourney();
    return;
  }
  if (event.target.closest("[data-close-consent]") || event.target.matches("[data-consent-backdrop]")) {
    setStatePreservingScroll({ consentOpen: false });
    lastFocus?.focus?.({ preventScroll: true });
    return;
  }
  if (event.target.closest("[data-open-privacy]")) {
    lastFocus = event.target.closest("[data-open-privacy]");
    setStatePreservingScroll({ privacyOpen: true }, { restoreFocus: false });
    return;
  }
  if (event.target.closest("[data-close-privacy]") || event.target.matches("[data-privacy-backdrop]")) {
    setStatePreservingScroll({ privacyOpen: false }, { restoreFocus: false });
    requestAnimationFrame(() => document.querySelector("[data-open-privacy]")?.focus?.({ preventScroll: true }));
    return;
  }
  if (event.target.closest("[data-close-trip-sheet]") || event.target.matches("[data-trip-sheet-backdrop]")) {
    setStatePreservingScroll({ tripSheetOpen: false });
    lastFocus?.focus?.({ preventScroll: true });
    return;
  }
  if (event.target.closest("[data-reset-request]")) setState({ resetOpen: true });
  if (event.target.closest("[data-close-reset]") || event.target.matches("[data-reset-backdrop]")) setState({ resetOpen: false });
  if (event.target.closest("[data-reset-confirm]")) setState({ ...defaultState, resetOpen: false });
  if (event.target.closest("[data-open-summary]")) {
    trackEvent("planner_review_opened", { route: state.routeSlug });
    setState({ summaryOpen: true });
  }
  if (event.target.closest("[data-close-summary]") || event.target.matches("[data-summary-backdrop]")) setState({ summaryOpen: false });
  const finalWa = event.target.closest("[data-whatsapp-final]");
  if (finalWa) {
    trackEvent("pdpa_accepted", { route: state.routeSlug, package: state.packageId, marketing: state.marketingConsent, privacyVersion: SITE_CONFIG.privacyNoticeVersion });
    trackEvent("whatsapp_clicked", { route: state.routeSlug, package: state.packageId });
  }
});

document.addEventListener("input", (event) => {
  const field = event.target.dataset.field;
  if (!field) return;
  setState({ [field]: event.target.value, plannerStep: ["startDate", "endDate", "notes"].includes(field) ? "details" : state.plannerStep, pdfStatus: "idle" });
  if (field === "startDate" || field === "endDate") trackEvent("travel_dates_selected", { route: state.routeSlug });
});

document.addEventListener("change", (event) => {
  const check = event.target.dataset.check;
  if (!check) return;
  if (check === "marketingConsent" && event.target.checked) trackEvent("marketing_consent_selected", { route: state.routeSlug });
  setStatePreservingScroll({ [check]: event.target.checked });
});

document.addEventListener("toggle", (event) => {
  if (event.target.matches(".faq-item") && event.target.open) trackEvent("faq_opened", { faq: event.target.dataset.faq || event.target.querySelector("summary")?.textContent });
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (state.privacyOpen) setStatePreservingScroll({ privacyOpen: false });
    else if (state.tripSheetOpen) setStatePreservingScroll({ tripSheetOpen: false });
    else if (state.consentOpen) setStatePreservingScroll({ consentOpen: false });
    else if (state.summaryOpen) setStatePreservingScroll({ summaryOpen: false });
    else if (state.resetOpen) setStatePreservingScroll({ resetOpen: false });
    else if (state.modalSlug) closeJourney();
  }
  if (event.key === "Tab" && document.body.classList.contains("modal-open")) trapFocus(event);
  if ((event.key === "Enter" || event.key === " ") && document.activeElement?.matches("[data-card]")) {
    event.preventDefault();
    openJourney(document.activeElement.dataset.card, document.activeElement);
  }
  if (document.activeElement?.matches("[data-signature-carousel]")) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      previousSignature();
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      nextSignature(true);
    }
  }
});

function trapFocus(event) {
  const modal = $("#modalRoot [role='dialog']:last-of-type");
  if (!modal) return;
  const focusable = [...modal.querySelectorAll("a[href], button, input, textarea, select, details, [tabindex]:not([tabindex='-1'])")].filter((el) => !el.disabled && el.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

window.addEventListener("popstate", () => {
  const closingJourney = Boolean(state.modalSlug) && !new URLSearchParams(location.search).has("journey");
  const currentPlanningState = {
    routeSlug: state.routeSlug,
    rideStyle: state.rideStyle,
    packageId: state.packageId,
    startDate: state.startDate,
    endDate: state.endDate,
    adults: state.adults,
    children: state.children,
    bikeRental: state.bikeRental,
    notes: state.notes,
  };
  state = closingJourney ? { ...loadState(), ...currentPlanningState, modalSlug: "" } : loadState();
  if (closingJourney) saveState();
  render();
});

function updateStickyVisibility() {
  const contact = $("#contact");
  const contactRect = contact?.getBoundingClientRect();
  const contactVisible = contactRect ? contactRect.top < window.innerHeight && contactRect.bottom > 0 : false;
  const routesSection = $("#routes");
  const routesRect = routesSection?.getBoundingClientRect();
  const routesVisible = routesRect ? routesRect.top < window.innerHeight && routesRect.bottom > 0 : false;
  const plannerSection = $("#planner");
  const plannerRect = plannerSection?.getBoundingClientRect();
  const plannerVisible = plannerRect ? plannerRect.top < window.innerHeight && plannerRect.bottom > 0 : false;
  document.body.classList.toggle("past-hero", window.scrollY > 520);
  document.body.classList.toggle("contact-visible", contactVisible);
  document.body.classList.toggle("routes-visible", routesVisible);
  document.body.classList.toggle("planner-visible", plannerVisible);
}

window.addEventListener("scroll", updateStickyVisibility, { passive: true });
window.addEventListener("hashchange", updateStickyVisibility);
window.addEventListener("load", () => {
  requestAnimationFrame(updateStickyVisibility);
  setTimeout(updateStickyVisibility, 250);
  restartSignatureTimer();
});

document.addEventListener("mouseover", (event) => {
  if (!event.target.closest("[data-signature-carousel]")) return;
  signaturePaused = true;
  restartSignatureTimer();
});

document.addEventListener("mouseout", (event) => {
  if (!event.target.closest("[data-signature-carousel]")) return;
  signaturePaused = false;
  restartSignatureTimer();
});

document.addEventListener("focusin", (event) => {
  if (!event.target.closest("[data-signature-carousel]")) return;
  signaturePaused = true;
  restartSignatureTimer();
});

document.addEventListener("focusout", (event) => {
  if (!event.target.closest("[data-signature-carousel]")) return;
  signaturePaused = false;
  restartSignatureTimer();
});

document.addEventListener("visibilitychange", () => {
  restartSignatureTimer();
});

render();
publishStateChange();
updateStickyVisibility();
restartSignatureTimer();
