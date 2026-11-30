import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateConfig, BRIDGES } from '../src/config.js'

const key = 'k'.repeat(32)

test('accepts a valid config and fills the default port', () => {
	const r = validateConfig({ bridge: 'crewControl', host: '192.168.1.20', port: 0, key })
	assert.deepEqual(r, {
		ok: true,
		bridge: 'crewControl',
		host: '192.168.1.20',
		port: BRIDGES.crewControl.defaultPort,
		key,
	})
})

test('keeps an explicit port', () => {
	assert.equal(validateConfig({ bridge: 'video', host: 'stage-pc.local', port: 6000, key }).port, 6000)
})

test('refuses an unknown Bridge, empty host, bad port and short key', () => {
	assert.equal(validateConfig({ bridge: 'nope', host: 'a', key }).ok, false)
	assert.equal(validateConfig({ bridge: 'video', host: ' ', key }).ok, false)
	assert.equal(validateConfig({ bridge: 'video', host: 'a', port: 70000, key }).ok, false)
	assert.equal(validateConfig({ bridge: 'video', host: 'a', key: 'short' }).ok, false)
	assert.equal(validateConfig(undefined).ok, false)
})

test('refuses a host with a URL or path in it', () => {
	assert.equal(validateConfig({ bridge: 'video', host: 'http://evil/x', key }).ok, false)
})

test('never echoes the key in an error', () => {
	const secret = 'S3CRET-not-valid!'
	const r = validateConfig({ bridge: 'video', host: 'a', key: secret })
	assert.equal(r.ok, false)
	assert.ok(!r.error.includes(secret))
})
