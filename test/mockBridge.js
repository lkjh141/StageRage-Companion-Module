// A mock Bridge control API for the tests: answers like the real ones (Authorization: Bearer, JSON bodies, /v1/state, /v1/events as server-sent events, the Bridges' refusal codes).
import http from 'node:http'

export const KEY = 'k'.repeat(32)

/** @param {{ state?: object, routes?: Record<string, (body: any, request: any) => { status?: number, body?: object }>, key?: string }} options */
export async function startMock({ state = { ok: true, state: {} }, routes = {}, key = KEY } = {}) {
	// A Map, so a request path such as /__proto__ or /constructor can never reach an inherited property.
	const table = new Map(Object.entries(routes))
	const calls = []
	const streams = new Set()
	const server = http.createServer((req, res) => {
		let text = ''
		req.on('data', (c) => {
			text += c
		})
		req.on('end', () => {
			const send = (status, body) => {
				res.writeHead(status, { 'Content-Type': 'application/json' })
				res.end(JSON.stringify(body))
			}
			if (req.headers.authorization !== `Bearer ${key}`) return send(401, { ok: false, error: 'Nope' })
			if (req.method === 'GET' && req.url === '/v1/state') return send(200, state)
			if (req.method === 'GET' && req.url === '/v1/events') {
				res.writeHead(200, { 'Content-Type': 'text/event-stream' })
				res.write('event: hello\ndata: {"ok":true}\n\n')
				streams.add(res)
				res.on('close', () => streams.delete(res))
				return undefined
			}
			let body
			try {
				body = text ? JSON.parse(text) : {}
			} catch {
				return send(400, { ok: false, error: 'Not JSON' })
			}
			calls.push({ method: req.method, path: req.url, body, auth: req.headers.authorization })
			const route = table.get(req.url)
			if (typeof route !== 'function') return send(404, { ok: false, error: 'Unknown command.' })
			const answer = route(body, req)
			return send(answer.status ?? 200, { ok: (answer.status ?? 200) < 300, ...answer.body })
		})
	})
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
	return {
		port: server.address().port,
		calls,
		emit: (type, data) => {
			for (const s of streams) s.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`)
		},
		streams: () => streams.size,
		stop: async () => {
			for (const s of streams) s.end()
			server.closeAllConnections?.()
			await new Promise((resolve) => server.close(resolve))
		},
	}
}
