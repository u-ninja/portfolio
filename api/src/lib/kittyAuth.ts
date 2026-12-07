import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'

const DAY = 86_400_000
const TTL = 30 * DAY

// Compare on the last 10 digits so "+91 98765 43210" and "9876543210" are the same number.
export const normalizePhone = (s: string) => s.replace(/\D/g, '').slice(-10)

export const allowedPhones = () =>
	(env.KITTY_PHONES ?? '').split(',').map(normalizePhone).filter((p) => p.length === 10)

export const kittyConfigured = () => allowedPhones().length === 2 && !!env.KITTY_TOKEN_SECRET && !!env.KITTY_PROXY_KEY

export function proxyKeyOk(given: unknown): boolean {
	if (typeof given !== 'string' || !env.KITTY_PROXY_KEY) return false
	const a = Buffer.from(given), b = Buffer.from(env.KITTY_PROXY_KEY)
	return a.length === b.length && timingSafeEqual(a, b)
}

const sign = (payload: string) => createHmac('sha256', env.KITTY_TOKEN_SECRET ?? '').update(payload).digest('base64url')

export const issueToken = (slot: number) => {
	const payload = `${slot}.${Date.now() + TTL}`
	return `${payload}.${sign(payload)}`
}

// Returns the slot (0 or 1) the token was issued for, or null if it is forged or expired.
export function verifyToken(token: string): number | null {
	const [slot, exp, mac] = token.split('.')
	if (!slot || !exp || !mac) return null
	const expected = Buffer.from(sign(`${slot}.${exp}`))
	const given = Buffer.from(mac)
	if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
	if (Number(exp) < Date.now() || (slot !== '0' && slot !== '1')) return null
	return Number(slot)
}
