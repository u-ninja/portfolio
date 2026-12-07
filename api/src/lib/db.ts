import pg from 'pg'
import { env } from '../config/env.js'

export const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 5 })

// The chat only ever stores ciphertext: the key never leaves the two browsers.
export async function ensureChatTable() {
	await pool.query(`
		create table if not exists kitty_messages (
			id bigserial primary key,
			sender smallint not null,
			iv text not null,
			ct text not null,
			created_at timestamptz not null default now()
		)
	`)
}
