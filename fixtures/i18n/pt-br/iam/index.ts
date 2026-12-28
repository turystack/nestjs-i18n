import type { LocaleMessages } from '@turystack/i18n'

import type en from '../../en/iam/index.js'

export default {
	invite: {
		pending:
			'{count, plural, one {# convite pendente} other {# convites pendentes}}',
		subject: '{inviter} convidou você para {organization}',
	},
	welcome: {
		signature: 'Equipe Acme',
		since: 'Membro desde {joined, date, short}',
		subject: 'Boas-vindas, {name}!',
	},
} satisfies LocaleMessages<typeof en>
