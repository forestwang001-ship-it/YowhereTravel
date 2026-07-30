window.trackEvent = (name, payload = {}) => {
  const safePayload = { ...payload };
  delete safePayload.name;
  delete safePayload.email;
  delete safePayload.phone;
  window.dispatchEvent(new CustomEvent("yowhere:analytics", { detail: { name, payload: safePayload } }));
  if (window.SITE_CONFIG?.analyticsDebug) {
    console.info("[analytics]", name, safePayload);
  }
};
