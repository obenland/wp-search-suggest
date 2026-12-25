<?php
/**
 * WP Search Suggest tests.
 *
 * Covers the registration helpers (wpss_init, wpss_enqueue_scripts). Tests for
 * the REST API route are in test-rest-suggestions.php.
 *
 * @package wp-search-suggest
 */

/**
 * Tests for the registration / enqueue helpers.
 */
class Test_WP_Search_Suggest extends WP_UnitTestCase {

	/**
	 * `wpss_init` registers the script + style with the expected handles and
	 * without dependencies, so it doesn't bring jQuery to the front end.
	 */
	public function test_init_registers_script_and_style() {
		// Re-run init to ensure we exercise the registration code rather than
		// relying on whatever ran during bootstrap (which may have happened
		// before this test class loaded).
		wpss_init();

		global $wp_scripts, $wp_styles;
		$this->assertTrue( isset( $wp_scripts->registered['wp-search-suggest'] ) );
		$this->assertSame( array(), $wp_scripts->registered['wp-search-suggest']->deps );

		$this->assertTrue( isset( $wp_styles->registered['wp-search-suggest'] ) );
	}

	/**
	 * `wpss_init` localises the REST route's URL and nothing that expires, since
	 * the page can be served from a cache.
	 */
	public function test_init_localises_rest_url_without_nonce() {
		wpss_init();

		$options = $this->get_localised_wpss_options();

		$this->assertSame( array( 'url', 'label' ), array_keys( $options ) );
		$this->assertSame( rest_url( 'wp-search-suggest/v1/suggestions' ), $options['url'] );
	}

	/**
	 * `wpss_init` registers both assets with the version from the plugin header.
	 *
	 * Pinning this contract guarantees that a release that bumps the `Version:`
	 * header actually busts cached asset URLs.
	 */
	public function test_init_uses_plugin_header_version_for_assets() {
		wpss_init();

		$plugin_data = get_file_data(
			dirname( __DIR__ ) . '/wp-search-suggest.php',
			array( 'Version' => 'Version' ),
			'plugin'
		);

		$this->assertSame( $plugin_data['Version'], wp_scripts()->registered['wp-search-suggest']->ver );
		$this->assertSame( $plugin_data['Version'], wp_styles()->registered['wp-search-suggest']->ver );
	}

	/**
	 * `wpss_init` swaps the `.dev` asset suffix in iff SCRIPT_DEBUG is enabled.
	 *
	 * Reads the current SCRIPT_DEBUG state rather than toggling it (the constant
	 * cannot be redefined mid-process); this asserts that registration honours
	 * whichever state the runtime is in.
	 */
	public function test_init_selects_dev_asset_suffix_based_on_script_debug() {
		wpss_init();

		$expected_js  = ( defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG ) ? 'wpss-search-suggest.dev.js' : 'wpss-search-suggest.js';
		$expected_css = ( defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG ) ? 'wpss-search-suggest.dev.css' : 'wpss-search-suggest.css';

		$this->assertStringEndsWith( $expected_js, wp_scripts()->registered['wp-search-suggest']->src );
		$this->assertStringEndsWith( $expected_css, wp_styles()->registered['wp-search-suggest']->src );
	}

	/**
	 * `wpss_enqueue_scripts` enqueues both the JS and CSS handles registered
	 * by `wpss_init`.
	 */
	public function test_enqueue_scripts_enqueues_both_assets() {
		wpss_init();
		wpss_enqueue_scripts();

		$this->assertTrue( wp_script_is( 'wp-search-suggest', 'enqueued' ) );
		$this->assertTrue( wp_style_is( 'wp-search-suggest', 'enqueued' ) );
	}

	/**
	 * Decodes the JSON object that `wp_localize_script` emits for `wpss_options`.
	 *
	 * Reads the `data` extra (`var wpss_options = {...};`), extracts the first
	 * JSON object literal, and returns the decoded array — robust against
	 * future WordPress changes to whitespace or property ordering inside the
	 * assignment.
	 *
	 * Note: `wp_localize_script` *appends* to the data extra, so when the
	 * `init` hook has already fired before a test calls `wpss_init()`, the
	 * data string contains two `var wpss_options = {...};` statements with
	 * identical payloads. The regex below is intentionally non-greedy so it
	 * captures only the first object instead of spanning across both.
	 *
	 * @return array Decoded wpss_options payload.
	 */
	private function get_localised_wpss_options() {
		$data = (string) wp_scripts()->get_data( 'wp-search-suggest', 'data' );

		$this->assertNotEmpty( $data, 'Expected wpss_options to be localised onto the script.' );
		$this->assertSame(
			1,
			preg_match( '/wpss_options\s*=\s*(\{.*?\});/s', $data, $matches ),
			'Could not locate the wpss_options assignment in localised data.'
		);

		$decoded = json_decode( $matches[1], true );
		$this->assertIsArray( $decoded, 'wpss_options payload was not valid JSON.' );

		return $decoded;
	}
}
