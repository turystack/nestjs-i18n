import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
	describeArchitecture,
	describeI18nArchitecture,
	resetI18nArchitecture,
} from '@/architecture.js'
import { I18nModule } from '@/i18n.module.js'
import type { I18nModuleOptions } from '@/i18n.types.js'

// Only the locales are read; the messages' shape is the registry's concern.
const messages = {
	en: {
		hello: 'Hello',
	},
	'pt-br': {
		hello: 'Olá',
	},
} as unknown as I18nModuleOptions['messages']

describe('describeI18nArchitecture', () => {
	beforeEach(() => resetI18nArchitecture())
	afterEach(() => resetI18nArchitecture())

	it('describes nothing before forRoot', () => {
		expect(describeI18nArchitecture()).toEqual([])
	})

	it('lists the locales forRoot declared, sorted, with the fallback', () => {
		I18nModule.forRoot({
			fallback: 'pt-br',
			locales: [
				'pt-br',
				'en',
			],
			messages,
		})

		expect(describeArchitecture()).toEqual([
			{
				items: [
					{
						fallback: false,
						id: 'en',
					},
					{
						fallback: true,
						id: 'pt-br',
					},
				],
				section: 'i18n',
				source: '@turystack/nestjs-i18n',
				version: 1,
			},
		])
	})

	it('joins the locales of every forRoot, once each', () => {
		I18nModule.forRoot({
			fallback: 'en',
			locales: [
				'en',
			],
			messages,
		})
		I18nModule.forRoot({
			fallback: 'en',
			locales: [
				'en',
				'es',
			],
			messages,
		})

		const [section] = describeI18nArchitecture()
		expect(section.items.map(({ id }) => id)).toEqual([
			'en',
			'es',
		])
	})

	it('records nothing for a factory: its locales are only known at boot', () => {
		I18nModule.forRoot(() => ({
			fallback: 'en',
			locales: [
				'en',
			],
			messages,
		}))

		expect(describeI18nArchitecture()).toEqual([])
	})

	it('is plain JSON on globalThis, with no message and no environment value', () => {
		process.env.I18N_ARCHITECTURE_PROBE = 'segredo-xyz'
		try {
			I18nModule.forRoot({
				fallback: 'en',
				locales: [
					'en',
					'pt-br',
				],
				messages,
			})
			const sections = describeI18nArchitecture()
			const json = JSON.stringify(sections)

			expect(JSON.parse(json)).toEqual(sections)
			expect(json).not.toContain('segredo-xyz')
			expect(json).not.toContain('Olá')
			expect(
				(globalThis as Record<symbol, unknown>)[
					Symbol.for('@turystack/nestjs-i18n:architecture')
				],
			).toMatchObject({
				locales: [
					'en',
					'pt-br',
				],
			})
		} finally {
			delete process.env.I18N_ARCHITECTURE_PROBE
		}
	})
})
