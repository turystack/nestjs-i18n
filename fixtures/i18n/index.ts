import en from './en/index.js'
import es from './es/index.js'
import ptBr from './pt-br/index.js'

export const locales = [
	'en',
	'pt-br',
	'es',
] as const

export const baseLocale = 'en'

export type Locale = (typeof locales)[number]

export type Messages = typeof en

/** The API bundles every locale: one object, keyed as `locales` spells them. */
export const messages = {
	en,
	es,
	'pt-br': ptBr,
}
