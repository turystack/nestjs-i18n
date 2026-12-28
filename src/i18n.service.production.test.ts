import { Logger } from '@nestjs/common'
import type { IntlError } from 'use-intl/core'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { I18nMessageFailedError } from '@/i18n.errors.js'
import { validateOptions } from '@/i18n.options.js'
import { I18nService } from '@/i18n.service.js'

import { baseLocale, locales, messages } from '../fixtures/i18n/index.js'

// A server runs use-intl's production build (no `development` condition);
// Vitest resolves the development one. These swap it in.
vi.mock('use-intl/core', async () => {
	const production = new URL(
		'../node_modules/use-intl/dist/esm/production/core.js',
		import.meta.url,
	).pathname

	return await import(/* @vite-ignore */ production)
})
vi.mock('use-intl/format-message', async () => {
	const production = new URL(
		'../node_modules/use-intl/dist/esm/production/format-message/index.js',
		import.meta.url,
	).pathname

	return await import(/* @vite-ignore */ production)
})

const i18n = new I18nService(
	validateOptions({
		fallback: baseLocale,
		locales,
		messages,
	}),
)

describe("I18nService.get — use-intl's production build", () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('runs on the production build', async () => {
		const core = await import('use-intl/core')
		const t = core.createTranslator({
			locale: 'en',
			messages: {
				hi: 'Hi {name}',
			},
			onError: () => undefined,
			timeZone: 'UTC',
		}) as unknown as (key: string) => string

		// The production fast path: no values, no formatting, no error.
		expect(t('hi')).toBe('Hi {name}')
	})

	it('a strict t still throws for a message called without its params', async () => {
		const t = (await i18n.get('pt-BR', {
			strict: true,
		})) as unknown as (key: string) => string

		expect(() => t('iam.invite.subject')).toThrow(I18nMessageFailedError)
	})

	it('a strict t translates a message with no params', async () => {
		const t = (await i18n.get('en', {
			strict: true,
		})) as unknown as (key: string, values?: object) => string

		expect(
			t('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('Welcome, Ana!')
	})

	it('a lenient t returns the key and warns for a message without its params', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => undefined)
		const t = (await i18n.get('pt-BR')) as unknown as (key: string) => string

		expect(t('iam.invite.subject')).toBe('iam.invite.subject')
		expect(warn).toHaveBeenCalledTimes(1)
		expect(warn).toHaveBeenCalledWith(
			"FORMATTING_ERROR 'iam.invite.subject' (pt-br)",
		)
	})

	it('a lenient t with onError calls it and returns the key', async () => {
		const seen: IntlError[] = []
		const observed = new I18nService(
			validateOptions({
				fallback: baseLocale,
				locales,
				messages,
				onError: (error) => seen.push(error),
			}),
		)
		const t = (await observed.get('pt-BR')) as unknown as (
			key: string,
		) => string

		expect(t('iam.invite.subject')).toBe('iam.invite.subject')
		expect(seen.map((error) => error.code)).toEqual([
			'FORMATTING_ERROR',
		])
	})

	it('a lenient t still formats a message given its params', async () => {
		const t = (await i18n.get('en')) as unknown as (
			key: string,
			values?: object,
		) => string

		expect(
			t('iam.welcome.subject', {
				name: 'Ana',
			}),
		).toBe('Welcome, Ana!')
	})
})

describe("I18nService.t — use-intl's production build", () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('translates a message with no params, strict or lenient', async () => {
		await expect(i18n.t('pt-BR', 'iam.welcome.signature')).resolves.toBe(
			'Equipe Acme',
		)
		await expect(i18n.strict('en', 'iam.welcome.signature')).resolves.toBe(
			'The Acme team',
		)
	})

	it('a strict t rejects for a message called without its params', async () => {
		const strict = i18n.strict as unknown as (
			locale: string,
			key: string,
		) => Promise<string>

		await expect(
			strict.call(i18n, 'pt-BR', 'iam.invite.subject'),
		).rejects.toMatchObject({
			code: 'i18n.message_failed',
			key: 'iam.invite.subject',
			reason: 'FORMATTING_ERROR',
		})
	})

	it('a lenient t resolves to the key and warns for a message without its params', async () => {
		const warn = vi
			.spyOn(Logger.prototype, 'warn')
			.mockImplementation(() => undefined)
		const t = i18n.t as unknown as (
			locale: string,
			key: string,
		) => Promise<string>

		await expect(t.call(i18n, 'pt-BR', 'iam.invite.subject')).resolves.toBe(
			'iam.invite.subject',
		)
		expect(warn).toHaveBeenCalledWith(
			"FORMATTING_ERROR 'iam.invite.subject' (pt-br)",
		)
	})
})
