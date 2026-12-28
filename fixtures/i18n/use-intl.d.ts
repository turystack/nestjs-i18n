import type { Locale, Messages } from './index.js'

declare module 'use-intl/core' {
	interface AppConfig {
		Locale: Locale
		Messages: Messages
	}
}
