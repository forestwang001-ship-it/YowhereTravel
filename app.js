(function () {
  const contentUrl = "./content/site-content.json";
  let siteContent = null;
  let activeTrip = null;
  let activeImageIndex = 0;

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  async function loadContent() {
    const response = await fetch(contentUrl, { cache: "no-store" });
    if (!response.ok) throw new Error("Unable to load site content");
    const localContent = await response.json();

    if (!localContent.wordpressApiBase) return localContent;

    try {
      const wpResponse = await fetch(`${localContent.wordpressApiBase.replace(/\/$/, "")}/wp-json/yowhere/v1/site`, {
        cache: "no-store"
      });
      if (wpResponse.ok) return await wpResponse.json();
    } catch (_error) {
      return localContent;
    }

    return localContent;
  }

  function renderHeroStats() {
    const panel = $(".hero-panel");
    if (!panel || !siteContent.hero?.stats) return;
    panel.innerHTML = siteContent.hero.stats
      .map((item) => `<div><strong>${escapeHtml(item.value)}</strong><span>${escapeHtml(item.label)}</span></div>`)
      .join("");
  }

  function renderTrips() {
    const grid = $(".trip-grid");
    if (!grid || !Array.isArray(siteContent.trips)) return;
    grid.innerHTML = siteContent.trips
      .map(
        (trip) => `
          <article class="trip-card ${escapeHtml(trip.id)}">
            <div class="trip-media"></div>
            <div class="trip-copy">
              <div class="trip-meta">
                <span>${escapeHtml(trip.duration)}</span>
                <span>${escapeHtml(trip.style)}</span>
              </div>
              <h3>${escapeHtml(trip.title)}</h3>
              <p>${escapeHtml(trip.summary)}</p>
              <a href="#contact" data-trip-inquiry="${escapeHtml(trip.id)}">Ask for route idea</a>
              <button class="trip-detail" type="button" data-trip="${escapeHtml(trip.id)}">View itinerary</button>
            </div>
          </article>
        `
      )
      .join("");
  }

  function renderServices() {
    const list = $(".service-list");
    if (!list || !Array.isArray(siteContent.services)) return;
    list.innerHTML = siteContent.services
      .map(
        (item) => `
          <div>
            <span>${escapeHtml(item.number)}</span>
            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.text)}</p>
          </div>
        `
      )
      .join("");
  }

  function renderPrepare() {
    const grid = $(".prepare-grid");
    if (!grid || !Array.isArray(siteContent.prepare)) return;
    grid.innerHTML = siteContent.prepare.map((item) => `<div>${escapeHtml(item)}</div>`).join("");
  }

  function renderSocial() {
    const grid = $(".social-grid");
    if (!grid || !Array.isArray(siteContent.social)) return;
    grid.innerHTML = siteContent.social
      .map(
        (item) => `
          <a class="social-card ${escapeHtml(item.className)}" href="${escapeHtml(item.url)}" ${item.url.startsWith("http") ? 'target="_blank" rel="noreferrer"' : ""}>
            <span>${escapeHtml(item.label)}</span>
            <strong>${escapeHtml(item.title)}</strong>
            <em>${escapeHtml(item.caption)}</em>
          </a>
        `
      )
      .join("");
  }

  function renderTripOptions() {
    const select = $('select[name="trip"]');
    if (!select || !Array.isArray(siteContent.trips)) return;
    select.innerHTML = siteContent.trips
      .map((trip) => `<option>${escapeHtml(trip.title)}</option>`)
      .join("") + "<option>Not sure yet</option>";
  }

  function updateContactLinks() {
    $$(".whatsapp, .floating-whatsapp").forEach((link) => {
      link.href = "#contact";
      link.dataset.whatsappGate = "";
      if (!link.dataset.whatsappMessage) {
        link.dataset.whatsappMessage = "Hi, I would like to plan a private China trip.";
      }
    });
  }

  function whatsappUrl(message) {
    return `https://wa.me/${siteContent.whatsappNumber || "6580844010"}?text=${encodeURIComponent(message)}`;
  }

  function requestPdpaConsent() {
    const consent = $("#pdpaConsent");
    const contact = $("#contact");
    if (contact) contact.scrollIntoView({ behavior: "smooth", block: "center" });
    if (consent) {
      consent.closest(".pdpa-consent")?.classList.add("pdpa-attention");
      consent.focus({ preventScroll: true });
      consent.reportValidity();
    }
  }

  function openWhatsAppWithConsent(message) {
    const consent = $("#pdpaConsent");
    if (!consent?.checked) {
      requestPdpaConsent();
      return;
    }
    window.open(whatsappUrl(message), "_blank", "noopener");
  }

  function tripById(id) {
    return siteContent.trips.find((trip) => trip.id === id) || siteContent.trips[0];
  }

  function renderModal() {
    if (!activeTrip) return;
    const modalImage = $("#modalImage");
    const modalTitle = $("#tripModalTitle");
    const modalMeta = $("#tripModalMeta");
    const modalDescription = $("#tripModalDescription");
    const modalPrice = $("#tripModalPrice");
    const modalItinerary = $("#tripModalItinerary");
    const modalWhatsapp = $("#tripModalWhatsapp");
    const images = activeTrip.images?.length ? activeTrip.images : ["./assets/hero-cycling-guizhou.webp"];

    modalImage.src = images[activeImageIndex];
    modalImage.alt = activeTrip.title;
    modalTitle.textContent = activeTrip.title;
    modalMeta.textContent = activeTrip.meta;
    modalDescription.textContent = activeTrip.description;
    modalPrice.textContent = `${activeTrip.price} | final quote depends on season and group size`;
    modalItinerary.innerHTML = activeTrip.itinerary.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
    modalWhatsapp.href = "#contact";
    modalWhatsapp.dataset.whatsappGate = "";
    modalWhatsapp.dataset.whatsappMessage = `Hi, I would like to ask about ${activeTrip.title}.`;
  }

  function openTrip(id) {
    const modal = $("#tripModal");
    activeTrip = tripById(id);
    activeImageIndex = 0;
    renderModal();
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    history.replaceState(null, "", `?trip=${encodeURIComponent(activeTrip.id)}#trips`);
  }

  function closeTrip() {
    $("#tripModal").setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    if (location.search.includes("trip=")) history.replaceState(null, "", `${location.pathname}${location.hash || ""}`);
  }

  function bindDynamicEvents() {
    const form = $("#inquiryForm");
    if (form) {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!$("#pdpaConsent")?.checked) {
          requestPdpaConsent();
          return;
        }
        const data = new FormData(form);
        const message = [
          "Hi, I would like to plan a private China trip.",
          `Name: ${data.get("name")}`,
          `WhatsApp: ${data.get("phone")}`,
          `Interested trip: ${data.get("trip")}`,
          `Travel month: ${data.get("month") || "Not sure yet"}`,
          `Notes: ${data.get("notes") || "No notes yet"}`,
          "PDPA consent: yes - inquiry response only"
        ].join("\n");
        openWhatsAppWithConsent(message);
      });
    }

    $("#pdpaConsent")?.addEventListener("change", (event) => {
      event.currentTarget.closest(".pdpa-consent")?.classList.remove("pdpa-attention");
    });

    document.addEventListener("click", (event) => {
      const whatsappGate = event.target.closest("[data-whatsapp-gate]");
      if (whatsappGate) {
        event.preventDefault();
        openWhatsAppWithConsent(whatsappGate.dataset.whatsappMessage || "Hi, I would like to plan a private China trip.");
        return;
      }

      const detail = event.target.closest("[data-trip]");
      if (detail) {
        openTrip(detail.dataset.trip);
        return;
      }

      const inquiry = event.target.closest("[data-trip-inquiry]");
      if (inquiry) {
        const trip = tripById(inquiry.dataset.tripInquiry);
        const select = $('select[name="trip"]');
        if (select) select.value = trip.title;
      }

      if (event.target.closest("[data-close-modal]")) closeTrip();

      if (event.target.closest(".gallery-control.next") && activeTrip) {
        activeImageIndex = (activeImageIndex + 1) % activeTrip.images.length;
        renderModal();
      }

      if (event.target.closest(".gallery-control.prev") && activeTrip) {
        activeImageIndex = (activeImageIndex - 1 + activeTrip.images.length) % activeTrip.images.length;
        renderModal();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && $("#tripModal")?.getAttribute("aria-hidden") === "false") closeTrip();
    });
  }

  function openInitialTrip() {
    const id = new URLSearchParams(window.location.search).get("trip");
    if (id && siteContent.trips.some((trip) => trip.id === id)) openTrip(id);
  }

  async function boot() {
    try {
      siteContent = await loadContent();
      renderHeroStats();
      renderTrips();
      renderServices();
      renderPrepare();
      renderSocial();
      renderTripOptions();
      updateContactLinks();
      bindDynamicEvents();
      openInitialTrip();
      document.documentElement.classList.add("dynamic-ready");
    } catch (error) {
      console.warn("Dynamic content failed, using static fallback.", error);
    }
  }

  boot();
})();
