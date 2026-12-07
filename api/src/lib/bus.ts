import { EventEmitter } from 'node:events'
import { redis } from './redis.js'

export type ChatEvent =
	| { type: 'message'; message: { id: number; sender: number; iv: string; ct: string; at: string } }
	| { type: 'typing'; sender: number; typing: boolean }
	| { type: 'reset'; sender: number } // history cleared because the secret word changed

// Every open stream listens here. With Redis, events go through its pub/sub so any number of API
// instances stay in sync; without it, events stay in this process.
const CHANNEL = 'kitty:events'
const local = new EventEmitter().setMaxListeners(20)

if (redis) {
	const sub = redis.duplicate({ enableOfflineQueue: true })
	sub.on('error', () => {})
	sub.subscribe(CHANNEL).catch(() => {})
	sub.on('message', (_channel, raw) => {
		try { local.emit('event', JSON.parse(raw)) } catch { /* ignore malformed */ }
	})
}

export function publish(event: ChatEvent) {
	if (redis?.status === 'ready') {
		redis.publish(CHANNEL, JSON.stringify(event)).catch(() => local.emit('event', event))
	} else {
		local.emit('event', event)
	}
}

export function subscribe(fn: (e: ChatEvent) => void) {
	local.on('event', fn)
	return () => void local.off('event', fn)
}
