import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyHost } from '../src/client/addressPolicy.js'

test('local and private addresses are accepted, with their kind', () => {
	for (const [host, kind] of [
		['127.0.0.1', 'loopback'],
		['127.9.9.9', 'loopback'],
		['localhost', 'loopback'],
		['::1', 'loopback'],
		['[::1]', 'loopback'],
		['10.1.2.3', 'private'],
		['172.16.0.1', 'private'],
		['172.31.255.255', 'private'],
		['192.168.0.9', 'private'],
		['169.254.1.1', 'private'],
		['fd12:3456::1', 'private'],
		['fe80::1', 'private'],
		['stage-pc', 'private'],
		['stage-pc.local', 'private'],
		['rack.lan', 'private'],
		['a.b.internal', 'private'],
		['x.home.arpa', 'private'],
	]) {
		assert.equal(classifyHost(host), kind, host)
	}
})

test('public addresses, ordinary domain names and malformed text are refused', () => {
	for (const host of [
		'8.8.8.8',
		'1.1.1.1',
		'172.15.0.1',
		'172.32.0.1',
		'192.167.0.1',
		'11.0.0.1',
		'example.com',
		'stagerage.online',
		'a.b.c.de',
		'2001:db8::1',
		'999.1.1.1',
		'1.2.3',
		'',
		undefined,
		null,
		'http://127.0.0.1',
		'127.0.0.1/x',
		'host name',
		'fd12::g',
	]) {
		assert.equal(classifyHost(host), null, String(host))
	}
})
