/**
 * External dependencies
 */
const { execFileSync } = require( 'node:child_process' );
const { writeFileSync } = require( 'node:fs' );

/**
 * WordPress dependencies
 */
const {
	test: base,
	expect,
} = require( '@wordpress/e2e-test-utils-playwright' );

/** Content of a page with a Search block. */
const SEARCH_BLOCK = '<!-- wp:search {"label":"Find animals"} /-->';

/** Browser state of a visitor who isn't logged in. */
const LOGGED_OUT = { cookies: [], origins: [] };

/**
 * Runs WP-CLI on the test site.
 *
 * @param {string[]} args Command and its arguments.
 */
function wp( ...args ) {
	execFileSync( 'wp-env', [ 'run', 'cli', 'wp', ...args ], {
		stdio: 'pipe',
	} );
}

/**
 * Runs PHP on the test site.
 *
 * @param {string} code PHP code.
 */
function php( code ) {
	wp( 'eval', code.replace( /\s+/g, ' ' ) );
}

/**
 * Finds the search field of the Search block.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @return {import('@playwright/test').Locator} Search field.
 */
function getField( page ) {
	return page.getByRole( 'combobox', { name: 'Find animals' } );
}

/**
 * Finds the open list of suggestions.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @return {import('@playwright/test').Locator} List.
 */
function getList( page ) {
	return page.getByRole( 'listbox', { name: 'Search suggestions' } );
}

const test = base.extend( {
	// Whether the site uses the readable script instead of the minified one.
	scriptDebug: [ false, { option: true, scope: 'worker' } ],

	site: [
		async ( { scriptDebug }, provide, { project } ) => {
			wp(
				'config',
				'set',
				'SCRIPT_DEBUG',
				String( scriptDebug ),
				'--raw'
			);

			// PHP can keep using the previous wp-config.php for a few seconds.
			await expect
				.poll( async () =>
					( await fetch( project.use.baseURL ) ).text()
				)
				.toContain(
					scriptDebug
						? '/js/wpss-search-suggest.dev.js?'
						: '/js/wpss-search-suggest.js?'
				);

			await provide();
			wp( 'config', 'set', 'SCRIPT_DEBUG', 'true', '--raw' );
		},
		{ scope: 'worker', auto: true },
	],

	// Records which code of the plugin's script ran, for js-coverage.js.
	page: async ( { page }, provide, testInfo ) => {
		const scripts = [];
		const session = await page.context().newCDPSession( page );
		const collect = async () => {
			const { result } = await session.send(
				'Profiler.takePreciseCoverage'
			);
			scripts.push(
				...result.filter( ( { url } ) =>
					url.includes( '/plugins/wp-search-suggest/js/' )
				)
			);
		};

		await session.send( 'Profiler.enable' );
		await session.send( 'Profiler.startPreciseCoverage', {
			callCount: true,
			detailed: true,
		} );

		// Chromium forgets what ran on a page once the browser leaves it, so this stops right before that.
		session.on( 'Debugger.paused', async () => {
			await collect();
			await session.send( 'Debugger.resume' );
		} );
		await session.send( 'Debugger.enable' );
		await page.addInitScript( () =>
			window.addEventListener( 'beforeunload', () => {
				// eslint-disable-next-line no-debugger
				debugger;
			} )
		);

		await provide( page );
		await collect();
		writeFileSync(
			testInfo.outputPath( 'js-coverage.json' ),
			JSON.stringify( scripts )
		);
	},

	// Publishes a post or page and deletes it after the test.
	publish: async ( { requestUtils }, provide ) => {
		const paths = [];

		await provide( async ( type, data ) => {
			const post = await requestUtils.rest( {
				method: 'POST',
				path: `/wp/v2/${ type }`,
				data: { status: 'publish', ...data },
			} );
			paths.push( `/wp/v2/${ type }/${ post.id }` );
			return post;
		} );

		for ( const path of paths ) {
			await requestUtils.rest( {
				method: 'DELETE',
				path,
				params: { force: true },
			} );
		}
	},

	// Publishes posts with the given titles, which are suggested in that order.
	publishPosts: async ( { publish }, provide ) => {
		await provide( async ( ...titles ) => {
			const posts = [];
			for ( const [ i, title ] of titles.entries() ) {
				posts.push(
					await publish( 'posts', {
						title,
						date: `2020-01-${ 28 - i }T12:00:00`,
					} )
				);
			}
			return posts;
		} );
	},

	// Opens a new page with the given content.
	openPage: async ( { page, publish }, provide ) => {
		await provide( async ( content = SEARCH_BLOCK ) => {
			const { link } = await publish( 'pages', {
				title: 'Look it up',
				content,
			} );
			await page.goto( link );
		} );
	},

	// Activates a plugin and deactivates it after the test.
	activatePlugin: async ( { requestUtils }, provide ) => {
		const slugs = [];

		await provide( async ( slug ) => {
			await requestUtils.activatePlugin( slug );
			slugs.push( slug );
		} );

		for ( const slug of slugs ) {
			await requestUtils.deactivatePlugin( slug );
		}
	},
} );

module.exports = {
	test,
	expect,
	SEARCH_BLOCK,
	LOGGED_OUT,
	php,
	getField,
	getList,
};
