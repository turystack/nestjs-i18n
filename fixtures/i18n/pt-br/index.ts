import type { LocaleMessages } from '@turystack/i18n'

import iam from './iam/index.js'

import type en from '../en/index.js'

export default {
	iam,
} satisfies LocaleMessages<typeof en>
