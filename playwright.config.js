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
	/*
	 * Every test runs with the readable script and with the minified one, which visitors get. The readable one
	 * goes first, because the site uses it already and PHP needs up to two seconds to notice a switch.
	 */
	projects: [
		{
			...chromium,
			name: 'readable',
			use: { ...chromium.use, scriptDebug: true },
		},
		{ ...chromium, name: 'minified', use: { ...chromium.use } },
	],
};
