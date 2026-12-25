# AGENTS.md

This file provides guidance to coding agents (e.g. Claude Code at claude.ai/code) when working with code in this repository.

## Project

WP Search Suggest is a WordPress.org plugin that adds title autocomplete to a theme's search fields (`#s` / `[name="s"]`) with dependency-free JavaScript and a REST API route. The plugin is single-file PHP plus one JS and one CSS asset. Public name on WordPress.org: `wp-search-suggest`.

## Commands

The test harness runs through [`@wordpress/env`](https://www.npmjs.com/package/@wordpress/env) (Docker). Node version is pinned in `.nvmrc`; PHP/WordPress versions are controlled by `.wp-env.json` and the matrix in `.github/workflows/phpunit.yml`.

```bash
# One-time setup
composer install
npm ci

# Boot the test WordPress environment (Docker)
npm run start

# Run PHPUnit (single-site / multisite)
npm test                # alias for npm run test-php
npm run test-php
npm run test-php-multisite

# Lint (WordPress Coding Standards via WPCS 3.x)
composer lint
composer lint:fix
```

`npm run test-php` shells into the wp-env `tests-cli` container and runs `composer test` (`phpunit -c phpunit.xml --verbose`); `composer test` directly is meaningful only inside that container, since the harness expects the WP test suite available there.

CI matrix: PHP 7.4 + 8.4 against WP latest, both single-site and multisite, on every PR/push to `trunk` (path-filtered to PHP/composer/test config changes).

## Architecture

**Single-file plugin.** All PHP lives in `wp-search-suggest.php` — no classes, no autoloading.

**Request flow:**
1. `wpss_init` (priority 9 on `init`) registers the script + style. `wpss_localize_script` (on `wp_enqueue_scripts`, when multilingual plugins know the page's language) exposes `wpss_options` to the front end: the REST URL, with a `lang` parameter on Polylang and WPML sites, and the translated texts.
2. `wpss_enqueue_scripts` (on `wp_enqueue_scripts`) actually enqueues them on the front end.
3. The frontend JS (`js/wpss-search-suggest.dev.js`) turns every search field into an ARIA combobox and requests `wp-search-suggest/v1/suggestions?search=…` once typing pauses.
4. On selection, the JS goes to the suggestion's `url`; a suggestion without one is submitted as a search. When a request fails, the list stays closed and the search form works as usual.

**One REST route.** `wpss_get_suggestions()` runs `WP_Query` against the typed string and returns a list of suggestions, each with an HTML `title` and a `url`. Only logged-in users get a `wp_rest` nonce, which makes the request theirs, so filters can add members-only posts. If WordPress rejects it (403), the JS drops it and repeats the request once as a logged-out visitor. It's a route of its own instead of core's `/wp/v2/search` because `wpss_search_query_args` and `wpss_search_results` (public extension points, see `README.md`) work on a `WP_Query` and a plain list of titles. Titles are matched back to the found posts after the second filter, ignoring markup it added.

**Public surface.** Besides the two filters, themes rely on the `wp-search-suggest` script and style handles and on the `ac_results`, `ac_over` and `ac_match` classes.

**Asset variants.** Both `js/` and `css/` ship a production file (`wpss-search-suggest.js` / `.css`) and a `.dev.*` counterpart. `wpss_init` picks the `.dev` variant when `SCRIPT_DEBUG` is true. Asset versions are read from the plugin header via `get_file_data( __FILE__, ... 'Version' ... )` — bumping the `Version:` header in `wp-search-suggest.php` is what busts cached assets.

**Tests.** Two suites under `tests/`:
- `test-rest-suggestions.php` covers the REST route: which posts are suggested, same-title posts, and both filters.
- `test-wp-search-suggest.php` covers the registration helpers (`wpss_init` script + style, `wpss_options` localization including the page's language, SCRIPT_DEBUG-driven asset suffix, `wpss_enqueue_scripts`).

`tests/bootstrap.php` is wp-env-aware: it loads the plugin on `muplugins_loaded` against the WP test suite that wp-env mounts inside the `tests-cli` container.

**Release / deploy.** Pushing a git tag triggers `.github/workflows/deploy.yml`, which uses `10up/action-wordpress-plugin-deploy` to sync to the WordPress.org SVN repo. `update-tested-up-to.yml` runs the full PHPUnit suite (single-site + multisite) against latest WP in a `validate` job, and only proceeds to bump `Tested up to:` if those pass. `push-asset-readme-update.yml` keeps `.wordpress-org/` assets in sync with SVN. `.distignore` controls what is excluded from the SVN deploy. Bumping a release means updating both the `Version:` header in `wp-search-suggest.php` and `Stable tag:` + changelog in `readme.txt`, then tagging.

## Conventions

- Keep changes minimal and within the existing single-file style — do not introduce classes or autoloading without a reason.
- The `Version:` header is the source of truth for both plugin version and registered asset version; keep it in sync with `Stable tag:` in `readme.txt`.
- When editing JS/CSS, update both the `.dev` and the production (minified) variant. The minified script is the output of `npx terser js/wpss-search-suggest.dev.js -c -m --ecma 2020`.
- Pages for logged-out visitors can be served from a cache for longer than a nonce lives, so their `wpss_options` must not contain a nonce or anything else that expires.
