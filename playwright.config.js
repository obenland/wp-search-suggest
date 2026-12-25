/**
 * External dependencies
 */
const path = require( 'path' );

/**
 * WordPress dependencies
 */
const baseConfig = require( '@wordpress/scripts/config/playwright.config' );

const [ chromium ] = baseConfig.projects;

module.exports = {
	...baseConfig,
	retries: 0,
	testDir: path.resolve( __dirname, 'tests/e2e/specs' ),
	use: {
		...baseConfig.use,
		launchOptions: {
			// Avatars and other remote files must not make a test wait for another server.
			args: [
				'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
			],
		},
	},
	// The readable script goes first: the site already uses it, and PHP needs up to two seconds to notice a switch.
	projects: [
		{
			...chromium,
			name: 'readable',
			use: { ...chromium.use, scriptDebug: true },
		},
		{ ...chromium, name: 'minified', use: { ...chromium.use } },
	],
};
