import http from 'node:http'

// A stand-in for a Bridge's control listener (packages/bridge-core/controlListener.js in StageRage): same routes, same refusals, same wording, on a real
// socket on 127.0.0.1. Every refusal of a key is the same 401 so a probe learns nothing, as in the real listener.

export const STATES = {
	crewControl: { session: 'live', crew: 4, alerts: { open: 0 } },
	video: { running: true, outputs: [{ kind: 'ndi', name: 'Stage' }], fps: 50 },
	timecode: {
		source: 'internal',
		status: 'running',
		running: true,
		rateId: '25',
		frame: 90000,
		text: '01:00:00:00',
		showLock: false,
		goPending: false,
	},
	lightMusic: { running: true, cueList: 'Show', cue: 12, safety: { flashLimitHz: 3 } },
}

/** @param {{ key: string, scopes?: string[], state?: object, mode?: string }} options */
export async function startMockBridge({ key, scopes = ['read'], state = STATES.timecode, mode = 'normal' }) {
	const seen = []
	const sockets = new Set()
	const server = http.createServer((req, res) => {
		seen.push({ method: req.method, url: req.url, headers: req.headers })
		const reply = (status, body, headers = {}) => {
			res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
			res.end(typeof body === 'string' ? body : JSON.stringify(body))
		}
		if (mode === 'hang') return // never answers
		if (mode === 'redirect') return reply(302, '', { Location: 'http://example.invalid/steal' })
		if (mode === 'badjson') return reply(200, 'not json at all')
		if (mode === 'huge') return reply(200, JSON.stringify({ ok: true, state: { blob: 'x'.repeat(2 * 1024 * 1024) } }))
		if (mode === 'busy') return reply(429, { ok: false, error: 'Too many requests.' }, { 'Retry-After': '1' })
		if (req.headers.origin) return reply(403, { ok: false, error: 'Web pages cannot use this.' })
		const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''))
		if (!m || m[1] !== key) return reply(401, { ok: false, error: 'A valid key is required.' })
		if (req.method === 'GET' && req.url === '/v1/state') {
			if (!scopes.includes('read'))
				return reply(403, { ok: false, error: 'This key does not have the "read" permission.' })
			return reply(200, { ok: true, state })
		}
		return reply(404, { ok: false, error: 'Not found.' })
	})
	server.on('connection', (socket) => {
		sockets.add(socket)
		socket.on('close', () => sockets.delete(socket))
	})
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
	return {
		port: server.address().port,
		seen,
		openSockets: () => sockets.size,
		close: () =>
			new Promise((resolve) => {
				for (const s of sockets) s.destroy()
				server.close(resolve)
			}),
	}
}
