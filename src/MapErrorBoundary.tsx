import { Component, type ReactNode } from 'react'

export default class MapErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <p className="map-message" role="status">
          The map couldn’t load. Choose a stop below to see departures.
        </p>
      )
    }
    return this.props.children
  }
}
