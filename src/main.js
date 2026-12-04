import { InstanceBase, InstanceStatus } from '@companion-module/base'
import { UpgradeScripts } from './upgrades.js'
import { getConfigFields, validateConfig } from './config.js'
import { describeTarget } from './bridgeApi.js'

export { UpgradeScripts }

export default class StageRageInstance extends InstanceBase {
	async init(config) {
		await this.configUpdated(config)
	}

	async configUpdated(config) {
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
		this.target = result
		// The Bridge clients come next; until then the connection only checks its settings.
		this.updateStatus(InstanceStatus.Ok)
		this.setActionDefinitions({})
		this.setFeedbackDefinitions({})
		this.setVariableDefinitions({})
	}

	async destroy() {
		this.target = undefined
	}

	getConfigFields() {
		return getConfigFields()
	}
}
