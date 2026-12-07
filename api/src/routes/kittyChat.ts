import type { OutgoingHttpHeaders } from 'node:http'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { pool } from '../lib/db.js'
import { LAST_KEY, redis } from '../lib/redis.js'
import { publish, subscribe } from '../lib/bus.js'
import { allowedPhones, issueToken, kittyConfigured, normalizePhone, proxyKeyOk, verifyToken } from '../lib/kittyAuth.js'

type Row = { id: string; sender: number; iv: string; ct: string; created_at: Date }
const toMessage = (r: Row) => ({ id: Number(r.id), sender: r.sender, iv: r.iv, ct: r.ct, at: r.created_at.toISOString() })

// 20 login tries per number per 10 minutes, in memory (a restart resets it)
const tries = new Map<string, number[]>()
function tooManyLogins(phone: string) {
	const now = Date.now()
	if (tries.size > 1000) tries.clear() // junk numbers must not grow this without bound
	const recent = (tries.get(phone) ?? []).filter((t) => now - t < 600_000)
	recent.push(now)
	tries.set(phone, recent)
	return recent.length > 20
}

const base64 = { type: 'string', pattern: '^[A-Za-z0-9+/]+={0,2}$' } as const

export async function kittyChatRoutes(app: FastifyInstance) {
	app.addHook('onRequest', async (req, reply) => {
		if (!kittyConfigured()) return reply.code(503).send({ error: { code: 'NOT_CONFIGURED', message: 'Chat is not set up.' } })
		// only the site's server-side proxy may call these routes
		if (!proxyKeyOk(req.headers['x-proxy-key'])) return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Forbidden.' } })
	})

	const slotOf = (req: FastifyRequest) => {
		const header = req.headers.authorization ?? ''
		return header.startsWith('Bearer ') ? verifyToken(header.slice(7)) : null
	}

	// Only the two numbers in KITTY_PHONES get a token. The same message for "not allowed" and "typo" gives nothing away.
	app.post<{ Body: { phone: string } }>(
		'/chat/login',
		{
			config: { rateLimit: false }, // limited per phone number below: every request shares one source address
			schema: { body: { type: 'object', required: ['phone'], properties: { phone: { type: 'string', maxLength: 30 } }, additionalProperties: false } },
		},
		async (req, reply) => {
			const phone = normalizePhone(req.body.phone)
			if (tooManyLogins(phone)) return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many tries. Wait a few minutes.' } })
			const slot = allowedPhones().indexOf(phone)
			if (slot === -1) return reply.code(401).send({ error: { code: 'DENIED', message: 'This number is not allowed in.' } })
			return { token: issueToken(slot), me: slot }
		},
	)

	// Without ?after= you get the latest 200; with it, only what is newer (the page polls this).
	app.get<{ Querystring: { after?: number } }>(
		'/chat/messages',
		{ config: { rateLimit: { max: 300, timeWindow: '1 minute' } }, schema: { querystring: { type: 'object', properties: { after: { type: 'integer', minimum: 0 } } } } },
		async (req, reply) => {
			if (slotOf(req) === null) return reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'Log in again.' } })
			const { after } = req.query
			// Nothing newer than the client already has? Answer from Redis and leave Postgres alone.
			if (after !== undefined && redis) {
				const last = await redis.get(LAST_KEY).catch(() => null)
				if (last !== null && Number(last) <= after) return { messages: [] }
			}
			const { rows } =
				after === undefined
					? await pool.query<Row>('select * from (select * from kitty_messages order by id desc limit 200) t order by id')
					: await pool.query<Row>('select * from kitty_messages where id > $1 order by id limit 200', [after])
			return { messages: rows.map(toMessage) }
		},
	)

	app.post<{ Body: { iv: string; ct: string } }>(
		'/chat/messages',
		{
			config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
			schema: {
				body: {
					type: 'object',
					required: ['iv', 'ct'],
					properties: { iv: { ...base64, maxLength: 24 }, ct: { ...base64, maxLength: 12_000 } },
					additionalProperties: false,
				},
			},
		},
		async (req, reply) => {
			const slot = slotOf(req)
			if (slot === null) return reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'Log in again.' } })
			const { rows } = await pool.query<Row>('insert into kitty_messages (sender, iv, ct) values ($1, $2, $3) returning *', [slot, req.body.iv, req.body.ct])
			await redis?.set(LAST_KEY, rows[0]!.id, 'EX', 60).catch(() => {})
			const message = toMessage(rows[0]!)
			publish({ type: 'message', message })
			return message
		},
	)

	// Changing the secret word makes every old message unreadable, so it clears the history first.
	app.delete('/chat/messages', { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req, reply) => {
		const slot = slotOf(req)
		if (slot === null) return reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'Log in again.' } })
		await pool.query('delete from kitty_messages')
		await redis?.del(LAST_KEY).catch(() => {})
		publish({ type: 'reset', sender: slot })
		return reply.code(204).send()
	})

	// "is typing…": never stored, only passed on to whoever is listening
	app.post<{ Body: { typing: boolean } }>(
		'/chat/typing',
		{
			config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
			schema: { body: { type: 'object', required: ['typing'], properties: { typing: { type: 'boolean' } }, additionalProperties: false } },
		},
		async (req, reply) => {
			const slot = slotOf(req)
			if (slot === null) return reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'Log in again.' } })
			publish({ type: 'typing', sender: slot, typing: req.body.typing })
			return reply.code(204).send()
		},
	)

	// Live push (server-sent events). The page reads this with fetch so it can send the Authorization header.
	app.get('/chat/stream', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
		if (slotOf(req) === null) return reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'Log in again.' } })
		reply.hijack() // we own the socket from here; the CORS and security headers set so far are copied over by hand
		const res = reply.raw
		res.writeHead(200, {
			...(reply.getHeaders() as OutgoingHttpHeaders),
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache, no-transform',
			connection: 'keep-alive',
			'x-accel-buffering': 'no',
		})
		res.write('retry: 2000\n\n')
		const off = subscribe((e) => res.write(`data: ${JSON.stringify(e)}\n\n`))
		const beat = setInterval(() => res.write(': ping\n\n'), 20_000) // keeps proxies from closing an idle stream
		req.raw.on('close', () => { clearInterval(beat); off() })
	})
}
