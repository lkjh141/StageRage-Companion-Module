import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BridgeError, createClient, planConnection } from '../src/client/bridgeClient.js'
import { KEY, startMock } from './mockBridge.js'

test('state and post send the key as a bearer token and the body as JSON', async () => {
	const mock = await startMock({
		state: { ok: true, state: { running: true } },
		routes: { '/v1/safe/stop': () => ({ body: { running: false } }) },
	})
	try {
		const client = createClient({ host: '127.0.0.1', port: mock.port, key: KEY })
		assert.deepEqual(await client.state(), { running: true })
		assert.equal((await client.post('/v1/safe/stop', { a: 1 })).running, false)
		assert.deepEqual(mock.calls[0], { method: 'POST', path: '/v1/safe/stop', body: { a: 1 }, auth: `Bearer ${KEY}` })
	} finally {
		await mock.stop()
	}
})

test('a refusal becomes an error a person can act on, with the status and the code, and the key is never in it', async () => {
	const mock = await startMock({
		routes: {
			'/v1/a': () => ({ status: 403, body: {} }),
			'/v1/b': () => ({ status: 423, body: { error: 'The show lock is on.', code: 'SR-LOCK' } }),
			'/v1/c': () => ({ status: 429, body: { error: 'go_too_soon', retryInMs: 400 } }),
			'/v1/d': () => ({ status: 409, body: { error: 'x'.repeat(500) } }),
		},
	})
	try {
		const client = createClient({ host: '127.0.0.1', port: mock.port, key: KEY })
		const take = async (path) => {
			try {
				await client.post(path, {})
			} catch (error) {
				return error
			}
			return null
		}
		const a = await take('/v1/a')
		assert.ok(a instanceof BridgeError)
		assert.equal(a.status, 403)
		assert.match(a.message, /not allowed to do that/)
		const b = await take('/v1/b')
		assert.equal(b.status, 423)
		assert.equal(b.code, 'SR-LOCK')
		assert.equal(b.message, 'The show lock is on.')
		const c = await take('/v1/c')
		assert.equal(c.retryInMs, 400)
		assert.equal((await take('/v1/d')).message.length, 200, 'a long answer is cut')
		assert.equal((await take('/v1/missing')).status, 404)
		for (const error of [a, b, c]) assert.ok(!JSON.stringify(error).includes(KEY) && !error.message.includes(KEY))
	} finally {
		await mock.stop()
	}
})

test('a wrong key is a 401 with its own sentence', async () => {
	const mock = await startMock()
	try {
		const client = createClient({ host: '127.0.0.1', port: mock.port, key: 'z'.repeat(32) })
		await assert.rejects(
			client.state(),
			(error) => error.status === 401 && /did not accept the key/.test(error.message),
		)
	} finally {
		await mock.stop()
	}
})

test('a Bridge that is not there is "cannot be reached", not a crash', async () => {
	const client = createClient({ host: '127.0.0.1', port: 1, key: KEY })
	await assert.rejects(
		client.state(),
		(error) => error instanceof BridgeError && /cannot be reached/.test(error.message),
	)
})

test('the event stream is parsed into events, ignores what is not JSON, and ends once when closed', async () => {
	const mock = await startMock()
	try {
		const client = createClient({ host: '127.0.0.1', port: mock.port, key: KEY })
		const seen = []
		let closed = 0
		const stream = client.subscribe(
			(type, data) => seen.push([type, data]),
			() => {
				closed += 1
			},
		)
		for (let i = 0; i < 50 && mock.streams() === 0; i += 1) await new Promise((r) => setTimeout(r, 10))
		mock.emit('state', { a: 1 })
		mock.emit('position', { frame: 5 })
		for (let i = 0; i < 50 && seen.length < 3; i += 1) await new Promise((r) => setTimeout(r, 10))
		assert.deepEqual(seen, [
			['hello', { ok: true }],
			['state', { a: 1 }],
			['position', { frame: 5 }],
		])
		stream.close()
		stream.close()
		assert.equal(closed, 1)
	} finally {
		await mock.stop()
	}
})

test('a stream the Bridge refuses ends with its status', async () => {
	const mock = await startMock()
	try {
		const client = createClient({ host: '127.0.0.1', port: mock.port, key: 'y'.repeat(32) })
		const error = await new Promise((resolve) => client.subscribe(() => {}, resolve))
		assert.equal(error.status, 401)
	} finally {
		await mock.stop()
	}
})

test('the connection plan refuses a public address and plain HTTP to another computer before any request', () => {
	assert.throws(() => planConnection({ host: '8.8.8.8', port: 1, secure: true }), /never sent over the internet/)
	assert.throws(() => planConnection({ host: 'example.com', port: 1, secure: true }), /never sent over the internet/)
	assert.throws(() => planConnection({ host: '192.168.1.5', port: 1, secure: false }), /HTTPS only/)
	assert.deepEqual(planConnection({ host: '[::1]', port: 5, secure: false }), { secure: false, host: '::1', port: 5 })
	assert.deepEqual(planConnection({ host: '192.168.1.5', port: 5, secure: true }), {
		secure: true,
		host: '192.168.1.5',
		port: 5,
	})
	assert.throws(() => createClient({ host: '8.8.8.8', port: 80, key: KEY }), BridgeError)
})
