import type { LocaleMessages } from '@turystack/i18n'

import type en from '../../en/iam/index.js'

export default {
	invite: {
		pending:
			'{count, plural, one {# invitación pendiente} other {# invitaciones pendientes}}',
		subject: '{inviter} te invitó a {organization}',
	},
	welcome: {
		signature: 'El equipo de Acme',
		since: 'Miembro desde {joined, date, short}',
		subject: '¡Bienvenido, {name}!',
	},
} satisfies LocaleMessages<typeof en>
