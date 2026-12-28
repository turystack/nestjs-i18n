import type { LocaleMessages } from '@turystack/i18n'
import type {
	AbstractIntlMessages,
	createTranslator,
	IntlError,
} from 'use-intl/core'

/**
 * The app's messages type, for module augmentation: it types `I18nService`
 * and `I18nModule.forRoot` app-wide, so `get()` returns a `t` that checks
 * keys and params. Without it every key is a `string`.
 *
 * @example
 * ```ts
 * import type { Messages } from '@/i18n/index.js'
 *
 * declare module '@turystack/nestjs-i18n' {
 *   interface I18nRegistry {
 *     messages: Messages
 *   }
 * }
 * ```
 */
export interface I18nRegistry {}

/**
 * The registered messages (the base locale's type). Unregistered, use-intl's
 * own untyped default: `AbstractIntlMessages` would make every key `never`.
 */
export type I18nMessages = I18nRegistry extends {
	messages: infer M
}
	? M
	: // biome-ignore lint/suspicious/noExplicitAny: use-intl's untyped default
		Record<string, any>

/**
 * What `I18nService.get` resolves to: use-intl's `t`, typed by the registry.
 * `t('iam.invite.subject', { orgName })`.
 */
export type I18nTranslator = ReturnType<typeof createTranslator<I18nMessages>>

/**
 * An `I18nTranslator`, only so its call can be instantiated by key
 * (`typeof translator<K>`): use-intl does not export the type of a key's
 * values. A declaration — nothing is emitted.
 */
declare const translator: I18nTranslator

/**
 * A key of the registered messages — what `t` takes and autocompletes. Without
 * the registry, any `string`.
 */
export type I18nKey = Parameters<I18nTranslator>[0]

/** What `I18nTranslator` takes after `K`: `[values, formats?]`, its rule. */
type TranslatorArgs<K extends I18nKey> =
	Parameters<typeof translator<K>> extends [
		unknown,
		...infer Args,
	]
		? Args
		: never

/**
 * What `I18nService.t` and `I18nService.strict` take after the key: the
 * values `I18nTranslator` takes for `K` — required when the message has
 * params, optional (and only `undefined`) when it has none.
 */
export type I18nValuesArgs<K extends I18nKey> =
	[] extends TranslatorArgs<K>
		? [
				values?: TranslatorArgs<K>[0],
			]
		: [
				values: TranslatorArgs<K>[0],
			]

/**
 * One locale's messages: the base locale's shape, any wording. With the
 * registry set, a missing or extra key fails the app's build.
 */
export type I18nLocaleMessages = I18nRegistry extends {
	messages: infer M
}
	? LocaleMessages<M>
	: AbstractIntlMessages

/**
 * A locale's messages, or a loader for them — sync or async, returning the
 * messages or a module whose `default` is them (`() => import('./pt-br')`).
 * Only a module namespace is unwrapped: a plain object is the messages, even
 * with a `default` key.
 */
export type I18nMessagesSource =
	| I18nLocaleMessages
	| (() =>
			| I18nLocaleMessages
			| Promise<
					| I18nLocaleMessages
					| {
							default: I18nLocaleMessages
					  }
			  >)

/** Options of `I18nModule.forRoot`. */
export type I18nModuleOptions = {
	/**
	 * The locale served when nothing asked for matches — one of `locales`,
	 * checked at boot.
	 */
	fallback: string
	/**
	 * The supported locales, spelled as the app's locale folders are
	 * (`['en', 'pt-br', 'es']`) — `resolve` returns them as written here.
	 */
	locales: readonly string[]
	/**
	 * Messages by locale, one entry per locale in `locales` — checked at boot.
	 * A server bundles every locale, so plain objects are the usual case; a
	 * loader runs once per locale, and a rejection is retried on the next
	 * `get`.
	 *
	 * Every locale is checked against `fallback` with `checkMessages`
	 * (`@turystack/i18n`): same keys, valid ICU, same arguments. Objects are
	 * checked at boot, a loader's result when it loads; a mismatch throws
	 * `i18n.messages_invalid` (`locale` and `keys` on the error).
	 *
	 * @example
	 * ```ts
	 * messages: { en, 'pt-br': ptBr, es: () => import('@/i18n/es/index.js') }
	 * ```
	 */
	messages: Readonly<Record<string, I18nMessagesSource>>
	/**
	 * How long a loader may take, in ms, before `get` rejects with
	 * `i18n.loader_timeout`; the locale is not cached and the next `get`
	 * loads again. Defaults to `10_000`.
	 */
	loaderTimeout?: number
	/**
	 * Called by `t` when a key is missing or a message fails to format; a
	 * lenient `t` then returns the key, a strict one throws. Defaults to a
	 * warning on the Nest `Logger` (`'I18n'`) with the error code and the key
	 * — never params or text — for a lenient `t`, and to nothing for a strict
	 * one (its error carries the key and the code).
	 */
	onError?: (error: IntlError) => void
	/** The IANA time zone dates are formatted in. Defaults to `'UTC'`. */
	timeZone?: string
}

/** Options of `I18nService.get`. */
export type I18nGetOptions = {
	/**
	 * `true`: a key `t` cannot translate throws `i18n.message_failed`
	 * (`key` and `reason` on the error) instead of returning the key. What renders
	 * an email: a raw key must never reach a person. Default `false`.
	 */
	strict?: boolean
}
