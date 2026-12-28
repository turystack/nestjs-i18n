import { type DynamicModule, Module } from '@nestjs/common'
import { ConfigService } from '@turystack/nestjs-config'

import { I18N_OPTIONS } from '@/i18n.constants.js'
import { validateOptions } from '@/i18n.options.js'
import { I18nService } from '@/i18n.service.js'
import type { I18nModuleOptions } from '@/i18n.types.js'

/** Options as a plain object, or a factory that reads `ConfigService`. */
type OptionsInput<T> = T | ((config: ConfigService) => T)

/**
 * The architecture document's registry: the locales every `forRoot` given a
 * plain object declared in this process, and their fallbacks — on
 * `globalThis` under a `Symbol.for` key, so every copy of this package (and
 * `@turystack/nestjs-notifications`, which reads `locales` to say which
 * languages its templates go out in) sees the same one. A factory's
 * locales are only known at boot and are not recorded. `./architecture`
 * describes it.
 */
export type I18nArchitectureRegistry = {
	fallbacks: string[]
	locales: string[]
}

const ARCHITECTURE_REGISTRY = Symbol.for('@turystack/nestjs-i18n:architecture')

export function i18nArchitectureRegistry(): I18nArchitectureRegistry {
	const scope = globalThis as Record<
		symbol,
		I18nArchitectureRegistry | undefined
	>
	scope[ARCHITECTURE_REGISTRY] ??= {
		fallbacks: [],
		locales: [],
	}
	return scope[ARCHITECTURE_REGISTRY]
}

/** Never throws: describing is a side note of the registration. */
function recordI18nLocales(options: unknown): void {
	try {
		if (typeof options !== 'object' || options === null) {
			return
		}
		const { fallback, locales } = options as Partial<I18nModuleOptions>
		const registry = i18nArchitectureRegistry()
		for (const locale of Array.isArray(locales) ? locales : []) {
			if (typeof locale === 'string' && !registry.locales.includes(locale)) {
				registry.locales.push(locale)
			}
		}
		if (
			typeof fallback === 'string' &&
			!registry.fallbacks.includes(fallback)
		) {
			registry.fallbacks.push(fallback)
		}
	} catch {
		// Never the registration's failure.
	}
}

@Module({})
export class I18nModule {
	/**
	 * Registers `I18nService` for the whole app. Global — register it once,
	 * in the app root.
	 *
	 * Options accept a plain object or a `(config) => options` factory that
	 * receives the `ConfigService` from `@turystack/nestjs-config` at boot
	 * (requires `ConfigModule` to be registered). They are checked at boot:
	 * an empty `locales`, a locale listed twice, a `fallback` outside
	 * `locales`, a locale with no `messages`, an unknown `timeZone` or
	 * messages that drift from the fallback's (`i18n.messages_invalid`, for
	 * messages given as objects) fails it.
	 */
	static forRoot(options: OptionsInput<I18nModuleOptions>): DynamicModule {
		recordI18nLocales(options)

		return {
			exports: [
				I18nService,
			],
			global: true,
			module: I18nModule,
			providers: [
				{
					inject: [
						{
							optional: true,
							token: ConfigService,
						},
					],
					provide: I18N_OPTIONS,
					useFactory: (config?: ConfigService) =>
						validateOptions(I18nModule._resolveOptions(options, config)),
				},
				I18nService,
			],
		}
	}

	private static _resolveOptions<T>(
		options: OptionsInput<T>,
		config?: ConfigService,
	): T {
		if (typeof options !== 'function') {
			return options
		}

		if (!config) {
			throw new Error(
				'[I18nModule] forRoot((config) => ...) requires ConfigModule (@turystack/nestjs-config) to be registered',
			)
		}

		return (options as (config: ConfigService) => T)(config)
	}
}
