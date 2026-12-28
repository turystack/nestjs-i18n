<div align="center">
  <a href="https://tury.dev"><img src="https://tury.dev/logo.svg" alt="Turystack" width="88" height="88" /></a>
  <h1>@turystack/nestjs-i18n</h1>
  <p>Typed translations on a NestJS server, for the e-mails and messages it sends to people.</p>
  <p>
    <a href="https://www.npmjs.com/package/@turystack/nestjs-i18n"><img src="https://img.shields.io/npm/v/@turystack/nestjs-i18n" alt="npm version" /></a>
    <a href="https://github.com/turystack/nestjs-i18n/actions/workflows/typecheck.yml"><img src="https://github.com/turystack/nestjs-i18n/actions/workflows/typecheck.yml/badge.svg?branch=main" alt="Typecheck and Lint" /></a>
    <a href="https://github.com/turystack/nestjs-i18n/actions/workflows/tests.yml"><img src="https://github.com/turystack/nestjs-i18n/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests" /></a>
    <a href="https://github.com/turystack/nestjs-i18n/actions/workflows/build.yml"><img src="https://github.com/turystack/nestjs-i18n/actions/workflows/build.yml/badge.svg?branch=main" alt="Build" /></a>
    <a href="https://github.com/turystack/nestjs-i18n/actions/workflows/tests.yml"><img src="https://img.shields.io/badge/coverage-%E2%89%A585%25%20per%20file-brightgreen" alt="Coverage of at least 85% in every file" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
    <a href="https://github.com/turystack/nestjs-i18n/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
  <p>
    <a href="https://tury.dev/libs/nestjs-i18n">Documentation</a> ·
    <a href="https://www.npmjs.com/package/@turystack/nestjs-i18n">npm</a> ·
    <a href="https://github.com/turystack/nestjs-i18n/issues">Issues</a>
  </p>
</div>

## What it solves

- **Keys and params checked by the compiler.**
- **Every locale checked at boot** against the fallback: same keys, valid ICU, same arguments.
- **A strict `t` for e-mails:** it throws instead of sending a raw key.
- **Locales loaded on demand** and cached.

## Installation

```bash
pnpm add @turystack/nestjs-i18n
```

### Peer dependencies

The host application provides these:

```bash
pnpm add @nestjs/common @turystack/exceptions @turystack/i18n @turystack/nestjs-config react reflect-metadata use-intl
```

`react` is there because `use-intl/core` imports it at runtime, even on a
server that renders nothing.

## Example

```ts
import { Injectable, Module } from '@nestjs/common'
import { I18nModule, I18nService } from '@turystack/nestjs-i18n'

const en = { welcome: { subject: 'Welcome, {name}' } }
const ptBr = { welcome: { subject: 'Boas-vindas, {name}' } }

declare module '@turystack/nestjs-i18n' {
  interface I18nRegistry {
    messages: typeof en
  }
}

@Injectable()
export class WelcomeEmail {
  constructor(private readonly i18n: I18nService) {}

  subject(locale: string, name: string) {
    return this.i18n.strict(locale, 'welcome.subject', { name })
  }
}

@Module({
  imports: [
    I18nModule.forRoot({
      fallback: 'en',
      locales: ['en', 'pt-br'],
      messages: { en, 'pt-br': ptBr },
    }),
  ],
  providers: [WelcomeEmail],
})
export class AppModule {}
```

## Overview

Server-side translations for NestJS over use-intl: `I18nModule.forRoot` and
an `I18nService` that resolves a locale, caches one typed `t` per locale and
translates a key in one call.
The backend translates what it sends to a person — emails — and nothing
else: errors stay codes.

```ts
I18nModule.forRoot({
  locales,                          // ['en', 'pt-br', 'es']
  fallback: baseLocale,             // one of locales, checked at boot
  messages: { en, 'pt-br': ptBr, es: () => import('./i18n/es/index.js') },
  timeZone: 'UTC',                  // default
  loaderTimeout: 10_000,            // default, ms
})

declare module '@turystack/nestjs-i18n' {
  interface I18nRegistry { messages: Messages }
}

// one key, in one call ('pt-BR' → 'pt-br'); key and params checked by tsc
const subject = await this.i18n.t(user.locale, 'iam.welcome.subject', { name: user.name })
await this.i18n.strict(user.locale, 'iam.invite.subject', { orgName }) // emails
await this.i18n.strict(user.locale, 'iam.invite.cta')                  // no params

// several keys: get the t once, call it per key
const t = await this.i18n.get(user.locale, { strict: true })
t('iam.invite.subject', { orgName })
t('iam.invite.cta')
```

`t` (lenient) and `strict` are for one key; `get` returns the same cached
`t` to call for several. Both take `(locale, key, values?)`: values are
required when the message has params, and left out when it has none.

A locale or a `fallback` that `Intl` rejects (`pt_BR`; write `pt-br`) fails
the boot. Every locale is checked against `fallback` with `checkMessages` from
`@turystack/i18n`: same keys, none with a `.`, valid ICU, same arguments. Objects are checked
at boot, a loader's result when it loads. A mismatch throws
`i18n.messages_invalid` with `locale` and `keys` on the error — never the text,
and never in an API error body. A rejected
or timed-out loader (`i18n.loader_timeout`) is not cached.

A missing key or a message that fails to format — one called without its
params included, on use-intl's production build as on development — calls
`onError`. The default `t` then returns the key — by default with a warning on the Nest
`Logger` (`'I18n'`) carrying the code and the key, never params or text.
The strict `t` throws `i18n.message_failed` with `key` and `reason` on the error instead,
so a raw key never reaches an email. `i18n.t` and `i18n.strict` call those
same `t`s: they resolve to what the `t` returns and reject with what it throws.

## Architecture

`I18nModule.forRoot` given a plain object also records its `locales` and
`fallback` for the project's architecture document;
`@turystack/nestjs-i18n/architecture` describes them as the `i18n` section,
`{ id: 'pt-br', fallback: true }` per locale. A factory's locales are only
known at boot and are not recorded. The registry lives on `globalThis`
(`Symbol.for('@turystack/nestjs-i18n:architecture')`, `{ locales, fallbacks }`)
— `@turystack/nestjs-notifications` reads `locales` from it to say which languages
its templates go out in. Only what the process imported is described; no
message is ever recorded. `resetI18nArchitecture()` empties it (tests).

## Documentation

Options, API reference and examples:

**https://tury.dev/libs/nestjs-i18n**

## Development

```bash
pnpm install
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

`fixtures/i18n` is an app's `src/i18n` in the turystack layout: `en`,
`pt-br` and `es`, each with an `iam` namespace, and the registry.

## License

[MIT](https://github.com/turystack/nestjs-i18n/blob/main/LICENSE) © Turystack
