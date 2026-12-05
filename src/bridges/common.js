// Shared bits of the Bridge definitions. A definition is plain data: `actions` (each with `run(ctx, options)`), `feedbacks` (each with `test(ctx, options)` and a style), `variables`
// (each with `value(ctx)`) and `presets`. `ctx` is { client, state, session, now }: `state` is the last state the Bridge sent, `session` is what the module remembers for this connection
// (the arm token of a two-step GO, and when it ends). Nothing here knows about Companion, so every one of them is tested against a mock Bridge.

export const RED = 0xcc0000
export const AMBER = 0xcc7a00
export const GREEN = 0x00802b
export const WHITE = 0xffffff
export const BLACK = 0x000000
export const GREY = 0x333333

export const onOff = [
	{ id: 'on', label: 'On' },
	{ id: 'off', label: 'Off' },
]

/** Is the module's own arm token still good? @param {{ armToken?: string | null, armUntil?: number }} session */
export function armLive(session, now = Date.now()) {
	return Boolean(session.armToken) && now < (session.armUntil ?? 0)
}

/** Remembers an arm token the Bridge gave, for as long as the Bridge says it lives. */
export function remember(session, token, ttlMs, now = Date.now()) {
	session.armToken = token
	session.armUntil = now + Math.max(0, Math.min(ttlMs, 60_000))
}

/** Takes the token for one use: it is gone afterwards, whatever the Bridge answers (every token is single use). */
export function spend(session, now = Date.now()) {
	const token = armLive(session, now) ? session.armToken : null
	session.armToken = null
	session.armUntil = 0
	return token
}

export function needArm() {
	const error = new Error('Press the Arm button first, then GO within a few seconds.')
	error.name = 'BridgeError'
	return error
}

export const text = (value, max = 300) => String(value ?? '').slice(0, max)
export const whole = (value, min, max) => {
	// null, an empty text and a true or false are not numbers, whatever Number() makes of them
	if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null
	const n = Number(value)
	return Number.isInteger(n) && n >= min && n <= max ? n : null
}
