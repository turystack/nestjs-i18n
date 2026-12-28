/** How long a loader may run, in ms, when `loaderTimeout` is not set. */
export const DEFAULT_LOADER_TIMEOUT = 10_000

/** The time zone dates are formatted in when `timeZone` is not set. */
export const DEFAULT_TIME_ZONE = 'UTC'

/** DI token for the options `I18nModule.forRoot` validated at boot. */
export const I18N_OPTIONS = Symbol('I18N_OPTIONS')
