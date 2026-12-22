import type { Network } from './types'

export const NETWORK_CACHE_KEY = 'travel-buddy:transit-network:v1'

/** Validate cached public route data before using it in an offline planner. No user location is stored. */
export function parseNetworkCache(raw: string | null): Network | null {
  if (!raw) return null
  try {
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object') return null
    const network = data as Partial<Network>
    if (!Array.isArray(network.points) || !Array.isArray(network.legs)) return null
    return network as Network
  } catch {
    return null
  }
}
