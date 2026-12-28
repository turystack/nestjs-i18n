import { InternalServerError } from '@turystack/exceptions'
import type { MessageProblem } from '@turystack/i18n'

/*
 * Each class carries the stable code `i18n.<name>` on its instance `code` and
 * a human `message`, keeping the `InternalServerError` status (500) and
 * `instanceof`. `nestjs-server` spreads `metadata` into the API's error body,
 * so there is none: the locale, the translation keys and use-intl's reason are
 * plain fields, for the log line. Never a message's text, never a param.
 *
 * Like the keys of `nestjs-lock`, `nestjs-idempotency` and `nestjs-storage`,
 * a translation key is written in full: it is a path of the app's own
 * catalogue (`iam.invite.title`), typed against the base locale's messages;
 * the locale is one of the registered locales. A param is never on the error:
 * it can be a secret (the sign-in code an e-mail carries).
 */

/**
 * A locale's messages do not match the fallback's: a key missing or extra, a
 * message that is not valid ICU, other arguments. Thrown at boot for messages
 * given as objects, and by `get` for a loader's (not cached). HTTP 500.
 */
export class I18nMessagesInvalidError extends InternalServerError {
	static readonly code = 'i18n.messages_invalid'

	override readonly name = 'I18nMessagesInvalidError'

	/** The locale checked — for the log line, not the API body. */
	readonly locale: string
	/** The keys at fault, once each — for the log line, not the API body. */
	readonly keys: readonly string[]
	/** Every problem `checkMessages` found — keys and kinds, no text. */
	readonly problems: readonly MessageProblem[]

	constructor(locale: string, problems: readonly MessageProblem[]) {
		super(
			'The translations of a locale do not match the fallback.',
			undefined,
			I18nMessagesInvalidError.code,
		)
		this.locale = locale
		this.keys = [
			...new Set(problems.map((problem) => problem.key)),
		]
		this.problems = problems
	}
}

/**
 * A strict `t` (`strict(locale, key)`, `get(locale, { strict: true })`)
 * could not translate `key`.
 * `reason` is use-intl's code: `MISSING_MESSAGE`, `FORMATTING_ERROR`,
 * `INSUFFICIENT_PATH`… HTTP 500.
 */
export class I18nMessageFailedError extends InternalServerError {
	static readonly code = 'i18n.message_failed'

	override readonly name = 'I18nMessageFailedError'

	/**
	 * The catalogue path, written as is (see the top of this file) — for the
	 * log line, not the API body.
	 */
	readonly key: string
	/** use-intl's code — for the log line, not the API body. */
	readonly reason: string

	constructor(key: string, reason: string) {
		super(
			'A message could not be translated.',
			undefined,
			I18nMessageFailedError.code,
		)
		this.key = key
		this.reason = reason
	}
}

/**
 * A locale's loader did not settle within `loaderTimeout`. The locale is not
 * cached: the next `get` runs the loader again. HTTP 500.
 */
export class I18nLoaderTimeoutError extends InternalServerError {
	static readonly code = 'i18n.loader_timeout'

	override readonly name = 'I18nLoaderTimeoutError'

	/** The locale loading — for the log line, not the API body. */
	readonly locale: string
	/** The `loaderTimeout`, in ms — for the log line, not the API body. */
	readonly timeout: number

	constructor(locale: string, timeout: number) {
		super(
			'The translations of a locale took too long to load.',
			undefined,
			I18nLoaderTimeoutError.code,
		)
		this.locale = locale
		this.timeout = timeout
	}
}
