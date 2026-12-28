export default {
	invite: {
		pending:
			'{count, plural, one {# pending invite} other {# pending invites}}',
		subject: '{inviter} invited you to {organization}',
	},
	welcome: {
		signature: 'The Acme team',
		since: 'Member since {joined, date, short}',
		subject: 'Welcome, {name}!',
	},
} as const
