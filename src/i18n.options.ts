import {
	checkMessages,
	type MessageTree,
	normalizeLocale,
} from '@turystack/i18n'

import { DEFAULT_LOADER_TIMEOUT, DEFAULT_TIME_ZONE } from '@/i18n.constants.js'
import { I18nMessagesInvalidError } from '@/i18n.errors.js'
import type { I18nModuleOptions } from '@/i18n.types.js'

/**
 * The options after the boot check: `timeZone` and `loaderTimeout` filled,
 * `fallback` spelled as `locales`.
 */
export type ValidatedI18nOptions = I18nModuleOptions & {
	loaderTimeout: number
	timeZone: string
}

/**
 * Throws `i18n.messages_invalid` when `messages` do not match `base` — the
 * fallback's messages, or `messages` itself for the fallback.
 */
export function assertMessages(
	locale: string,
	base: unknown,
	messages: unknown,
): void {
	const problems = checkMessages(base as MessageTree, messages as MessageTree)

	if (problems.length > 0) {
		throw new I18nMessagesInvalidError(locale, problems)
	}
}

/** The longest delay `setTimeout` honours. */
const MAX_TIMEOUT = 2_147_483_647

function fail(message: string): never {
	throw new Error(`[I18nModule] ${message}`)
}

/**
 * A tag `Intl` accepts. use-intl formats with `Intl`, so a locale it rejects
 * (`pt_BR`, `en--us`) would boot and then fail every `t` with a `RangeError`.
 */
function isLanguageTag(value: string): boolean {
	try {
		Intl.getCanonicalLocales(value)
		return true
	} catch {
		return false
	}
}

const TAG_HINT = "is not a BCP 47 tag: write it like 'pt-br'"

function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat('en', {
			timeZone: value,
		})
		return true
	} catch {
		return false
	}
}

/**
 * Checks the options once, at boot, so a typo in `fallback`, a locale `Intl`
 * rejects (`pt_BR` for `pt-br`), a locale with no messages or a translation that drifted from the fallback (messages
 * given as objects) fails the deploy instead of the first email. The returned
 * `fallback` is spelled as `locales` spells it, which is what `resolve`
 * returns and what indexes `messages`.
 */
export function validateOptions(
	options: I18nModuleOptions,
): ValidatedI18nOptions {
	const localesIsArray = Array.isArray(options?.locales)

	if (!localesIsArray || options.locales.length === 0) {
		fail('locales must list at least one supported locale')
	}

	const normalized = options.locales.map((locale) => normalizeLocale(locale))

	for (const [index, locale] of normalized.entries()) {
		if (locale === '') {
			fail('locales has an empty entry')
		}
		const written = options.locales[index]
		const trimmed = written?.trim()
		if (written !== trimmed) {
			fail(
				`locales has '${options.locales[index]}' with spaces — it indexes messages as written`,
			)
		}
		const languageTag = isLanguageTag(options.locales[index] as string)
		if (!languageTag) {
			fail(`locales has '${options.locales[index]}', which ${TAG_HINT}`)
		}
		const firstIndex = normalized.indexOf(locale)
		if (firstIndex !== index) {
			fail(`locales lists '${options.locales[index]}' twice (case is ignored)`)
		}
	}

	if (typeof options.fallback === 'string' && options.fallback !== '') {
		const fallbackIsLanguageTag = isLanguageTag(options.fallback)

		if (!fallbackIsLanguageTag) {
			fail(`fallback '${options.fallback}' ${TAG_HINT}`)
		}
	}

	const fallback =
		options.locales[normalized.indexOf(normalizeLocale(options.fallback ?? ''))]

	if (fallback === undefined) {
		fail(
			`fallback '${options.fallback}' is not one of locales [${options.locales.join(', ')}]`,
		)
	}

	const messages = options.messages

	if (typeof messages !== 'object' || messages === null) {
		fail('messages must map each locale to its messages or a loader')
	}

	for (const locale of options.locales) {
		const entry = messages[locale]

		if (
			entry === null ||
			(typeof entry !== 'object' && typeof entry !== 'function')
		) {
			fail(`messages has no entry for '${locale}'`)
		}
	}

	for (const key of Object.keys(messages)) {
		const declared = options.locales.includes(key)

		if (!declared) {
			fail(`messages has '${key}', which is not one of locales`)
		}
	}

	// Objects are checked now, against an object fallback; the rest when they
	// load (`I18nService.get`).
	const base = messages[fallback]

	if (typeof base === 'object') {
		assertMessages(fallback, base, base)

		for (const locale of options.locales) {
			const entry = messages[locale]

			if (locale !== fallback && typeof entry === 'object') {
				assertMessages(locale, base, entry)
			}
		}
	}

	const loaderTimeout = options.loaderTimeout ?? DEFAULT_LOADER_TIMEOUT
	const loaderTimeoutIsFinite = Number.isFinite(loaderTimeout)

	if (
		typeof loaderTimeout !== 'number' ||
		!loaderTimeoutIsFinite ||
		loaderTimeout <= 0 ||
		loaderTimeout > MAX_TIMEOUT
	) {
		fail(
			`loaderTimeout '${loaderTimeout}' must be a number of ms in (0, ${MAX_TIMEOUT}]`,
		)
	}

	if (options.onError !== undefined && typeof options.onError !== 'function') {
		fail('onError must be a function (error) => void')
	}

	const timeZone = options.timeZone ?? DEFAULT_TIME_ZONE

	if (typeof timeZone !== 'string') {
		fail(`timeZone '${timeZone}' is not an IANA time zone`)
	}

	const knownTimeZone = isTimeZone(timeZone)

	if (!knownTimeZone) {
		fail(`timeZone '${timeZone}' is not an IANA time zone`)
	}

	return {
		fallback,
		loaderTimeout,
		locales: [
			...options.locales,
		],
		messages,
		...(options.onError && {
			onError: options.onError,
		}),
		timeZone,
	}
}
