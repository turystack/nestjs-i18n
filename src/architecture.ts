import { i18nArchitectureRegistry } from '@/i18n.module.js'

/**
 * What the translations say about themselves, for a project's architecture
 * document: the locales `I18nModule.forRoot` declared in this process (a
 * plain object; a factory's are only known at boot), and which one is the
 * fallback. Plain data, never a message.
 */

/** The package that describes the section. */
export const I18N_ARCHITECTURE_SOURCE = '@turystack/nestjs-i18n'

export type ArchitectureContext = {
	appDir?: string
	root?: string
}

export type ArchitectureItem = {
	id: string
} & Record<string, unknown>

export type ArchitectureSection<
	Item extends ArchitectureItem = ArchitectureItem,
> = {
	items: Item[]
	meta?: Record<string, unknown>
	section: string
	source: string
	version: 1
}

/** One locale the app serves. */
export type I18nArchitectureLocale = {
	/** The fallback of some `forRoot` of the process. */
	fallback: boolean
	/** The locale, spelled as `locales` spells it: `pt-br`. */
	id: string
}

/** The `i18n` section: every locale, sorted. */
export function describeI18nArchitecture(
	_context: ArchitectureContext = {},
): ArchitectureSection<I18nArchitectureLocale>[] {
	const { fallbacks, locales } = i18nArchitectureRegistry()
	if (locales.length === 0) {
		return []
	}
	return [
		{
			items: [
				...locales,
			]
				.sort((a, b) => a.localeCompare(b))
				.map((id) => ({
					fallback: fallbacks.includes(id),
					id,
				})),
			section: 'i18n',
			source: I18N_ARCHITECTURE_SOURCE,
			version: 1,
		},
	]
}

/** Every section this package describes — the collector's entry point. */
export const describeArchitecture = describeI18nArchitecture

/** Empties the registry. For tests only. */
export function resetI18nArchitecture(): void {
	const registry = i18nArchitectureRegistry()
	registry.fallbacks.length = 0
	registry.locales.length = 0
}
