// Zet een gemeente/plaats om naar coördinaten (Open-Meteo geocoding, gratis). Voor de buienradar van de
// clubs en de afstand van een scheidsrechter tot de terreinen. Mislukt het, dan null: nooit blokkeren.
export async function geocodePlaats(plaats: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(plaats)}&count=5&language=nl&format=json`
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.json() : null))
    const list = (res?.results ?? []) as { latitude: number; longitude: number; country_code?: string }[]
    if (!list.length) return null
    const be = list.find((r) => r.country_code === 'BE') ?? list[0]
    return { lat: be.latitude, lng: be.longitude }
  } catch {
    return null
  }
}
