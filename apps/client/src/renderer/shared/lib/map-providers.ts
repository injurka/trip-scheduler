export interface MapProvider {
  name: string
  icon: string
  getExternalUrl: (lat: number, lon: number) => string
  getEmbedUrl: (lat: number, lon: number) => string
  matchesUrl: (url: string) => boolean
}

export const mapProviders: MapProvider[] = [
  {
    name: 'Google Maps',
    icon: 'mdi:google-maps',
    getExternalUrl: (lat, lon) => `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
    getEmbedUrl: (lat, lon) => `https://www.google.com/maps?q=${lat},${lon}&output=embed`,
    matchesUrl: url => /google\.[^/]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url),
  },
  {
    name: 'Yandex Maps',
    icon: 'mdi:map-marker',
    getExternalUrl: (lat, lon) => `https://yandex.ru/maps/?pt=${lon},${lat}&z=16&l=map`,
    getEmbedUrl: (lat, lon) => `https://yandex.ru/map-widget/v1/?ll=${lon}%2C${lat}&z=15&pt=${lon},${lat}`,
    matchesUrl: url => /yandex\.[^/]+\/maps/i.test(url),
  },
  {
    name: '2GIS',
    icon: 'mdi:map-marker-radius',
    getExternalUrl: (lat, lon) => `https://2gis.ru/geo/${lon},${lat}`,
    getEmbedUrl: (lat, lon) => `https://2gis.ru/geo/${lon},${lat}`,
    matchesUrl: url => /2gis\.[^/]+/i.test(url),
  },
  {
    name: 'OpenStreetMap',
    icon: 'mdi:map',
    getExternalUrl: (lat, lon) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`,
    getEmbedUrl: (lat, lon) => {
      const delta = 0.008
      const bbox = [lon - delta, lat - delta, lon + delta, lat + delta].join(',')

      return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}`
    },
    matchesUrl: url => /openstreetmap\.org/i.test(url),
  },
  {
    name: 'Baidu Maps',
    icon: 'mdi:map-legend',
    getExternalUrl: (lat, lon) => `https://api.map.baidu.com/marker?location=${lat},${lon}&output=html`,
    getEmbedUrl: (lat, lon) => `http://api.map.baidu.com/marker?location=${lat},${lon}&output=html`,
    matchesUrl: url => /map\.baidu\.com/i.test(url),
  },
]
