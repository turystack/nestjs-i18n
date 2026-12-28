import { describe, expect, it } from 'vitest'

import { I18nMessagesInvalidError } from '@/i18n.errors.js'
import { validateOptions } from '@/i18n.options.js'
import type { I18nModuleOptions } from '@/i18n.types.js'

import { messages } from '../fixtures/i18n/index.js'

const onError = () => undefined

function options(overrides: Partial<I18nModuleOptions>): I18nModuleOptions {
	return {
		fallback: 'en',
		locales: [
			'en',
			'pt-br',
		],
		messages: {
			en: messages.en,
			'pt-br': () => messages['pt-br'],
		},
		...overrides,
	}
}

describe('validateOptions', () => {
	it('keeps valid options, with the fallback spelled as locales spells it', () => {
		const validated = validateOptions(
			options({
				fallback: 'PT-BR',
			}),
		)

		expect(validated).toEqual({
			fallback: 'pt-br',
			loaderTimeout: 10_000,
			locales: [
				'en',
				'pt-br',
			],
			messages: {
				en: messages.en,
				'pt-br': expect.any(Function),
			},
			timeZone: 'UTC',
		})
	})

	it('keeps a valid timeZone and onError', () => {
		expect(
			validateOptions(
				options({
					onError,
					timeZone: 'America/Sao_Paulo',
				}),
			),
		).toMatchObject({
			onError,
			timeZone: 'America/Sao_Paulo',
		})
	})

	it.each([
		[
			{
				locales: [],
			},
			'locales must list at least one supported locale',
		],
		[
			{
				locales: [
					'en',
					' ',
				],
			},
			'locales has an empty entry',
		],
		[
			{
				locales: [
					'en',
					'pt-br',
					'pt-BR',
				],
			},
			"locales lists 'pt-BR' twice",
		],
		[
			{
				locales: [
					'en',
					' pt-br',
				],
			},
			"locales has ' pt-br' with spaces",
		],
		[
			{
				fallback: 'es',
			},
			"fallback 'es' is not one of locales [en, pt-br]",
		],
		[
			{
				fallback: 'pt',
			},
			"fallback 'pt' is not one of locales",
		],
		[
			{
				messages: undefined as never,
			},
			'messages must map each locale to its messages or a loader',
		],
		[
			{
				messages: {
					en: messages.en,
				},
			},
			"messages has no entry for 'pt-br'",
		],
		[
			{
				messages: {
					en: messages.en,
					'pt-br': 'nope' as never,
				},
			},
			"messages has no entry for 'pt-br'",
		],
		[
			{
				messages: {
					en: messages.en,
					es: messages.es,
					'pt-br': messages['pt-br'],
				},
			},
			"messages has 'es', which is not one of locales",
		],
		[
			{
				onError: 'nope' as never,
			},
			'onError must be a function',
		],
		[
			{
				timeZone: 'Mars/Olympus',
			},
			"timeZone 'Mars/Olympus' is not an IANA time zone",
		],
		[
			{
				loaderTimeout: 0,
			},
			"loaderTimeout '0' must be a number of ms",
		],
		[
			{
				loaderTimeout: Number.POSITIVE_INFINITY,
			},
			"loaderTimeout 'Infinity' must be a number of ms",
		],
		[
			{
				loaderTimeout: '5000' as never,
			},
			"loaderTimeout '5000' must be a number of ms",
		],
	])('refuses %j', (overrides, message) => {
		expect(() => validateOptions(options(overrides))).toThrow(
			`[I18nModule] ${message}`,
		)
	})

	describe('tags Intl.getCanonicalLocales rejects', () => {
		const rejected = [
			'pt_BR',
			'pt-br-',
			'x',
			'123',
			'en--us',
			'e n',
		]

		it.each(rejected)('%j is one Intl rejects', (tag) => {
			expect(() => Intl.getCanonicalLocales(tag)).toThrow(RangeError)
		})

		it.each(rejected)('refuses %j in locales', (tag) => {
			expect(() =>
				validateOptions(
					options({
						locales: [
							'en',
							tag,
						],
						messages: {
							en: messages.en,
							[tag]: messages['pt-br'],
						},
					}),
				),
			).toThrow(
				`[I18nModule] locales has '${tag}', which is not a BCP 47 tag: write it like 'pt-br'`,
			)
		})

		it.each(rejected)('refuses %j as the fallback', (tag) => {
			expect(() =>
				validateOptions(
					options({
						fallback: tag,
					}),
				),
			).toThrow(
				`[I18nModule] fallback '${tag}' is not a BCP 47 tag: write it like 'pt-br'`,
			)
		})

		it('keeps every tag Intl accepts, as written', () => {
			const locales = [
				'en',
				'english',
				'zh-Hant-TW',
				'pt-br-x-private',
			]

			expect(
				validateOptions(
					options({
						locales,
						messages: Object.fromEntries(
							locales.map((locale) => [
								locale,
								messages.en,
							]),
						),
					}),
				).locales,
			).toEqual(locales)
		})
	})

	describe('messages given as objects, checked against the fallback', () => {
		/** `invalid` thrown by `run`, or a failure. */
		function caught(run: () => unknown): I18nMessagesInvalidError {
			try {
				run()
			} catch (error) {
				if (error instanceof I18nMessagesInvalidError) {
					return error
				}
				throw error
			}
			throw new Error('expected i18n.messages_invalid')
		}

		it('fails the boot with the locale and the keys, never the text', () => {
			const error = caught(() =>
				validateOptions(
					options({
						messages: {
							en: messages.en,
							'pt-br': {
								iam: {
									invite: {
										pending:
											'{count, plural, one {# convite} other {# convites}',
										subject: '{inviter} convidou você para {org}',
									},
									welcome: messages['pt-br'].iam.welcome,
								},
							},
						},
					}),
				),
			)

			expect(error.code).toBe('i18n.messages_invalid')
			expect(error.message).toBe(
				'The translations of a locale do not match the fallback.',
			)
			expect(error).toMatchObject({
				keys: [
					'iam.invite.pending',
					'iam.invite.subject',
				],
				locale: 'pt-br',
			})
			expect(error.problems.map((problem) => problem.kind)).toEqual([
				'invalid',
				'arguments',
			])
			expect(JSON.stringify(error)).not.toContain('convid')
		})

		it("fails the boot on the fallback's own invalid ICU", () => {
			const error = caught(() =>
				validateOptions(
					options({
						messages: {
							en: {
								...messages.en,
								iam: {
									...messages.en.iam,
									welcome: {
										...messages.en.iam.welcome,
										subject: 'Welcome, {name!',
									},
								},
							},
							'pt-br': () => messages['pt-br'],
						},
					}),
				),
			)

			expect(error).toMatchObject({
				keys: [
					'iam.welcome.subject',
				],
				locale: 'en',
			})
		})

		it('fails the boot on a key with a dot, which use-intl rejects', () => {
			const error = caught(() =>
				validateOptions(
					options({
						messages: {
							en: {
								...messages.en,
								'iam.title': 'Access',
							} as never,
							'pt-br': () => messages['pt-br'],
						},
					}),
				),
			)

			expect(error).toMatchObject({
				keys: [
					'iam.title',
				],
				locale: 'en',
			})
			expect(error.problems).toEqual([
				{
					actual: [
						'INVALID_KEY',
					],
					key: 'iam.title',
					kind: 'key',
				},
			])
		})

		it('leaves a loader, and objects behind a loader fallback, to get', () => {
			const broken = {
				iam: 'Convites',
			}

			expect(() =>
				validateOptions(
					options({
						messages: {
							en: () => messages.en,
							'pt-br': broken as never,
						},
					}),
				),
			).not.toThrow()
			expect(() =>
				validateOptions(
					options({
						messages: {
							en: messages.en,
							'pt-br': () => broken as never,
						},
					}),
				),
			).not.toThrow()
		})
	})
})
