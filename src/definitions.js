// Turns one Bridge definition (src/bridges/*.js) into what Companion wants: action, feedback and variable definitions and presets. No Companion import: the callbacks take the
// connection's context from `getCtx()`, so a test can call every one of them against a mock Bridge.

/** @param {any} def one of DEFINITIONS @param {() => any} getCtx @param {{ afterAction?: (id: string, error?: Error) => void }} [hooks] */
export function buildDefinitions(def, getCtx, hooks = {}) {
	const actions = {}
	for (const a of def.actions) {
		actions[a.id] = {
			name: a.name,
			options: a.options,
			callback: async (event) => {
				try {
					await a.run(getCtx(), event?.options ?? {})
					hooks.afterAction?.(a.id)
				} catch (error) {
					hooks.afterAction?.(a.id, error)
					throw error
				}
			},
		}
	}
	const feedbacks = {}
	for (const f of def.feedbacks) {
		feedbacks[f.id] = {
			type: 'boolean',
			name: f.name,
			options: f.options,
			defaultStyle: f.style,
			callback: (event) => Boolean(f.test(getCtx(), event?.options ?? {})),
		}
	}
	const variables = Object.fromEntries(def.variables.map((v) => [v.id, { name: v.name }]))
	const values = () => Object.fromEntries(def.variables.map((v) => [v.id, v.value(getCtx())]))
	const presetMap = {}
	for (const p of def.presets) {
		presetMap[p.id] = {
			type: 'simple',
			name: p.name,
			style: p.style,
			steps: [{ down: p.down, up: [] }],
			feedbacks: p.feedbacks,
		}
	}
	const structure = [
		{
			id: def.id,
			name: def.label,
			definitions: [
				{ id: `${def.id}_buttons`, type: 'simple', name: def.label, presets: def.presets.map((p) => p.id) },
			],
		},
	]
	return { actions, feedbacks, variables, values, presets: presetMap, structure }
}
