import type { Messages } from './index.js'

// An app writes `declare module '@turystack/nestjs-i18n'`; inside the package
// the same interface is reached by its source path.
declare module '../../src/i18n.types.js' {
	interface I18nRegistry {
		messages: Messages
	}
}
