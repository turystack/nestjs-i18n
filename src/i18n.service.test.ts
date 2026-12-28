import { Logger } from '@nestjs/common'
import type { IntlError } from 'use-intl/core'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

import {
	I18nLoaderTimeoutError,
	I18nMessageFailedError,
	I18nMessagesInvalidError,
} from '@/i18n.errors.js'
import { validateOptions } from '@/i18n.options.js'
import { I18nService } from '@/i18n.service.js'
import type {
	I18nMessages,
	I18nMessagesSource,
	I18nModuleOptions,
	I18nTranslator,
} from '@/i18n.types.js'

import {
	baseLocale,
	locales,
	type Messages,
	messages,
} from '../fixtures/i18n/index.js'

function service(overrides: Partial<I18nModuleOptions> = {}) {
	return new I18nService(
		validateOptions({
			fallback: baseLocale,
			locales,
			messages,
			...overrides,
		}),
	)
}

/** Every locale behind a spy loader returning `result(locale)`. */
type Loader = Extract<I18nMessagesSource, () => unknown>

function loaders(result: (locale: string) => ReturnType<Loader>) {
	const spy = vi.fn(result)
	const sources = Object.fromEntries(
		locales.map((locale) => [
			locale,
			() => spy(locale),
		]),
	)

	return {
		sources,
		spy,
	}
}

afterEach(() => {
	vi.restoreAllMocks()
})

describe('I18nService.resolve', () => {
	it.each([
		[
			'pt-br',
			'pt-br',
		],
		[
			'pt-BR',
			'pt-br',
		],
		[
			'PT_br',
			'pt-br',
		],
		[
			'pt',
			'pt-br',
		],
		[
			'pt-PT',
			'pt-br',
		],
		[
			'es-419',
			'es',
		],
		[
			'en-GB',
			'en',
		],
	])('%j → %j', (locale, expected) => {
		expect(service().resolve(locale)).toBe(expected)
	})

	it('reads an Accept-Language value by weight', () => {
		expect(service().resolve('de;q=0.9, en;q=0.5, es;q=0.7')).toBe('es')
	})

	it.each([
		undefined,
		null,
		'',
		'de',
		'*',
		'pt;q=0',
	])('falls back for %j', (locale) => {
		expect(service().resolve(locale)).toBe('en')
	})

	it('falls back with no argument at all', () => {
		expect(service().resolve()).toBe('en')
	})
})

describe('I18nService.get', () => {
	it('translates in the resolved locale', async () => {
		const i18n = service()

		const pt = await i18n.get('pt-BR')
		const es = await i18n.get('es-MX')

		expect(
			pt('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('Boas-vindas, Ana!')
		expect(
			es('iam.invite.subject', {
				inviter: 'Bia',
				organization: 'Acme',
			}),
		).toBe('Bia te invitó a Acme')
	})

	it('serves the fallback messages for a language it does not ship', async () => {
		const t = await service().get('fr-CA')

		expect(
			t('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('Welcome, Ana!')
	})

	it('caches one t per resolved locale', async () => {
		const i18n = service()

		const first = await i18n.get('pt-BR')
		const second = await i18n.get('pt_br')
		const third = await i18n.get('pt-PT,en;q=0.5')
		const es = await i18n.get('es')

		expect(second).toBe(first)
		expect(third).toBe(first)
		expect(es).not.toBe(first)
	})

	it("takes a sync loader, run once per locale (the fallback's too, to check it)", async () => {
		const { sources, spy } = loaders((locale) => messages[locale as 'en'])
		const i18n = service({
			messages: sources,
		})

		const t = await i18n.get('pt-BR')
		await i18n.get('pt')
		await i18n.get('es')

		expect(
			t('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('Boas-vindas, Ana!')
		expect(spy.mock.calls).toEqual([
			[
				'pt-br',
			],
			[
				'en',
			],
			[
				'es',
			],
		])
	})

	it('takes an async loader resolving to the messages', async () => {
		const { sources } = loaders(async (locale) => messages[locale as 'en'])
		const t = await service({
			messages: sources,
		}).get('es')

		expect(
			t('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('¡Bienvenido, Ana!')
	})

	it('unwraps a module namespace with named exports next to default', async () => {
		const namespace = await import('../fixtures/loader-module.js')
		const t = await service({
			messages: {
				...messages,
				es: async () => namespace,
			},
		}).get('es')

		expect(Object.keys(namespace)).toEqual(
			expect.arrayContaining([
				'default',
				'locale',
			]),
		)
		expect(
			t('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('¡Bienvenido, Ana!')
	})

	it('keeps a plain object with a default key as the messages', async () => {
		const base = {
			default: {
				hello: 'Hello',
			},
		}
		const i18n = new I18nService(
			validateOptions({
				fallback: 'en',
				locales: [
					'en',
				],
				messages: {
					en: () => base as never,
				},
			}),
		)
		const t = (await i18n.get('en')) as unknown as (key: string) => string

		expect(t('default.hello')).toBe('Hello')
	})

	it('takes a dynamic import', async () => {
		const t = await service({
			messages: {
				...messages,
				es: () => import('../fixtures/i18n/es/index.js'),
			},
		}).get('es')

		expect(
			t('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('¡Bienvenido, Ana!')
	})

	it('shares one loader run between concurrent calls', async () => {
		let release: (value: Messages) => void = () => {}
		const spy = vi.fn(
			() =>
				new Promise<Messages>((resolve) => {
					release = resolve
				}),
		)
		const i18n = service({
			messages: {
				...messages,
				es: spy,
			},
		})

		const calls = [
			i18n.get('es'),
			i18n.get('es-AR'),
			i18n.get('ES'),
		]
		release(messages.es as unknown as Messages)

		const results = await Promise.all(calls)

		expect(spy).toHaveBeenCalledTimes(1)
		expect(new Set(results).size).toBe(1)
	})

	it('surfaces a rejection unchanged and does not cache it', async () => {
		const failure = new Error('locale file missing')
		const loader = vi
			.fn<() => Promise<Messages>>()
			.mockRejectedValueOnce(failure)
			.mockResolvedValue(messages.en)
		const i18n = service({
			messages: {
				...messages,
				es: loader,
			},
		})

		await expect(i18n.get('es')).rejects.toBe(failure)
		await expect(i18n.get('es')).resolves.toBeTypeOf('function')
		expect(loader).toHaveBeenCalledTimes(2)
	})

	it('turns a loader that throws into a rejection, not a crash', async () => {
		const failure = new Error('boom')
		const loader = vi.fn(() => {
			throw failure
		})
		const i18n = service({
			messages: {
				...messages,
				en: loader,
			},
		})

		const pending = i18n.get('en')

		await expect(pending).rejects.toBe(failure)
		await expect(i18n.get('en')).rejects.toBe(failure)
		expect(loader).toHaveBeenCalledTimes(2)
	})
})

describe('I18nService.get — ICU messages', () => {
	it('applies the plural rules of each locale (pt-br: 0 is one)', async () => {
		const i18n = service()
		const en = await i18n.get('en')
		const pt = await i18n.get('pt-BR')

		expect(
			en('iam.invite.pending', {
				count: 0,
			}),
		).toBe('0 pending invites')
		expect(
			en('iam.invite.pending', {
				count: 1,
			}),
		).toBe('1 pending invite')
		expect(
			pt('iam.invite.pending', {
				count: 0,
			}),
		).toBe('0 convite pendente')
		expect(
			pt('iam.invite.pending', {
				count: 1,
			}),
		).toBe('1 convite pendente')
		expect(
			pt('iam.invite.pending', {
				count: 2,
			}),
		).toBe('2 convites pendentes')
	})

	it('formats dates in timeZone, UTC by default', async () => {
		const joined = new Date('2026-10-24T23:30:00Z')

		const utc = await service().get('en')
		const tokyo = await service({
			timeZone: 'Asia/Tokyo',
		}).get('en')

		expect(
			utc('iam.welcome.since', {
				joined,
			}),
		).toBe('Member since 10/24/26')
		expect(
			tokyo('iam.welcome.since', {
				joined,
			}),
		).toBe('Member since 10/25/26')
	})
})

describe('I18nService.get — rich and markup', () => {
	const tagged = () =>
		service({
			fallback: 'en',
			locales: [
				'en',
			],
			messages: {
				en: {
					call: 'Call <b>{name}</b>',
					terms: 'Read the <b>terms</b>',
				},
			} as unknown as I18nModuleOptions['messages'],
			onError: () => undefined,
		}).get('en') as unknown as Promise<
			Record<
				'markup' | 'rich',
				(key: string, values?: Record<string, unknown>) => unknown
			>
		>
	const bold = (chunks: unknown) => `*${chunks}*`

	it('renders the tags and the params of a message', async () => {
		const t = await tagged()

		expect(
			t.markup('call', {
				b: bold,
				name: 'Ana',
			}),
		).toBe('Call *Ana*')
		expect(
			t.rich('call', {
				b: bold,
				name: 'Ana',
			}),
		).toEqual('Call *Ana*')
	})

	it('returns the key, never the template, when called with no values', async () => {
		const t = await tagged()

		expect(t.markup('terms')).toBe('terms')
		expect(t.rich('call')).toBe('call')
	})
})

describe('I18nService.get — a key it cannot translate', () => {
	const missing = 'iam.invite.title' as 'iam.invite.subject'

	it('calls onError with the code and returns the key', async () => {
		const errors: IntlError[] = []
		const t = await service({
			onError: (error) => errors.push(error),
		}).get('pt-BR')

		expect(
			t(missing, {
				inviter: 'Bia',
				organization: 'Acme',
			}),
		).toBe('iam.invite.title')
		expect(errors).toHaveLength(1)
		expect(errors[0]?.code).toBe('MISSING_MESSAGE')
		expect(errors[0]?.message).not.toContain('Bia')
	})

	it('warns on the Nest Logger by default, with code and key only', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => undefined)
		const t = await service().get('pt-BR')

		expect(
			t(missing, {
				inviter: 'Bia',
				organization: 'Acme',
			}),
		).toBe('iam.invite.title')
		expect(warn).toHaveBeenCalledTimes(1)
		expect(warn).toHaveBeenCalledWith(
			"MISSING_MESSAGE 'iam.invite.title' (pt-br)",
		)
	})

	it('never logs the message text or the params of a failed format', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => undefined)
		const t = await service().get('pt-BR')
		const withoutParams = t as unknown as (key: string) => string

		expect(withoutParams('iam.invite.subject')).toBe('iam.invite.subject')
		expect(warn).toHaveBeenCalledTimes(1)

		const line = String(warn.mock.calls[0]?.[0])

		expect(line).toBe("FORMATTING_ERROR 'iam.invite.subject' (pt-br)")
		expect(line).not.toContain('convidou')
	})

	it('never logs the text or the params when params were passed', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => undefined)
		const seen: IntlError[] = []
		const incompleteValues = {
			inviter: 'Bia Secreta',
		} as unknown as {
			inviter: string
			organization: string
		}
		const lenient = await service().get('pt-BR')
		const observed = await service({
			onError: (error) => seen.push(error),
		}).get('pt-BR')

		expect(lenient('iam.invite.subject', incompleteValues)).toBe(
			'iam.invite.subject',
		)
		observed('iam.invite.subject', incompleteValues)

		// What use-intl's error carries — and the default warning must not.
		expect(seen[0]?.code).toBe('FORMATTING_ERROR')
		expect(seen[0]?.message).toContain('convidou você para')
		expect(warn).toHaveBeenCalledTimes(1)
		expect(warn).toHaveBeenCalledWith(
			"FORMATTING_ERROR 'iam.invite.subject' (pt-br)",
		)
		expect(JSON.stringify(warn.mock.calls)).not.toMatch(/Bia|Secreta|convid/)
	})
})

describe('I18nService.get — types', () => {
	it('is typed by the registry', async () => {
		// The calls below also run; the ones tsc refuses fail at runtime too.
		vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
		const t = await service().get('en')

		expectTypeOf<I18nMessages>().toEqualTypeOf<Messages>()
		expectTypeOf(t).toEqualTypeOf<I18nTranslator>()

		// @ts-expect-error not a key of the base locale
		t('iam.invite.title')
		// @ts-expect-error `organization` is required
		t('iam.invite.subject', {
			inviter: 'Bia',
		})
		t('iam.invite.subject', {
			inviter: 'Bia',
			// @ts-expect-error `org` is not a param of the message
			org: 'Acme',
			organization: 'Acme',
		})
		t('iam.invite.pending', {
			// @ts-expect-error `count` must be a number
			count: '2',
		})
		t('iam.welcome.since', {
			// @ts-expect-error `joined` must be a Date
			joined: '2026-10-24',
		})
		expect(
			t('iam.invite.pending', {
				count: 3,
			}),
		).toBe('3 pending invites')
	})

	it('types messages by the base locale', () => {
		expect(() =>
			service({
				messages: {
					...messages,
					es: {
						// @ts-expect-error `welcome` is missing from the iam namespace
						iam: {
							invite: messages.es.iam.invite,
						},
					},
				},
			}),
		).toThrow(I18nMessagesInvalidError)
	})
})

describe('I18nService.get — strict', () => {
	/** What `run` threw, as an `I18nMessageFailedError`. */
	function failure(run: () => unknown): I18nMessageFailedError {
		try {
			run()
		} catch (error) {
			if (error instanceof I18nMessageFailedError) {
				return error
			}
			throw error
		}
		throw new Error('expected i18n.message_failed')
	}

	it('throws i18n.message_failed for a missing key, with key and reason', async () => {
		const t = await service().get('pt-BR', {
			strict: true,
		})
		const error = failure(() =>
			t('iam.invite.title' as 'iam.welcome.subject', {
				name: 'Ana',
			}),
		)

		expect(error.code).toBe('i18n.message_failed')
		expect(error.message).toBe('A message could not be translated.')
		expect(error.name).toBe('I18nMessageFailedError')
		expect(error).toMatchObject({
			key: 'iam.invite.title',
			reason: 'MISSING_MESSAGE',
		})
	})

	it('throws for a param that fails to format, never quoting text or params', async () => {
		const t = await service().get('pt-BR', {
			strict: true,
		})
		const error = failure(() =>
			t('iam.welcome.since', {
				joined: 'Bia Secreta' as unknown as Date,
			}),
		)

		expect(error).toMatchObject({
			key: 'iam.welcome.since',
			reason: 'FORMATTING_ERROR',
		})
		expect(`${error.message} ${JSON.stringify(error)}`).not.toMatch(
			/Bia|Secreta|Membro/,
		)
	})

	it('throws for a missing param and for a key that is a branch', async () => {
		const t = (await service().get('en', {
			strict: true,
		})) as unknown as (key: string, values?: object) => string

		expect(
			failure(() =>
				t('iam.invite.subject', {
					inviter: 'Bia',
				}),
			),
		).toMatchObject({
			key: 'iam.invite.subject',
			reason: 'FORMATTING_ERROR',
		})
		expect(failure(() => t('iam.invite.subject'))).toMatchObject({
			key: 'iam.invite.subject',
			reason: 'FORMATTING_ERROR',
		})
		expect(failure(() => t('iam.invite'))).toMatchObject({
			key: 'iam.invite',
			reason: 'INSUFFICIENT_PATH',
		})
	})

	it('still translates, and caches apart from the lenient t', async () => {
		const i18n = service()
		const strict = await i18n.get('pt-BR', {
			strict: true,
		})
		const lenient = await i18n.get('pt-br')

		expect(
			strict('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('Boas-vindas, Ana!')
		expect(
			strict('iam.invite.pending', {
				count: 2,
			}),
		).toBe('2 convites pendentes')
		expect(strict).not.toBe(lenient)
		expect(
			await i18n.get('pt_BR', {
				strict: true,
			}),
		).toBe(strict)
		expect(await i18n.get('pt-BR')).toBe(lenient)
		expect(
			lenient('iam.invite.title' as 'iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('iam.invite.title')
	})

	it('reports to onError, and does not warn by default', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => undefined)
		const errors: IntlError[] = []
		const observed = await service({
			onError: (error) => errors.push(error),
		}).get('en', {
			strict: true,
		})
		const silent = await service().get('en', {
			strict: true,
		})
		const missing = 'iam.invite.title' as 'iam.welcome.subject'

		failure(() =>
			observed(missing, {
				name: 'Ana',
			}),
		)
		failure(() =>
			silent(missing, {
				name: 'Ana',
			}),
		)

		expect(errors.map((error) => error.code)).toEqual([
			'MISSING_MESSAGE',
		])
		expect(warn).not.toHaveBeenCalled()
	})
})

describe('I18nService.get — messages checked against the fallback', () => {
	const broken = {
		iam: {
			...messages['pt-br'].iam,
			invite: {
				pending: '{count, plural, one {# convite} other {# convites}',
				subject: '{inviter} convidou você para {org}',
			},
		},
	}

	it("rejects a loader's messages that drift, and does not cache them", async () => {
		const loader = vi
			.fn<() => unknown>()
			.mockReturnValueOnce(broken)
			.mockReturnValue(messages['pt-br'])
		const i18n = service({
			messages: {
				...messages,
				'pt-br': loader as never,
			},
		})

		const first = await i18n.get('pt-BR').catch((error: unknown) => error)

		expect(first).toBeInstanceOf(I18nMessagesInvalidError)
		expect((first as I18nMessagesInvalidError).code).toBe(
			'i18n.messages_invalid',
		)
		expect(first as I18nMessagesInvalidError).toMatchObject({
			keys: [
				'iam.invite.pending',
				'iam.invite.subject',
			],
			locale: 'pt-br',
		})
		expect(JSON.stringify(first)).not.toContain('convid')
		await expect(
			i18n.get('pt-BR', {
				strict: true,
			}),
		).resolves.toBeTypeOf('function')
		expect(loader).toHaveBeenCalledTimes(2)
	})

	it("checks the fallback's own loader against itself", async () => {
		const i18n = service({
			messages: {
				...messages,
				en: () => ({
					iam: {
						...messages.en.iam,
						welcome: {
							...messages.en.iam.welcome,
							subject: 'Welcome, {name!',
						},
					},
				}),
			},
		})

		await expect(i18n.get('es')).rejects.toBeInstanceOf(
			I18nMessagesInvalidError,
		)
		await expect(i18n.get('en')).rejects.toMatchObject({
			keys: [
				'iam.welcome.subject',
			],
			locale: 'en',
		})
	})

	it('checks an object locale when the fallback is a loader', async () => {
		const i18n = service({
			messages: {
				en: () => messages.en,
				es: messages.es,
				'pt-br': broken as never,
			},
		})

		await expect(i18n.get('es')).resolves.toBeTypeOf('function')
		await expect(i18n.get('pt-BR')).rejects.toBeInstanceOf(
			I18nMessagesInvalidError,
		)
	})
})

describe('I18nService.get — loaderTimeout', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('rejects a loader that never settles, and loads again next time', async () => {
		vi.useFakeTimers()
		const loader = vi
			.fn<() => Promise<Messages>>()
			.mockReturnValueOnce(new Promise<Messages>(() => {}))
			.mockResolvedValue(messages.en)
		const i18n = service({
			loaderTimeout: 2_000,
			messages: {
				...messages,
				es: loader,
			},
		})

		const first = i18n.get('es').catch((error: unknown) => error)

		await vi.advanceTimersByTimeAsync(1_999)
		expect(loader).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)

		const error = await first

		expect(error).toBeInstanceOf(I18nLoaderTimeoutError)
		expect(error).toMatchObject({
			code: 'i18n.loader_timeout',
			locale: 'es',
			message: 'The translations of a locale took too long to load.',
			timeout: 2_000,
		})
		await expect(i18n.get('es')).resolves.toBeTypeOf('function')
		expect(loader).toHaveBeenCalledTimes(2)
	})

	it('waits 10 s by default', async () => {
		vi.useFakeTimers()
		const i18n = service({
			messages: {
				...messages,
				es: () => new Promise<Messages>(() => {}),
			},
		})
		let settled = false
		const pending = i18n.get('es').catch((error: unknown) => {
			settled = true
			return error
		})

		await vi.advanceTimersByTimeAsync(9_999)
		expect(settled).toBe(false)
		await vi.advanceTimersByTimeAsync(1)
		expect(await pending).toBeInstanceOf(I18nLoaderTimeoutError)
	})
})

describe('I18nService.t', () => {
	it('translates one key in the resolved locale', async () => {
		const i18n = service()

		await expect(
			i18n.t('pt-BR', 'iam.welcome.subject', {
				name: 'Ana',
			}),
		).resolves.toBe('Boas-vindas, Ana!')
		await expect(
			i18n.t('es-MX', 'iam.invite.subject', {
				inviter: 'Bia',
				organization: 'Acme',
			}),
		).resolves.toBe('Bia te invitó a Acme')
		await expect(
			i18n.t(null, 'iam.invite.pending', {
				count: 2,
			}),
		).resolves.toBe('2 pending invites')
	})

	it('takes no values for a message without params, lenient or strict', async () => {
		const i18n = service()

		await expect(i18n.t('pt-BR', 'iam.welcome.signature')).resolves.toBe(
			'Equipe Acme',
		)
		await expect(i18n.strict('es', 'iam.welcome.signature')).resolves.toBe(
			'El equipo de Acme',
		)
		await expect(
			i18n.strict('en', 'iam.invite.pending', {
				count: 3,
			}),
		).resolves.toBe('3 pending invites')
	})

	it("calls get's cached t: one load per locale, shared with get", async () => {
		const { sources, spy } = loaders((locale) => messages[locale as 'en'])
		const i18n = service({
			messages: sources,
		})
		const get = vi.spyOn(i18n, 'get')
		const options = {
			strict: true,
		}

		await i18n.t('pt-BR', 'iam.welcome.subject', {
			name: 'Ana',
		})
		await i18n.t('pt', 'iam.welcome.signature')
		await i18n.strict('pt-br', 'iam.welcome.signature')
		const lenient = await i18n.get('pt_BR')
		const strict = await i18n.get('pt-BR', options)

		expect(get.mock.calls).toEqual([
			[
				'pt-BR',
				{
					strict: false,
				},
			],
			[
				'pt',
				{
					strict: false,
				},
			],
			[
				'pt-br',
				options,
			],
			[
				'pt_BR',
			],
			[
				'pt-BR',
				options,
			],
		])
		expect(await get.mock.results[0]?.value).toBe(lenient)
		expect(await get.mock.results[1]?.value).toBe(lenient)
		expect(await get.mock.results[2]?.value).toBe(strict)
		expect(spy.mock.calls).toEqual([
			[
				'pt-br',
			],
			[
				'en',
			],
		])
	})

	it('resolves to the key and calls onError when lenient', async () => {
		const errors: IntlError[] = []
		const i18n = service({
			onError: (error) => errors.push(error),
		})

		await expect(
			i18n.t('pt-BR', 'iam.invite.title' as 'iam.welcome.subject', {
				name: 'Ana',
			}),
		).resolves.toBe('iam.invite.title')
		expect(errors.map((error) => error.code)).toEqual([
			'MISSING_MESSAGE',
		])
	})

	it('rejects with i18n.message_failed when strict, never quoting text or params', async () => {
		const i18n = service()
		const missing = await i18n
			.strict('pt-BR', 'iam.invite.title' as 'iam.welcome.subject', {
				name: 'Ana',
			})
			.catch((error: unknown) => error)
		const unformatted = await i18n
			.strict('pt-BR', 'iam.welcome.since', {
				joined: 'Bia Secreta' as unknown as Date,
			})
			.catch((error: unknown) => error)

		expect(missing).toBeInstanceOf(I18nMessageFailedError)
		expect(missing).toMatchObject({
			code: 'i18n.message_failed',
			key: 'iam.invite.title',
			reason: 'MISSING_MESSAGE',
		})
		expect(unformatted).toMatchObject({
			code: 'i18n.message_failed',
			key: 'iam.welcome.since',
			reason: 'FORMATTING_ERROR',
		})
		expect(
			`${(unformatted as Error).message} ${JSON.stringify(unformatted)}`,
		).not.toMatch(/Bia|Secreta|Membro/)
	})

	it('rejects when the loader fails, and loads again next time', async () => {
		const failure = new Error('locale file missing')
		const loader = vi
			.fn<() => Promise<Messages>>()
			.mockRejectedValueOnce(failure)
			.mockResolvedValue(messages.es as unknown as Messages)
		const i18n = service({
			messages: {
				...messages,
				es: loader,
			},
		})

		await expect(i18n.t('es', 'iam.welcome.signature')).rejects.toBe(failure)
		await expect(i18n.t('es', 'iam.welcome.signature')).resolves.toBe(
			'El equipo de Acme',
		)
		expect(loader).toHaveBeenCalledTimes(2)
	})

	it('t and strict are typed like the t of get', async () => {
		// The calls below also run; the ones tsc refuses fail at runtime too.
		vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
		const i18n = service()

		expectTypeOf(i18n.t('en', 'iam.welcome.signature')).toEqualTypeOf<
			Promise<string>
		>()
		expectTypeOf(i18n.strict('en', 'iam.welcome.signature')).toEqualTypeOf<
			Promise<string>
		>()
		expectTypeOf<Parameters<I18nTranslator>[0]>().toEqualTypeOf<
			| 'iam.invite.pending'
			| 'iam.invite.subject'
			| 'iam.welcome.since'
			| 'iam.welcome.signature'
			| 'iam.welcome.subject'
		>()

		// @ts-expect-error not a key of the base locale
		await i18n.t('en', 'iam.invite.title')
		// @ts-expect-error the message has params: values are required
		await i18n.t('en', 'iam.invite.subject')
		// @ts-expect-error `organization` is required
		await i18n.t('en', 'iam.invite.subject', {
			inviter: 'Bia',
		})
		await i18n.t('en', 'iam.invite.subject', {
			inviter: 'Bia',
			// @ts-expect-error `org` is not a param of the message
			org: 'Acme',
			organization: 'Acme',
		})
		await i18n.t('en', 'iam.invite.pending', {
			// @ts-expect-error `count` must be a number
			count: '2',
		})
		// @ts-expect-error the message has no params: values are `undefined`
		await i18n.t('en', 'iam.welcome.signature', {
			name: 'Ana',
		})
		// @ts-expect-error there are no options: strict is its own method
		await i18n.t('en', 'iam.welcome.signature', {
			strict: true,
		})
		await i18n.t(
			'en',
			'iam.invite.pending',
			{
				count: 1,
			},
			// @ts-expect-error there is no fourth argument
			{
				strict: true,
			},
		)
		// @ts-expect-error not a key of the base locale
		await i18n.strict('en', 'iam.invite.title').catch(() => undefined)
		// @ts-expect-error the message has params: values are required
		await i18n.strict('en', 'iam.invite.subject').catch(() => undefined)
		// @ts-expect-error the message has no params: values are `undefined`
		await i18n.strict('en', 'iam.welcome.signature', {
			name: 'Ana',
		})
		await i18n
			.strict('en', 'iam.invite.pending', {
				// @ts-expect-error `count` must be a number
				count: '2',
			})
			.catch(() => undefined)
	})
})
