<?php
/**
 * Tests for the REST API route that returns suggestions.
 *
 * @package wp-search-suggest
 */

declare( strict_types = 1 );

/**
 * Covers GET wp-search-suggest/v1/suggestions, as a logged-out visitor.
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
	 * Requests suggestions through the REST API.
	 *
	 * @param string $search Search term.
	 * @return array[] Suggestions.
	 */
	private function request_suggestions( string $search ): array {
		$request = new \WP_REST_Request( 'GET', '/wp-search-suggest/v1/suggestions' );
		$request->set_param( 'search', $search );

		return rest_do_request( $request )->get_data();
	}
}
