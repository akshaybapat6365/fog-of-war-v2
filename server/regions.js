const REGION_BOXES = [
  box('Israel', [34.2, 29.3, 35.9, 33.4], 'point'),
  box('Lebanon', [35.0, 33.0, 36.7, 34.8], 'point'),
  box('Syria', [35.6, 32.0, 42.5, 37.4], 'area'),
  box('Jordan', [34.9, 29.0, 39.3, 33.4], 'point'),
  box('Iraq', [38.5, 29.0, 48.7, 37.5], 'area'),
  box('Iran', [44.0, 24.5, 63.5, 39.9], 'area'),
  box('Yemen', [42.2, 12.1, 54.6, 19.0], 'area'),
  box('Saudi Arabia', [34.4, 16.2, 55.7, 32.3], 'area'),
  box('Qatar', [50.6, 24.3, 51.8, 26.2], 'point'),
  box('Bahrain', [50.2, 25.4, 50.8, 26.6], 'point'),
  box('UAE', [51.5, 22.4, 56.5, 26.3], 'point'),
  box('Oman', [52.0, 16.6, 59.9, 26.4], 'area'),
  box('Eastern Mediterranean', [31.5, 30.0, 36.5, 36.5], 'area'),
  box('Red Sea', [32.0, 12.2, 44.8, 30.0], 'area'),
  box('Bab el-Mandeb', [42.2, 11.4, 44.6, 14.2], 'area'),
  box('Gulf of Aden', [43.0, 10.5, 52.4, 15.6], 'area'),
  box('Arabian Sea', [56.0, 8.0, 70.5, 25.5], 'area'),
  box('Strait of Hormuz', [55.0, 24.0, 57.6, 27.4], 'area'),
  box('Persian Gulf', [47.1, 23.0, 57.7, 30.9], 'area'),
  box('Gulf of Oman', [56.0, 22.0, 61.8, 27.5], 'area'),
]

const KEYWORDS = new Map(
  REGION_BOXES.flatMap((region) =>
    [region.name, ...(region.aliases || [])].map((label) => [label.toLowerCase(), region]),
  ),
)

export function locateRegion(text) {
  if (!text) {
    return null
  }

  const haystack = text.toLowerCase()
  let bestMatch = null

  for (const [keyword, region] of KEYWORDS.entries()) {
    if (haystack.includes(keyword)) {
      if (!bestMatch || keyword.length > bestMatch.keyword.length) {
        bestMatch = { keyword, region }
      }
    }
  }

  return bestMatch?.region ?? null
}

export function locatePoint(longitude, latitude) {
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
    return null
  }

  let bestMatch = null
  for (const region of REGION_BOXES) {
    const [west, south, east, north] = region.bounds
    if (longitude >= west && longitude <= east && latitude >= south && latitude <= north) {
      const area = (east - west) * (north - south)
      const score = region.precision === 'point' ? 0 : 1
      if (
        !bestMatch ||
        score < bestMatch.score ||
        (score === bestMatch.score && area < bestMatch.area)
      ) {
        bestMatch = { area, region, score }
      }
    }
  }
  return bestMatch?.region ?? null
}

export function regionGeometry(region) {
  if (!region) {
    return null
  }
  const [west, south, east, north] = region.bounds
  return {
    type: 'Polygon',
    coordinates: [[
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ]],
  }
}

function box(name, bounds, precision, aliases = []) {
  return {
    name,
    bounds,
    precision,
    aliases,
  }
}

KEYWORDS.set('gulf of aqaba', box('Gulf of Aqaba', [34.8, 27.7, 35.6, 29.8], 'area'))
KEYWORDS.set('suez', box('Suez', [32.2, 29.5, 33.2, 31.6], 'area'))
KEYWORDS.set('levant', box('Levant', [34.0, 29.5, 39.6, 37.4], 'area'))
