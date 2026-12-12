import { useEffect, useRef, useState } from 'react'
import { layers, namedFlavor } from '@protomaps/basemaps'
import { Map as MapLibreMap, Marker, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl'
import type { LayerSpecification, LngLatBoundsLike } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url'
import type { BusPosition } from './buses'
import { winchburghStops } from './stops'
import 'maplibre-gl/dist/maplibre-gl.css'

setWorkerUrl(workerUrl)

const winchburghBounds: LngLatBoundsLike = [[-3.480, 55.952], [-3.446, 55.969]]
const basemapBounds: [number, number, number, number] = [-3.84, 55.84, -3.05, 56.02]
const panBounds: LngLatBoundsLike = [[-3.89, 55.69], [-2.82, 56.17]]

function mapLayers(): LayerSpecification[] {
  const base = layers('basemap', namedFlavor('light'), { lang: 'en' })
  const labels = base.findIndex(layer => layer.type === 'symbol')
  const routeLayers: LayerSpecification[] = [
    {
      id: 'x19',
      type: 'line',
      source: 'routes',
      filter: ['==', ['get', 'route'], 'X19'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#00866a', 'line-width': 5 },
    },
    {
      id: 'x38',
      type: 'line',
      source: 'routes',
      filter: ['==', ['get', 'route'], 'X38'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#244eac', 'line-width': 4, 'line-dasharray': [3, 2] },
    },
  ]
  base.splice(labels < 0 ? base.length : labels, 0, ...routeLayers)
  return base
}

function destinationCode(destination: string) {
  const place = destination
    .replace(/^part route\s*[-–—]\s*/i, '')
    .replace(/^city centre\b/i, 'Edinburgh')
  return place.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase()
}

type BusMapProps = {
  buses: readonly BusPosition[]
  selectedStopId: string
  onStopSelect: (id: string) => void
}

export default function BusMap({ buses, selectedStopId, onStopSelect }: BusMapProps) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef(new Map<string, Marker>())
  const stopMarkersRef = useRef(new Map<string, Marker>())
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const element = container.current
    if (!element) return

    const basemap = new URL(`${import.meta.env.BASE_URL}basemap/`, window.location.href).href
    let map: MapLibreMap

    try {
      map = new MapLibreMap({
        container: element,
        bounds: winchburghBounds,
        fitBoundsOptions: { padding: 24 },
        maxBounds: panBounds,
        maxZoom: 18,
        renderWorldCopies: false,
        scrollZoom: false,
        dragRotate: false,
        pitchWithRotate: false,
        attributionControl: { compact: false },
        style: {
          version: 8,
          glyphs: `${basemap}fonts/{fontstack}/{range}.pbf`,
          sprite: `${basemap}sprites/light`,
          sources: {
            routes: {
              type: 'geojson',
              data: new URL('../routes.geojson', basemap).href,
              attribution: 'Routes: <a href="https://bustimes.org/services/x19-winchburgh-edinburgh">Bustimes</a> · <a href="https://www.mcgillsscotlandeast.co.uk/services/MBLB/X38">Midland Bluebird</a>',
            },
            basemap: {
              type: 'vector',
              tiles: [`${basemap}tiles/{z}/{x}/{y}.mvt`],
              bounds: basemapBounds,
              minzoom: 8,
              maxzoom: 15,
              attribution: '<a href="https://protomaps.com/">Protomaps</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
            },
          },
          layers: mapLayers(),
        },
      })
    } catch {
      let cancelled = false
      queueMicrotask(() => {
        if (!cancelled) setUnavailable(true)
      })
      return () => { cancelled = true }
    }

    map.addControl(new NavigationControl({ showCompass: false }))
    map.touchZoomRotate.disableRotation()
    map.on('rotate', () => {
      element.style.setProperty('--map-bearing', `${map.getBearing()}deg`)
    })
    mapRef.current = map

    const stopMarkers = stopMarkersRef.current
    for (const stop of winchburghStops) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'stop-marker'
      button.title = stop.name
      button.setAttribute('aria-label', stop.name)
      button.setAttribute('aria-controls', 'stop-departures')
      button.addEventListener('click', () => onStopSelect(stop.id))
      const marker = new Marker({ element: button }).setLngLat(stop.coordinates).addTo(map)
      stopMarkers.set(stop.id, marker)
    }

    const markers = markersRef.current
    return () => {
      for (const marker of stopMarkers.values()) marker.remove()
      stopMarkers.clear()
      for (const marker of markers.values()) marker.remove()
      markers.clear()
      map.remove()
      mapRef.current = null
    }
  }, [onStopSelect])

  useEffect(() => {
    for (const [id, marker] of stopMarkersRef.current) {
      marker.getElement().setAttribute('aria-pressed', String(id === selectedStopId))
    }
  }, [selectedStopId, onStopSelect])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const markers = markersRef.current
    const active = new Set<string>()

    for (const bus of buses) {
      const key = `${bus.route}:${bus.id}`
      const code = bus.destination ? destinationCode(bus.destination) : ''
      const markerLabel = code.length === 3 ? `${bus.route} ${code}` : bus.route
      const preposition = bus.route === 'X38' ? 'towards' : 'to'
      const destination = bus.destination ? ` ${preposition} ${bus.destination}` : ''
      let marker = markers.get(key)

      if (!marker) {
        const element = document.createElement('button')
        element.type = 'button'
        element.className = 'bus-marker'
        element.dataset.route = bus.route
        marker = new Marker({ element })
          .setLngLat([bus.longitude, bus.latitude])
          .setPopup(new Popup({ offset: 21, closeButton: false }))
          .addTo(map)
        markers.set(key, marker)
      }

      active.add(key)
      marker.setLngLat([bus.longitude, bus.latitude])
      const button = marker.getElement()
      button.textContent = markerLabel
      let direction = ''
      if (bus.heading !== undefined) {
        const arrow = document.createElement('span')
        arrow.className = 'bus-heading'
        arrow.style.setProperty('--heading', `${bus.heading}deg`)
        button.append(arrow)
        direction = ` · heading ${Math.round(bus.heading)}°`
      }
      button.setAttribute('aria-label', `${markerLabel}${destination} · ${bus.name}${direction}`)
      marker.getPopup().setText(`${bus.route}${destination} · ${bus.name}`)
    }

    for (const [key, marker] of markers) {
      if (active.has(key)) continue
      marker.remove()
      markers.delete(key)
    }
  }, [buses, onStopSelect])

  return (
    <section className="bus-map" aria-label="Map of buses and bus stops">
      <div className="bus-map-canvas" ref={container} hidden={unavailable} />
      {!unavailable && (
        <div className="route-key">
          <span>X19</span>
          <span>X38</span>
        </div>
      )}
      {unavailable && <p className="map-unavailable" role="status">The map couldn’t load. Choose a stop below to see departures.</p>}
    </section>
  )
}
