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

/** Milliseconds without typing after which the plugin searches. */
const TYPING_PAUSE = 200;

/** Titles of the posts that all tests share, in the order in which they are suggested. */
const POSTS = {
	crossing: 'Zebra crossing',
	finch: 'Zebra finch',
	wild: 'Zebras in the wild',
	secrets: 'Zebra secrets', // Private.
	giraffe: 'Giraffe house',
	plain: 'Zyx crossing',
	markup: 'Zyx &amp; the <em>stripes</em>',
	twin: 'Panda twins',
	otherTwin: 'Panda twins',
	question: 'What? (Really) what? (Yes)',
	chinese: '斑馬線',
	otherChinese: '斑馬魚',
	long: 'Llama ' + 'and another llama '.repeat( 12 ).trim(),
};

/** Search block that all of these pages use. */
const SEARCH_BLOCK = '<!-- wp:search {"label":"Find animals"} /-->';

/** Content of the pages that all tests share. */
const PAGES = {
	search: SEARCH_BLOCK,
	twoFields:
		SEARCH_BLOCK + SEARCH_BLOCK.replace( 'Find animals', 'Find more' ),
	rightToLeft: `<!-- wp:html --><div dir="rtl"><!-- /wp:html -->${ SEARCH_BLOCK }<!-- wp:html --></div><!-- /wp:html -->`,
	scrolling: `<!-- wp:html --><div data-testid="scroller" style="height:200px;overflow:auto"><!-- /wp:html -->${ SEARCH_BLOCK }<!-- wp:html --><div style="height:900px"></div></div><!-- /wp:html -->`,
};

/** Browser state of a visitor who isn't logged in. */
const LOGGED_OUT = { cookies: [], origins: [] };

let container;

/**
 * Runs PHP on the test site as its admin.
 *
 * Talks to the container directly, which takes half as long as `wp-env run`.
 *
 * @param {string} code PHP code.
 * @return {string} What the code prints.
 */
function php( code ) {
	const options = { encoding: 'utf8', stdio: 'pipe' };
	container ??= execFileSync(
		'wp-env',
		[ 'run', 'cli', 'hostname' ],
		options
	).trim();

	return execFileSync(
		'docker',
		[ 'exec', container, 'wp', 'eval', code, '--user=admin' ],
		options
	);
}

/**
 * Types text into a search field and skips the pause after which the plugin searches.
 *
 * @param {import('@playwright/test').Locator} field Search field.
 * @param {string}                             text  Text.
 */
async function type( field, text ) {
	const { clock } = field.page();

	await clock.install();
	await field.pressSequentially( text );
	await clock.fastForward( TYPING_PAUSE );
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

	// Picks the script and publishes the posts and pages. Provides their addresses.
	site: [
		async ( { scriptDebug }, provide, { project } ) => {
			const { ids, ...site } = JSON.parse(
				php( `
					WP_CLI::runcommand( 'config set SCRIPT_DEBUG ${ scriptDebug } --raw', array( 'launch' => false, 'return' => true ) );

					$site = array();
					$date = strtotime( '2020-01-28' );
					foreach ( json_decode( '${ JSON.stringify( POSTS ) }' ) as $key => $title ) {
						$site['ids'][]         = wp_insert_post( array(
							'post_title'  => $title,
							'post_status' => 'secrets' === $key ? 'private' : 'publish',
							'post_date'   => gmdate( 'Y-m-d H:i:s', $date ),
						) );
						$site['posts'][ $key ] = get_permalink( end( $site['ids'] ) );
						$date                 -= DAY_IN_SECONDS;
					}
					foreach ( json_decode( '${ JSON.stringify( PAGES ) }' ) as $key => $content ) {
						$site['ids'][]         = wp_insert_post( array(
							'post_title'   => 'Look it up',
							'post_content' => $content,
							'post_status'  => 'publish',
							'post_type'    => 'page',
						) );
						$site['pages'][ $key ] = get_permalink( end( $site['ids'] ) );
					}
					echo wp_json_encode( $site );
				` )
			);

			// PHP can keep using the previous wp-config.php for two seconds.
			await expect
				.poll(
					async () => ( await fetch( project.use.baseURL ) ).text(),
					{ intervals: [ 100 ] }
				)
				.toContain(
					scriptDebug
						? '/js/wpss-search-suggest.dev.js?'
						: '/js/wpss-search-suggest.js?'
				);

			await provide( site );
			php( `
				WP_CLI::runcommand( 'config set SCRIPT_DEBUG true --raw', array( 'launch' => false, 'return' => true ) );
				foreach ( array( ${ ids } ) as $id ) {
					wp_delete_post( $id, true );
				}
			` );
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
	type,
	getField,
	getList,
};
