import { stripVTControlCharacters } from 'node:util'

import type { ArgumentsHost } from '@nestjs/common'
import { AppError, InternalServerError } from '@turystack/exceptions'
import { AppErrorTransform } from '@turystack/nestjs-server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
	I18nLoaderTimeoutError,
	I18nMessageFailedError,
	I18nMessagesInvalidError,
} from '@/i18n.errors.js'

const cases = [
	{
		code: 'i18n.messages_invalid',
		error: new I18nMessagesInvalidError('pt-br', [
			{
				key: 'iam.invite.subject',
				kind: 'missing',
			} as never,
		]),
		fields: {
			keys: [
				'iam.invite.subject',
			],
			locale: 'pt-br',
		},
		message: 'The translations of a locale do not match the fallback.',
	},
	{
		code: 'i18n.message_failed',
		error: new I18nMessageFailedError('iam.invite.title', 'MISSING_MESSAGE'),
		fields: {
			key: 'iam.invite.title',
			reason: 'MISSING_MESSAGE',
		},
		message: 'A message could not be translated.',
	},
	{
		code: 'i18n.loader_timeout',
		error: new I18nLoaderTimeoutError('es', 2_000),
		fields: {
			locale: 'es',
			timeout: 2_000,
		},
		message: 'The translations of a locale took too long to load.',
	},
]

describe('i18n errors', () => {
	it.each(cases)(
		'$code is a 500 with its code and a human message',
		({ code, error, fields, message }) => {
			expect(error).toBeInstanceOf(AppError)
			expect(error).toBeInstanceOf(InternalServerError)
			expect(error.code).toBe(code)
			expect(error.message).toBe(message)
			expect(error.statusCode).toBe(500)
			expect(error.metadata).toBeUndefined()
			expect(error).toMatchObject(fields)
			expect(
				(
					error.constructor as unknown as {
						code: string
					}
				).code,
			).toBe(code)
		},
	)
})

/**
 * What the real `AppErrorTransform` of `@turystack/nestjs-server` answers
 * for `error`, and what Nest's logger wrote while it did.
 */
function answer(error: Error): {
	body: Record<string, unknown>
	log: string
} {
	const written: string[] = []
	const capture = (chunk: unknown) => {
		written.push(String(chunk))

		return true
	}
	vi.spyOn(process.stdout, 'write').mockImplementation(capture)
	vi.spyOn(process.stderr, 'write').mockImplementation(capture)

	const response = {
		headersSent: false,
		json: vi.fn(),
		status: vi.fn(),
	}
	response.status.mockReturnValue(response)
	const host = {
		switchToHttp: () => ({
			getResponse: () => response,
		}),
	} as unknown as ArgumentsHost

	new AppErrorTransform().catch(error, host)
	vi.restoreAllMocks()

	return {
		body: response.json.mock.calls[0]?.[0] as Record<string, unknown>,
		log: stripVTControlCharacters(written.join('')),
	}
}

describe('i18n errors in the API body', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it.each(cases)(
		'$code answers code, message and status — locale and keys only in the log',
		({ code, error, fields, message }) => {
			const { body, log } = answer(error)

			expect(body).toEqual({
				code,
				message,
				status_code: 500,
			})
			expect(body).not.toHaveProperty('statusCode')

			for (const value of Object.values(fields).flat()) {
				expect(JSON.stringify(body)).not.toContain(JSON.stringify(value))
				expect(log).toContain(String(value))
			}
		},
	)
})
