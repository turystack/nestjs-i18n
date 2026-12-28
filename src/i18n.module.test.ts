import { Global, Injectable, Module } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { ConfigService } from '@turystack/nestjs-config'
import { describe, expect, it } from 'vitest'

import { I18nModule } from '@/i18n.module.js'
import { I18nService } from '@/i18n.service.js'
import type { I18nModuleOptions } from '@/i18n.types.js'

import { baseLocale, locales, messages } from '../fixtures/i18n/index.js'

const OPTIONS: I18nModuleOptions = {
	fallback: baseLocale,
	locales,
	messages,
}

const config = {
	get: (key: string) =>
		({
			I18N_FALLBACK: 'pt-br',
			I18N_LOCALES: 'en,pt-br,es',
			I18N_TIME_ZONE: 'America/Sao_Paulo',
		})[key],
} as unknown as ConfigService

/** Stands in for the app's global `ConfigModule`. */
@Global()
@Module({
	exports: [
		ConfigService,
	],
	providers: [
		{
			provide: ConfigService,
			useValue: config,
		},
	],
})
class FakeConfigModule {}

/** A feature module that never imports `I18nModule` — `forRoot` is global. */
@Injectable()
class WelcomeEmail {
	constructor(private readonly i18nService: I18nService) {}

	async subject(locale: string, name: string): Promise<string> {
		const t = await this.i18nService.get(locale)

		return t('iam.welcome.subject', {
			name,
		})
	}
}

@Module({
	exports: [
		WelcomeEmail,
	],
	providers: [
		{
			inject: [
				I18nService,
			],
			provide: WelcomeEmail,
			useFactory: (i18n: I18nService) => new WelcomeEmail(i18n),
		},
	],
})
class IamModule {}

describe('I18nModule.forRoot', () => {
	it('provides I18nService from plain options, app-wide', async () => {
		const moduleRef = await Test.createTestingModule({
			imports: [
				I18nModule.forRoot(OPTIONS),
				IamModule,
			],
		}).compile()

		await expect(
			moduleRef.get(WelcomeEmail).subject('pt-BR', 'Ana'),
		).resolves.toBe('Boas-vindas, Ana!')
		await moduleRef.close()
	})

	it('resolves options from ConfigService', async () => {
		const moduleRef = await Test.createTestingModule({
			imports: [
				FakeConfigModule,
				I18nModule.forRoot((env) => ({
					fallback: env.get('I18N_FALLBACK' as never) as string,
					locales: (env.get('I18N_LOCALES' as never) as string).split(','),
					messages,
					timeZone: env.get('I18N_TIME_ZONE' as never) as string,
				})),
			],
		}).compile()

		const i18n = moduleRef.get(I18nService)
		const t = await i18n.get('en')

		expect(i18n.resolve('de')).toBe('pt-br')
		expect(i18n.resolve('es-MX')).toBe('es')
		// 02:30 UTC is still the 24th in São Paulo.
		expect(
			t('iam.welcome.since', {
				joined: new Date('2026-10-25T02:30:00Z'),
			}),
		).toBe('Member since 10/24/26')
		await moduleRef.close()
	})

	it('fails the boot when a factory has no ConfigModule', async () => {
		await expect(
			Test.createTestingModule({
				imports: [
					I18nModule.forRoot(() => OPTIONS),
				],
			}).compile(),
		).rejects.toThrow(/requires ConfigModule/)
	})

	it('fails the boot on options it cannot serve', async () => {
		await expect(
			Test.createTestingModule({
				imports: [
					I18nModule.forRoot({
						...OPTIONS,
						fallback: 'de',
					}),
				],
			}).compile(),
		).rejects.toThrow("[I18nModule] fallback 'de' is not one of locales")
	})

	it('fails the boot on a locale with no messages', async () => {
		await expect(
			Test.createTestingModule({
				imports: [
					I18nModule.forRoot({
						...OPTIONS,
						messages: {
							en: messages.en,
							'pt-br': messages['pt-br'],
						},
					}),
				],
			}).compile(),
		).rejects.toThrow("[I18nModule] messages has no entry for 'es'")
	})

	it('fails the boot when a locale drifted from the fallback', async () => {
		await expect(
			Test.createTestingModule({
				imports: [
					I18nModule.forRoot({
						...OPTIONS,
						messages: {
							...messages,
							es: {
								iam: {
									...messages.es.iam,
									invite: {
										...messages.es.iam.invite,
										subject: '{inviter} te invitó a {org}',
									},
								},
							},
						},
					}),
				],
			}).compile(),
		).rejects.toMatchObject({
			code: 'i18n.messages_invalid',
			keys: [
				'iam.invite.subject',
			],
			locale: 'es',
			message: 'The translations of a locale do not match the fallback.',
		})
	})
})
