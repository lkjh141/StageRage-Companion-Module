// The workflow rules that keep a release safe, pinned so a later edit cannot loosen them quietly. Plain text checks, no YAML library (the module has no
// dependency for it). Each rule is a sentence in the title of its test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, '.github', 'workflows')
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.yml'))
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8')

/** { name: block text } for each job of a workflow. */
function jobs(text) {
	const body = text.slice(text.indexOf('\njobs:\n') + 6)
	const marks = [...body.matchAll(/^ {2}([a-z][a-z0-9-]*):\n/gm)].map((m) => ({
		name: m[1],
		at: m.index,
		end: m.index + m[0].length,
	}))
	return Object.fromEntries(
		marks.map((mark, i) => [mark.name, body.slice(mark.end, i + 1 < marks.length ? marks[i + 1].at : body.length)]),
	)
}

test('every action is pinned to a full commit SHA with a version comment', () => {
	for (const f of files)
		for (const line of read(f).split('\n')) {
			const m = /^\s*(?:- )?uses:\s*(\S+)(.*)$/.exec(line)
			if (!m || m[1].startsWith('./')) continue
			assert.match(m[1], /@[0-9a-f]{40}$/, `${f}: ${m[1]} is not pinned to a SHA`)
			assert.match(m[2], /#\s*v\d/, `${f}: ${m[1]} has no version comment`)
		}
})

test('every job has a timeout, and no workflow grants a write permission at the top', () => {
	for (const f of files) {
		const text = read(f)
		assert.doesNotMatch(
			text.split('\njobs:\n')[0],
			/^permissions:[ \t]*\n(?:[ \t]*\n|[ \t]+\S.*\n)*?[ \t]+\w[\w-]*: write/m,
			`${f}: top-level write permission`,
		)
		for (const [name, block] of Object.entries(jobs(text)))
			assert.match(block, /^ {4}timeout-minutes: \d+/m, `${f}: job ${name} has no timeout`)
	}
})

test('every checkout drops the credentials unless a later step needs them', () => {
	for (const f of files)
		for (const [name, block] of Object.entries(jobs(read(f)))) {
			for (const m of block.matchAll(/uses: actions\/checkout@[0-9a-f]{40}[^\n]*\n((?: {8,}.*\n?)*)/g))
				assert.match(m[1], /persist-credentials: false/, `${f}: job ${name} keeps the checkout credentials`)
		}
})

test('harden-runner (audit only) is the first step of every job', () => {
	for (const f of files)
		for (const [name, block] of Object.entries(jobs(read(f)))) {
			const steps = block.slice(block.indexOf('    steps:\n') + 11)
			assert.match(
				steps.trimStart(),
				/^- name: Watch the runner's network connections[^\n]*\n\s+uses: step-security\/harden-runner@[0-9a-f]{40} # v\d/,
				`${f}: job ${name} does not start with harden-runner`,
			)
			assert.match(
				steps.slice(0, steps.indexOf('egress-policy:') + 30),
				/egress-policy: audit/,
				`${f}: job ${name} is not audit-only`,
			)
		}
})

test('the gates: `Verified` needs every blocking job of ci.yml, `Security verified` every job of security.yml, and neither can be skipped', () => {
	for (const [file, label, report] of [
		['ci.yml', 'Verified', ['base-versions']],
		['security.yml', 'Security verified', []],
	]) {
		const all = jobs(read(file))
		const block = all.verified
		assert.match(block, new RegExp(`^ {4}name: ${label}$`, 'm'))
		assert.match(block, /^ {4}if: \$\{\{ always\(\) \}\}$/m, `${file}: the gate must run even when a job fails`)
		const needs = /^ {4}needs: \[(.*)\]$/m
			.exec(block)[1]
			.split(',')
			.map((s) => s.trim())
		assert.deepEqual(
			needs.sort(),
			Object.keys(all)
				.filter((j) => j !== 'verified' && !report.includes(j))
				.sort(),
			`${file}: the gate misses a job`,
		)
		assert.match(block, /jq -e 'all\(\.\[\]; \.result == "success" or \.result == "skipped"\)'/)
	}
	assert.match(
		jobs(read('ci.yml'))['base-versions'],
		/^ {4}continue-on-error: true$/m,
		'the base-version job reports and never blocks',
	)
})

test('the existing required check names are unchanged', () => {
	const ci = jobs(read('ci.yml'))
	assert.match(ci.build, /^ {4}name: Lint, test and package$/m)
	assert.match(ci.audit, /^ {4}name: Dependency audit$/m)
	const security = read('security.yml')
	for (const name of [
		'Secret scan (gitleaks)',
		'Workflow lint (zizmor)',
		'CodeQL (${{ matrix.language }})',
		'Dependency review',
	])
		assert.ok(security.includes(`name: ${name}`), `security.yml lost the check "${name}"`)
})

test('the unit tests run on Node 22 and 24', () => {
	const tests = jobs(read('ci.yml')).tests
	assert.match(tests, /node: \['22\.x', '24\.x'\]/)
	assert.match(tests, /yarn test/)
})

test('a published release is read back and checked: same bytes as the build, its SHA-256, its build provenance', () => {
	const verify = jobs(read('release.yml'))['verify-published']
	assert.match(verify, /^ {4}needs: \[build, publish\]$/m)
	for (const part of ['gh release download', 'cmp ', 'sha256sum -c SHA256SUMS.txt', 'gh attestation verify'])
		assert.ok(verify.includes(part), `verify-published lost: ${part}`)
})

test('no workflow touches a host outside the repository: the only network calls are the pinned tools in the lint job', () => {
	for (const f of files) {
		if (f === 'security.yml') continue
		assert.doesNotMatch(read(f), /\bcurl\b|\bwget\b/, `${f} fetches something with curl or wget`)
	}
	const lint = jobs(read('security.yml'))['workflow-lint']
	assert.match(lint, /sha256sum --check --strict/, 'the downloaded lint tools are checksum-verified')
})

test('only the report-only base-version job may change the lockfile; every other install is immutable', () => {
	for (const f of files)
		for (const [name, block] of Object.entries(jobs(read(f)))) {
			const installs = [...block.matchAll(/yarn install[^\n]*/g)].map((m) => m[0])
			for (const line of installs) {
				if (line.includes('--no-immutable')) {
					assert.equal(
						`${f}:${name}`,
						'ci.yml:base-versions',
						`${f}:${name} may not install without the lockfile check: ${line}`,
					)
					assert.match(block, /continue-on-error: true/, 'the job that changes the lockfile stays report only')
				} else assert.match(line, /--immutable/, `${f}:${name}: ${line} must be immutable`)
			}
		}
})
