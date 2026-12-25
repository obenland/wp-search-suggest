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
	 * Both assets are registered before the default priority of `init`, so a site
	 * can deregister them there.
	 */
	public function test_assets_are_registered_early_enough_to_deregister_them_on_init(): void {
		$this->assertSame( 9, has_action( 'init', 'wpss_init' ) );
	}

	/**
	 * Only logged-in users get a nonce. The page of a logged-out visitor can be
	 * served from a cache, so its settings hold nothing that expires.
	 */
	public function test_localised_options_contain_nonce_only_for_logged_in_users() {
		$expected = array(
			'url'   => rest_url( 'wp-search-suggest/v1/suggestions' ),
			'label' => 'Search suggestions',
			'found' => 'Suggestions available: %s. Use the up and down arrow keys to choose.',
			'none'  => 'No suggestions found.',
		);

		wp_deregister_script( 'wp-search-suggest' );
		wpss_init();
		wpss_localize_script();
		$this->assertSame( $expected, $this->get_localised_wpss_options() );

		wp_set_current_user( self::factory()->user->create() );
		$expected['nonce'] = wp_create_nonce( 'wp_rest' );

		wp_deregister_script( 'wp-search-suggest' );
		wpss_init();
		wpss_localize_script();
		$this->assertSame( $expected, $this->get_localised_wpss_options() );
	}

	/**
	 * The page's language, as Polylang and WPML report it, is part of the URL.
	 */
	public function test_localised_url_names_the_language_of_the_page() {
		$callback = static function () {
			return 'de';
		};

		add_filter( 'wpml_current_language', $callback );
		wp_deregister_script( 'wp-search-suggest' );
		wpss_init();
		wpss_localize_script();
		remove_filter( 'wpml_current_language', $callback );

		$this->assertSame(
			add_query_arg( 'lang', 'de', rest_url( 'wp-search-suggest/v1/suggestions' ) ),
			$this->get_localised_wpss_options()['url']
		);
	}

	/**
	 * Widget previews print the script without running the main query.
	 */
	public function test_script_has_settings_without_a_main_query() {
		wp_deregister_script( 'wp-search-suggest' );
		wpss_init();
		do_action( 'wp_enqueue_scripts' );

		$this->assertTrue( wp_script_is( 'wp-search-suggest', 'enqueued' ) );
		$this->assertArrayHasKey( 'url', $this->get_localised_wpss_options() );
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
