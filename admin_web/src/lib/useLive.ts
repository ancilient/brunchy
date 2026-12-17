import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { API_URL, getAccessToken } from './api'

/**
 * Live bill updates. The backend joins admin sockets to the "admin" room and manager
 * sockets to "canteen:{id}" (PRD 8.1). Every bill event invalidates the given query keys.
 * Returns false while disconnected so callers fall back to polling (PRD 9).
 */
export function useLive(invalidate: readonly unknown[][]): boolean {
  const qc = useQueryClient()
  const [connected, setConnected] = useState(false)
  const keys = JSON.stringify(invalidate)

  useEffect(() => {
    const refresh = () => (JSON.parse(keys) as unknown[][]).forEach((k) => qc.invalidateQueries({ queryKey: k }))
    const socket = io(new URL(API_URL).origin, {
      auth: (cb) => cb({ token: getAccessToken() }),
      transports: ['websocket'],
    })
    socket.on('connect', () => { setConnected(true); refresh() })
    socket.on('disconnect', () => setConnected(false))
    socket.on('connect_error', () => setConnected(false))
    socket.on('bill.new', refresh)
    socket.on('bill.updated', refresh)
    return () => { socket.disconnect() }
  }, [qc, keys])

  return connected
}
