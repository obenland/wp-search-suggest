# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Project

WP Search Suggest is a WordPress.org plugin that adds title autocomplete to a theme’s search fields (`#s` / `[name="s"]`) with dependency-free JavaScript and a REST API route.

## Commands

The tests run in [`@wordpress/env`](https://www.npmjs.com/package/@wordpress/env). You need Docker, Composer and the Node version from `.nvmrc`.

```bash
# One-time setup
composer install
npm ci

# PHPUnit, on its own site from .wp-env.tests.json (port 8889)
npm run start:tests
npm run test-php
npm run test-php-multisite

# Both PHPUnit runs, failing below 100% line coverage, also of lines that run while WordPress
# loads the plugin. Needs Xdebug:
# npm run start:tests -- --xdebug=coverage
npm run test-php-coverage

# Development site with the plugin active (port 8888)
npm run start

# Playwright, on the development site. The first run downloads the browsers.
npm run test-e2e

# Fails if the last full Playwright run left any code in js/ unused
npm run test-js-coverage

# WordPress Coding Standards, as in CI
vendor/bin/phpcs --standard=WordPress --extensions=php --ignore="node_modules,vendor" .
```

`composer lint` and `composer lint:fix` fail without these arguments, because there is no ruleset file.

CI runs PHPUnit on PHP 7.4 and 8.4 against the latest WordPress, single-site and multisite. Both jobs are required on `trunk`, and so is the Playwright job, which also checks the script coverage. Don’t add `paths:` or `paths-ignore:` filters under `pull_request` in `phpunit.yml` or `playwright.yml`: a required check that never reports blocks the PR. The PHP coverage check runs on every PR, except those that only touch `.wordpress-org/` or `.gitignore`.

Actions in `.github/workflows/` are pinned to a full commit, with the version in a comment; Dependabot updates both. A tag can be moved to other code, and some of these steps see the WordPress.org password.

## Architecture

**Single-file plugin.** All PHP lives in `wp-search-suggest.php`. Don’t introduce classes or autoloading without a reason.

**Request flow:**
1. `wpss_init` (priority 9 on `init`) registers the script + style. `wpss_localize_script` (on `wp_enqueue_scripts`, when multilingual plugins know the page’s language) exposes `wpss_options` to the front end: the REST URL, with a `lang` parameter on Polylang and WPML sites, and the translated texts.
2. `wpss_enqueue_scripts` (on `wp_enqueue_scripts`) actually enqueues them on the front end.
3. The frontend JS (`js/wpss-search-suggest.dev.js`) turns every search field into an ARIA combobox and requests `wp-search-suggest/v1/suggestions?search=…` once typing pauses.
4. On selection, the JS goes to the suggestion’s `url`; a suggestion without one is submitted as a search. When a request fails, the list stays closed and the search form works as usual.

**One REST route.** `wpss_get_suggestions()` runs `WP_Query` against the typed string and returns a list of suggestions, each with an HTML `title` and a `url`. Only logged-in users get a `wp_rest` nonce, which makes the request theirs, so filters can add members-only posts. If WordPress rejects it (403), the JS drops it and repeats the request once as a logged-out visitor. It’s a route of its own instead of core’s `/wp/v2/search` because `wpss_search_query_args` and `wpss_search_results` (public extension points, see `README.md`) work on a `WP_Query` and a plain list of titles. Titles are matched back to the found posts after the second filter, ignoring markup it added.

**Public surface.** Besides the two filters, themes rely on the `wp-search-suggest` script and style handles and on the `ac_results`, `ac_over` and `ac_match` classes.

**Colors of the list.** The styles use a theme’s `base` and `contrast` colors, the names the [Theme Handbook](https://developer.wordpress.org/themes/global-settings-and-styles/settings/color/) recommends for background and text, but only if the theme defines both. Other sources break in popular themes: `foreground` can be a brand color, and the page’s own background can be transparent or as dark as its text.

**Asset variants.** `js/` and `css/` each hold a readable `.dev.*` file and the minified file that visitors get. `wpss_init` picks the `.dev` one when `SCRIPT_DEBUG` is true. Edit both:
- Script: after `npm ci`, run `npx terser js/wpss-search-suggest.dev.js -c -m --ecma 2020 -o js/wpss-search-suggest.js`.
- Styles: there is no command, so update the minified file by hand.

Playwright runs every test with each of the two scripts, by switching `SCRIPT_DEBUG` on the development site. A minified script that is out of date fails wherever a test covers the change. A minified stylesheet that is out of date only fails where its colors are.

**Tests.** `test-rest-suggestions.php` covers the REST route and both filters; `test-wp-search-suggest.php` covers registering, localizing and enqueueing the assets. `tests/e2e/` goes through every feature in the browser; add a test there with every new one. The browser tests share the posts and pages in `tests/e2e/utils.js`, and their `type()` moves the browser’s clock past the pause in typing. The test of clicking through to a post waits for the real pause. Nothing is mocked: `tests/e2e/plugins/` holds small plugins that use the plugin the way a site would, and the multilingual tests use a pinned version of Polylang that both wp-env files install. WPML isn’t covered, because it can’t be downloaded without a license.

## Release

1. Bump `Version:` in `wp-search-suggest.php`, `Stable tag:` in `README.md` and `version` in `package.json`, and add a changelog entry in `README.md`. The `Version:` header is also the asset version, so it’s what refreshes cached scripts and styles.
2. Merge, then tag with the version, e.g. `9`. `deploy.yml` ships the tag to WordPress.org, without the files in `.distignore`.

Merging a change to `Tested up to:` or `.wordpress-org/` publishes it to WordPress.org right away (`push-asset-readme-update.yml`). Other readme changes go out with the next release. Nothing is published while `Stable tag:` names a version that isn’t on WordPress.org yet, so tag right after merging. `update-tested-up-to.yml` runs weekly: it tests against a new WordPress version, then bumps `Tested up to:` and merges that by itself.

## Caching

Pages for logged-out visitors can be served from a cache for longer than a nonce lives, so their `wpss_options` must not contain a nonce or anything else that expires.
