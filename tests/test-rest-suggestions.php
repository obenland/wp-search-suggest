<?php
/**
 * Tests for the REST API route that returns suggestions.
 *
 * @package wp-search-suggest
 */

declare( strict_types = 1 );

/**
 * Covers GET wp-search-suggest/v1/suggestions, as a logged-out visitor.
 *
 * @covers ::wpss_register_route
 */
class Test_REST_Suggestions extends WP_UnitTestCase {

	/**
	 * Only the public page is suggested, although a menu item, a draft and a
	 * password-protected post share its title.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_suggests_only_posts_a_public_search_finds(): void {
		$title = 'Tom &amp; Jerry';

		self::factory()->post->create(
			array(
				'post_type'  => 'nav_menu_item',
				'post_title' => $title,
			)
		);
		self::factory()->post->create(
			array(
				'post_status' => 'draft',
				'post_title'  => $title,
			)
		);
		self::factory()->post->create(
			array(
				'post_password' => 'secret',
				'post_title'    => $title,
			)
		);
		$page_id = self::factory()->post->create(
			array(
				'post_type'  => 'page',
				'post_title' => $title,
			)
		);

		$this->assertSame(
			array(
				array(
					'title' => $title,
					'url'   => get_permalink( $page_id ),
				),
			),
			$this->request_suggestions( 'jerry' )
		);
	}

	/**
	 * Posts that share a title are each suggested with their own URL.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_posts_with_the_same_title_keep_their_own_url(): void {
		$post_ids = self::factory()->post->create_many( 2, array( 'post_title' => 'Twins' ) );

		$this->assertSameSets(
			array_map( 'get_permalink', $post_ids ),
			wp_list_pluck( $this->request_suggestions( 'twins' ), 'url' )
		);
	}

	/**
	 * Titles keep their URL when a filter reorders them, and text a filter adds has none.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_results_filter_can_reorder_and_add_titles(): void {
		$first_id  = self::factory()->post->create( array( 'post_title' => 'Filtered first' ) );
		$second_id = self::factory()->post->create( array( 'post_title' => 'Filtered second' ) );

		$callback = static function ( array $titles ): array {
			rsort( $titles );
			$titles[] = 'More about filters';
			return $titles;
		};

		add_filter( 'wpss_search_results', $callback );
		$suggestions = $this->request_suggestions( 'filtered' );
		remove_filter( 'wpss_search_results', $callback );

		$this->assertSame(
			array(
				array(
					'title' => 'Filtered second',
					'url'   => get_permalink( $second_id ),
				),
				array(
					'title' => 'Filtered first',
					'url'   => get_permalink( $first_id ),
				),
				array(
					'title' => 'More about filters',
					'url'   => '',
				),
			),
			$suggestions
		);
	}

	/**
	 * Titles keep their URL when a filter puts an icon in front of them.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_results_filter_can_add_markup_to_titles(): void {
		$post_id = self::factory()->post->create( array( 'post_title' => 'Decorated' ) );

		$callback = static function ( array $titles ): array {
			return array( '<span class="icon"></span> ' . $titles[0] );
		};

		add_filter( 'wpss_search_results', $callback );
		$suggestions = $this->request_suggestions( 'decorated' );
		remove_filter( 'wpss_search_results', $callback );

		$this->assertSame(
			array(
				array(
					'title' => '<span class="icon"></span> Decorated',
					'url'   => get_permalink( $post_id ),
				),
			),
			$suggestions
		);
	}

	/**
	 * A filter can replace the query arguments with a query string.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_query_args_filter_accepts_a_query_string(): void {
		self::factory()->post->create( array( 'post_title' => 'Narrowed post' ) );
		$page_id = self::factory()->post->create(
			array(
				'post_type'  => 'page',
				'post_title' => 'Narrowed page',
			)
		);

		$callback = static function ( array $query_args, string $search ): string {
			return 'post_type=page&s=' . $search;
		};

		add_filter( 'wpss_search_query_args', $callback, 10, 2 );
		$suggestions = $this->request_suggestions( 'narrowed' );
		remove_filter( 'wpss_search_query_args', $callback );

		$this->assertSame( array( get_permalink( $page_id ) ), wp_list_pluck( $suggestions, 'url' ) );
	}

	/**
	 * A post without a title can match by its content, but would be an empty line in the list.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_posts_without_a_title_are_not_suggested(): void {
		self::factory()->post->create(
			array(
				'post_title'   => '',
				'post_content' => 'Untitled musings',
			)
		);
		$post_id = self::factory()->post->create( array( 'post_title' => 'Titled musings' ) );

		$this->assertSame(
			array( get_permalink( $post_id ) ),
			wp_list_pluck( $this->request_suggestions( 'musings' ), 'url' )
		);
	}

	/**
	 * Requests that would crash the search are turned away.
	 *
	 * @dataProvider data_unusable_parameters
	 *
	 * @param array  $params Request parameters.
	 * @param string $code   Expected error code.
	 */
	public function test_request_without_a_usable_search_term_is_rejected( array $params, string $code ): void {
		$request = new \WP_REST_Request( 'GET', '/wp-search-suggest/v1/suggestions' );
		$request->set_query_params( $params );

		$this->assertSame( $code, rest_do_request( $request )->as_error()->get_error_code() );
	}

	/**
	 * Data provider.
	 *
	 * @return array[] Request parameters and the expected error code.
	 */
	public function data_unusable_parameters(): array {
		return array(
			'no search term' => array( array(), 'rest_missing_callback_param' ),
			'list of terms'  => array( array( 'search' => array( 'one', 'two' ) ), 'rest_invalid_param' ),
		);
	}

	/**
	 * On a site with Polylang, a page only suggests posts in its own language.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_suggests_only_posts_in_the_language_of_the_page(): void {
		$this->set_up_polylang();

		$english_id = self::factory()->post->create( array( 'post_title' => 'Hamburg in English' ) );
		$german_id  = self::factory()->post->create( array( 'post_title' => 'Hamburg auf Deutsch' ) );
		pll_set_post_language( $english_id, 'en' );
		pll_set_post_language( $german_id, 'de' );

		$this->assertSame(
			array( get_permalink( $german_id ) ),
			wp_list_pluck( $this->request_suggestions( 'hamburg', 'de' ), 'url' )
		);
	}

	/**
	 * Post types that Polylang doesn't translate are suggested in every language.
	 *
	 * @covers ::wpss_get_suggestions
	 */
	public function test_suggests_untranslated_post_types_in_every_language(): void {
		$this->set_up_polylang();

		register_post_type( 'wpss_event', array( 'public' => true ) );
		self::factory()->post->create(
			array(
				'post_type'  => 'wpss_event',
				'post_title' => 'Hamburg Marathon',
			)
		);

		$callback = static function ( array $query_args ): array {
			return array( 'post_type' => 'wpss_event' ) + $query_args;
		};

		add_filter( 'wpss_search_query_args', $callback );
		$suggestions = $this->request_suggestions( 'hamburg', 'de' );
		remove_filter( 'wpss_search_query_args', $callback );
		unregister_post_type( 'wpss_event' );

		$this->assertSame( array( 'Hamburg Marathon' ), wp_list_pluck( $suggestions, 'title' ) );
	}

	/**
	 * Starts Polylang the way it starts for a REST request, on a site in English and German.
	 */
	private function set_up_polylang(): void {
		require_once WP_PLUGIN_DIR . '/polylang/polylang.php';

		$_SERVER['REQUEST_URI'] = '/' . rest_get_url_prefix() . '/wp-search-suggest/v1/suggestions';
		( new \Polylang() )->init();

		foreach ( array( 'en_US', 'de_DE' ) as $locale ) {
			PLL()->model->languages->add( array( 'locale' => $locale ) );
		}
	}

	/**
	 * Requests suggestions through the REST API.
	 *
	 * @param string $search Search term.
	 * @param string $lang   Language of the page, on multilingual sites.
	 * @return array[] Suggestions.
	 */
	private function request_suggestions( string $search, string $lang = '' ): array {
		$request = new \WP_REST_Request( 'GET', '/wp-search-suggest/v1/suggestions' );
		$request->set_param( 'search', $search );
		$request->set_param( 'lang', $lang );

		return rest_do_request( $request )->get_data();
	}
}
