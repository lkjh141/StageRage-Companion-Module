import { InstanceBase, InstanceStatus } from '@companion-module/base'
import { UpgradeScripts } from './upgrades.js'
import { getConfigFields, validateConfig } from './config.js'
import { describeTarget } from './bridgeApi.js'
import { DEFINITIONS } from './bridges/index.js'
import { createClient } from './client/bridgeClient.js'
import { buildDefinitions } from './definitions.js'

export { UpgradeScripts }

const RETRY_MIN_MS = 2000
const RETRY_MAX_MS = 30000

export default class StageRageInstance extends InstanceBase {
	#client = null
	#events = null
	#retry = null
	#expiry = null
	#generation = 0
	#delay = RETRY_MIN_MS
	#built = null

	async init(config) {
		await this.configUpdated(config)
	}

	async configUpdated(config) {
		this.#stop()
		this.config = config
		const result = validateConfig(config)
		if (!result.ok) {
			this.updateStatus(InstanceStatus.BadConfig, result.error)
			return
		}
		// The key only goes to this computer or this network (see bridgeApi.js): a public address is a bad setting, said before anything is sent.
		const where = describeTarget(result)
		if (!where.ok) {
			this.updateStatus(InstanceStatus.BadConfig, where.error)
			return
		}
		const def = DEFINITIONS[result.bridge]
		try {
			this.#client = createClient(result)
		} catch (error) {
			this.updateStatus(InstanceStatus.BadConfig, error.message)
			return
		}
		this.target = { bridge: result.bridge, host: result.host, port: result.port }
		const self = this
		// What every action, feedback and variable reads: the last state the Bridge sent, and what this connection remembers (the arm token of a two-step GO).
		this.ctx = {
			client: this.#client,
			state: null,
			session: {},
			get now() {
				return Date.now()
			},
		}
		this.#built = buildDefinitions(def, () => self.ctx, { afterAction: () => self.#afterAction() })
		this.setActionDefinitions(this.#built.actions)
		this.setFeedbackDefinitions(this.#built.feedbacks)
		this.setVariableDefinitions(this.#built.variables)
		this.setPresetDefinitions(this.#built.structure, this.#built.presets)
		this.setVariableValues(this.#built.values())
		this.updateStatus(InstanceStatus.Connecting)
		this.#connect(++this.#generation, def)
	}

	async destroy() {
		this.#stop()
		this.target = undefined
	}

	getConfigFields() {
		return getConfigFields()
	}

	#stop() {
		this.#generation += 1
		clearTimeout(this.#retry)
		clearTimeout(this.#expiry)
		this.#retry = null
		this.#expiry = null
		try {
			this.#events?.close()
		} catch {
			/* already closed */
		}
		this.#events = null
		this.#client = null
		this.#delay = RETRY_MIN_MS
	}

	async #connect(generation, def) {
		if (generation !== this.#generation) return
		try {
			this.#apply(def, await this.#client.state())
			this.#delay = RETRY_MIN_MS
			this.#events = this.#client.subscribe(
				(type, data) => {
					if (generation === this.#generation) this.#apply(def, def.onEvent(this.ctx.state, type, data))
				},
				(error) => {
					if (generation === this.#generation) this.#lost(generation, def, error)
				},
			)
		} catch (error) {
			this.#lost(generation, def, error)
		}
	}

	#lost(generation, def, error) {
		if (generation !== this.#generation) return
		const status =
			error?.status === 401 || error?.status === 403
				? InstanceStatus.AuthenticationFailure
				: InstanceStatus.ConnectionFailure
		this.updateStatus(status, error?.message ?? 'The Bridge cannot be reached.')
		this.#retry = setTimeout(() => this.#connect(generation, def), this.#delay)
		this.#delay = Math.min(this.#delay * 2, RETRY_MAX_MS)
	}

	#apply(def, state) {
		this.ctx.state = state
		this.setVariableValues(this.#built.values())
		this.checkFeedbacks()
		this.updateStatus(InstanceStatus.Ok, def.describe(state))
	}

	// A GO that was armed stops being armed on its own: the buttons must show that without waiting for the next event.
	#afterAction() {
		this.setVariableValues(this.#built.values())
		this.checkFeedbacks()
		clearTimeout(this.#expiry)
		const until = this.ctx.session.armUntil ?? 0
		if (until > Date.now()) this.#expiry = setTimeout(() => this.checkFeedbacks(), until - Date.now() + 50)
	}
}
