window.routeMetrics = (() => {
  const cache = new WeakMap();

  function haversineKm(a, b) {
    const toRad = (value) => (value * Math.PI) / 180;
    const radius = 6371;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * radius * Math.asin(Math.sqrt(h));
  }

  function derive(route) {
    if (cache.has(route)) return cache.get(route);
    let distanceKm = 0;
    let elevationGainM = 0;
    let highestElevationM = -Infinity;
    let lowestElevationM = Infinity;
    const elevationProfile = route.routeTrack.map((point, index, points) => {
      highestElevationM = Math.max(highestElevationM, point.elevationM);
      lowestElevationM = Math.min(lowestElevationM, point.elevationM);
      if (index > 0) {
        const previous = points[index - 1];
        distanceKm += haversineKm(previous, point);
        elevationGainM += Math.max(0, point.elevationM - previous.elevationM);
      }
      return { distanceKm: Number(distanceKm.toFixed(1)), elevationM: point.elevationM };
    });
    const metrics = {
      distanceKm: Math.round(distanceKm),
      elevationGainM: Math.round(elevationGainM),
      highestElevationM,
      lowestElevationM,
      elevationProfile,
    };
    cache.set(route, metrics);
    return metrics;
  }

  return { derive };
})();
