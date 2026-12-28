import { Inject, Injectable, Logger } from '@nestjs/common'
import { parseAcceptLanguage, resolveLocale } from '@turystack/i18n'
import {
	type AbstractIntlMessages,
	createTranslator,
	type Locale,
} from 'use-intl/core'

import { I18N_OPTIONS } from '@/i18n.constants.js'
import {
	I18nLoaderTimeoutError,
	I18nMessageFailedError,
} from '@/i18n.errors.js'
import { assertMessages, type ValidatedI18nOptions } from '@/i18n.options.js'
import type {
	I18nGetOptions,
	I18nKey,
	I18nLocaleMessages,
	I18nMessages,
	I18nMessagesSource,
	I18nTranslator,
	I18nValuesArgs,
} from '@/i18n.types.js'

/**
 * A loader's result: the messages, or a module namespace whose `default` is
 * them (`() => import('./pt-br/index.js')`). Only a real namespace is
 * unwrapped — a plain object is the messages, even with a `default` key.
 */
function unwrap(loaded: unknown): AbstractIntlMessages {
	if (
		typeof loaded === 'object' &&
		loaded !== null &&
		(
			loaded as {
				[Symbol.toStringTag]?: unknown
			}
		)[Symbol.toStringTag] === 'Module' &&
		'default' in loaded
	) {
		return (
			loaded as {
				default: AbstractIntlMessages
			}
		).default
	}

	return loaded as AbstractIntlMessages
}

/** `run()`, rejected with `i18n.loader_timeout` after `timeout` ms. */
function withTimeout<T>(
	locale: string,
	timeout: number,
	run: () => T | Promise<T>,
): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new I18nLoaderTimeoutError(locale, timeout)),
			timeout,
		)

		// A pending loader must not keep the process alive on shutdown.
		timer.unref?.()

		let started: Promise<T>

		// Started now, not a tick later; a loader that throws rejects.
		try {
			started = Promise.resolve(run())
		} catch (error) {
			started = Promise.reject(error)
		}

		started.then(
			(value) => {
				clearTimeout(timer)
				resolve(value)
			},
			(error: unknown) => {
				clearTimeout(timer)
				reject(error)
			},
		)
	})
}

/**
 * The app's translations, by locale. The backend translates what it sends to
 * a person — emails — and nothing else: an error leaves as its code, and the
 * client translates it.
 *
 * Typed by `I18nRegistry` (module augmentation).
 */
@Injectable()
export class I18nService {
	private readonly logger = new Logger('I18n')
	/** Checked messages by locale. */
	private readonly messages = new Map<string, Promise<AbstractIntlMessages>>()
	/** `t` by mode and locale: `strict:pt-br`, `lenient:pt-br`. */
	private readonly translators = new Map<string, Promise<I18nTranslator>>()

	constructor(
		@Inject(I18N_OPTIONS)
		private readonly options: ValidatedI18nOptions,
	) {}

	/**
	 * The supported locale that best serves `locale`, spelled as `locales`
	 * spells it; `fallback` when nothing matches.
	 *
	 * Takes a stored preference (`'pt-BR'`) or a whole `Accept-Language` value
	 * (`'pt-PT,en;q=0.8'`). Case and `_` are ignored, and a region falls back
	 * to its language: `pt-PT` and `pt` resolve to `pt-br`.
	 *
	 * With no locale it returns `fallback`. There is no request locale to read
	 * instead: `@turystack/nestjs-context` carries none, and an email's locale
	 * is the recipient's, which the caller passes.
	 */
	resolve(locale?: string | null): string {
		return resolveLocale(
			parseAcceptLanguage(locale),
			this.options.locales,
			this.options.fallback,
		)
	}

	/**
	 * use-intl's `t` for `resolve(locale)`. The locale's messages load once
	 * and the `t` built on them is shared by every later call with the same
	 * mode, including calls made while the loader still runs. Take it for
	 * several keys; for one, `t(locale, key, values?)` or
	 * `strict(locale, key, values?)`.
	 *
	 * A loader that throws, rejects, outlives `loaderTimeout` or returns
	 * messages that do not match the fallback's (`i18n.messages_invalid`)
	 * rejects and is not cached: the next call loads again. Checking a
	 * loaded locale loads the fallback too.
	 *
	 * A missing key or a message that fails to format — one called without
	 * its params too, on use-intl's production build as on development —
	 * calls `onError`; then the lenient `t` (default) returns the key, and
	 * the strict one (`{ strict: true }`, for emails) throws
	 * `i18n.message_failed` with `{ key, reason }` — never the text or the
	 * params.
	 */
	get(
		locale?: string | null,
		options: I18nGetOptions = {},
	): Promise<I18nTranslator> {
		const resolved = this.resolve(locale)
		const strict = options.strict === true
		const id = `${strict ? 'strict' : 'lenient'}:${resolved}`
		const cached = this.translators.get(id)

		if (cached) {
			return cached
		}

		const pending = this.load(resolved).then((messages) =>
			this.translator(resolved, messages, strict),
		)

		this.translators.set(id, pending)
		pending.catch(() => {
			const stillCached = this.translators.get(id) === pending

			if (stillCached) {
				this.translators.delete(id)
			}
		})

		return pending
	}

	/**
	 * One key in `resolve(locale)`, in one call: the lenient `t` of
	 * `get(locale)` — the same cached one — called with `key` and `values`.
	 * Use it for one key; for several, take the `t` from `get` once. For
	 * text that must never show a raw key (emails), use `strict`.
	 *
	 * Typed like that `t`: `key` is a registered key, and `values` are
	 * required when its message has params and only `undefined` when it has
	 * none.
	 *
	 * Fails as `get` and its `t` do: a loader that fails rejects and is not
	 * cached; a key it cannot translate calls `onError` and resolves to the
	 * key.
	 *
	 * @example
	 * ```ts
	 * await i18n.t(user.locale, 'iam.welcome.subject', { name })
	 * await i18n.t(user.locale, 'iam.welcome.signature')
	 * ```
	 */
	t<K extends I18nKey>(
		locale: string | null | undefined,
		key: K,
		...[values]: I18nValuesArgs<K>
	): Promise<string> {
		return this.translate(locale, false, key, values)
	}

	/**
	 * `t`, strict: the strict `t` of `get(locale, { strict: true })` — the
	 * same cached one. Same arguments as `t`; a key it cannot translate
	 * calls `onError` and rejects with `i18n.message_failed`
	 * (`{ key, reason }`, never the text or the params) instead of resolving
	 * to the key. What renders an email.
	 *
	 * @example
	 * ```ts
	 * await i18n.strict(user.locale, 'iam.welcome.subject', { name })
	 * await i18n.strict(user.locale, 'iam.welcome.signature')
	 * ```
	 */
	strict<K extends I18nKey>(
		locale: string | null | undefined,
		key: K,
		...[values]: I18nValuesArgs<K>
	): Promise<string> {
		return this.translate(locale, true, key, values)
	}

	/** `key` through the cached `t` of `locale` in the given mode. */
	private async translate(
		locale: string | null | undefined,
		strict: boolean,
		key: I18nKey,
		values: unknown,
	): Promise<string> {
		const translate = (await this.get(locale, {
			strict,
		})) as unknown as (key: string, values?: object) => string

		return translate(key, values as object | undefined)
	}

	/** The locale's checked messages, loaded once; a rejection is not kept. */
	private load(locale: string): Promise<AbstractIntlMessages> {
		const cached = this.messages.get(locale)

		if (cached) {
			return cached
		}

		const pending = this.fetch(locale)

		this.messages.set(locale, pending)
		pending.catch(() => {
			const stillCached = this.messages.get(locale) === pending

			if (stillCached) {
				this.messages.delete(locale)
			}
		})

		return pending
	}

	private async fetch(locale: string): Promise<AbstractIntlMessages> {
		const { fallback, loaderTimeout } = this.options
		const source = this.options.messages[locale] as I18nMessagesSource
		const base = this.options.messages[fallback]

		if (typeof source !== 'function') {
			// Checked at boot when the fallback is an object too.
			if (typeof base === 'function') {
				assertMessages(locale, await this.load(fallback), source)
			}

			return source as AbstractIntlMessages
		}

		const messages = unwrap(await withTimeout(locale, loaderTimeout, source))

		assertMessages(
			locale,
			locale === fallback ? messages : await this.load(fallback),
			messages,
		)

		return messages
	}

	private translator(
		locale: string,
		messages: AbstractIntlMessages | I18nLocaleMessages,
		strict: boolean,
	): I18nTranslator {
		const { onError } = this.options
		const t = createTranslator({
			// The registered locales are the app's, checked at boot.
			locale: locale as Locale,
			// Every locale has the base locale's shape (`LocaleMessages`), so its
			// keys and params are the registered ones.
			messages: messages as I18nMessages,
			timeZone: this.options.timeZone,
			...(strict
				? {
						getMessageFallback: ({ error, key, namespace }) => {
							throw new I18nMessageFailedError(
								namespace ? `${namespace}.${key}` : key,
								error.code,
							)
						},
						onError: onError ?? (() => undefined),
					}
				: onError
					? {
							onError,
						}
					: {
							// The default: one warning per failed `t` call, with the code and
							// the key. Never `error.message` — a formatting error quotes the
							// message text.
							getMessageFallback: ({ error, key, namespace }) => {
								const path = namespace ? `${namespace}.${key}` : key

								this.logger.warn(`${error.code} '${path}' (${locale})`)

								return path
							},
							onError: () => undefined,
						}),
		}) as I18nTranslator

		return alwaysFormat(t)
	}
}

/**
 * use-intl's production build skips formatting when a call passes no values,
 * so `t('greeting')` on `'Hi {name}'` returns the template — no error, no
 * warning, `{name}` in the email. Every `t` here, strict or lenient, passes
 * values (`{}` at least), so the missing argument fails like it does in
 * development: the strict `t` throws, the lenient one returns the key.
 */
function alwaysFormat(t: I18nTranslator): I18nTranslator {
	const call = t as unknown as (
		key: string,
		values?: object,
		formats?: object,
	) => unknown
	const strictT = (key: string, values?: object, formats?: object) =>
		call(key, values ?? {}, formats)

	return Object.assign(strictT, {
		has: t.has,
		markup: (key: string, values?: object, formats?: object) =>
			(t.markup as unknown as typeof call)(key, values ?? {}, formats),
		raw: t.raw,
		rich: (key: string, values?: object, formats?: object) =>
			(t.rich as unknown as typeof call)(key, values ?? {}, formats),
	}) as unknown as I18nTranslator
}
