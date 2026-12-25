<?php
/**
 * Plugin Name: WP Search Suggest
 * Plugin URI:  http://en.obenland.it/wp-search-suggest/#utm_source=wordpress&utm_medium=plugin&utm_campaign=wp-search-suggest
 * Description: Suggests matching posts and pages while visitors type in a search field, and takes them straight to the one they pick.
 * Version:     10
 * Author:      Konstantin Obenland
 * Author URI:  http://en.obenland.it/#utm_source=wordpress&utm_medium=plugin&utm_campaign=wp-search-suggest
 * Text Domain: wp-search-suggest
 * Domain Path: /lang
 * License:     GNU General Public License v2 or later
 * License URI: http://www.gnu.org/licenses/gpl-2.0.html
 *
 * @package wp-search-suggest
 */

/**
 * Registers the script and stylesheet.
 *
 * The scripts and stylesheets can easily be deregistered by calling
 * <code>wp_deregister_script( 'wp-search-suggest' );</code> or
 * <code>wp_deregister_style( 'wp-search-suggest' );</code> on the init hook.
 */
function wpss_init() {
	$plugin_data = get_file_data( __FILE__, array( 'Version' => 'Version' ), 'plugin' );
	$suffix      = defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG ? '.dev' : '';

	wp_register_script( 'wp-search-suggest', plugins_url( "js/wpss-search-suggest$suffix.js", __FILE__ ), array(), $plugin_data['Version'], true );
	wp_register_style( 'wp-search-suggest', plugins_url( "css/wpss-search-suggest$suffix.css", __FILE__ ), array(), $plugin_data['Version'] );
}
add_action( 'init', 'wpss_init', 9 );

/**
 * Passes the script its settings.
 *
 * Multilingual plugins don't know the language of every page on `init` yet, and
 * widget previews never get to `wp`.
 *
 * @since 9
 */
function wpss_localize_script() {
	$url = rest_url( 'wp-search-suggest/v1/suggestions' );

	// Both WPML and Polylang answer this filter.
	$lang = apply_filters( 'wpml_current_language', null );

	if ( $lang ) {
		$url = add_query_arg( 'lang', $lang, $url );
	}

	$options = array(
		'url'   => $url,
		'label' => __( 'Search suggestions', 'wp-search-suggest' ),
		/* translators: %s: Number of suggestions. */
		'found' => __( 'Suggestions available: %s. Use the up and down arrow keys to choose.', 'wp-search-suggest' ),
		'none'  => __( 'No suggestions found.', 'wp-search-suggest' ),
	);

	// Pages for logged-out visitors can outlive a nonce in a cache, so they go without.
	if ( is_user_logged_in() ) {
		$options['nonce'] = wp_create_nonce( 'wp_rest' );
	}

	wp_localize_script( 'wp-search-suggest', 'wpss_options', $options );
}
add_action( 'wp_enqueue_scripts', 'wpss_localize_script' );

/**
 * Enqueues the script and style.
 */
function wpss_enqueue_scripts() {
	wp_enqueue_script( 'wp-search-suggest' );
	wp_enqueue_style( 'wp-search-suggest' );
}
add_action( 'wp_enqueue_scripts', 'wpss_enqueue_scripts' );

/**
 * Registers the REST API route the search field gets its suggestions from.
 *
 * @since 9
 */
function wpss_register_route() {
	register_rest_route(
		'wp-search-suggest/v1',
		'/suggestions',
		array(
			'methods'             => 'GET',
			'callback'            => 'wpss_get_suggestions',
			'permission_callback' => '__return_true',
			'args'                => array(
				'search' => array(
					'type'     => 'string',
					'required' => true,
				),
				'lang'   => array(
					'type' => 'string',
				),
			),
		)
	);
}
add_action( 'rest_api_init', 'wpss_register_route' );

/**
 * Returns the suggestions for a search term.
 *
 * @since 9
 *
 * @param WP_REST_Request $request Request with a `search` and an optional `lang` parameter.
 * @return array[] List of suggestions, each with an HTML `title` and a `url`.
 */
function wpss_get_suggestions( $request ) {
	$s = trim( $request['search'] );

	/**
	 * Filters the arguments of the query that finds the suggestions.
	 *
	 * @since 1.1
	 *
	 * @param array|string $query_args Arguments for WP_Query.
	 * @param string       $s          Search term.
	 */
	$query_args = apply_filters(
		'wpss_search_query_args',
		array(
			's'           => $s,
			'post_status' => 'publish',
		),
		$s
	);

	// In REST requests, Polylang only limits queries that name a language. WPML takes it from the URL by itself.
	if ( $request['lang'] && function_exists( 'pll_is_translated_post_type' ) ) {
		$query_args = wp_parse_args( $query_args );

		if ( empty( $query_args['post_type'] ) || pll_is_translated_post_type( $query_args['post_type'] ) ) {
			$query_args += array( 'lang' => $request['lang'] );
		}
	}

	$query       = new WP_Query( $query_args );
	$titles      = wp_list_pluck( $query->posts, 'post_title' );
	$suggestions = array();

	if ( $titles ) {
		/**
		 * Filters the suggested titles.
		 *
		 * A title that belongs to none of the found posts starts a search for that text when picked.
		 *
		 * @since 1.1
		 *
		 * @param string[] $titles Post titles.
		 * @param WP_Query $query  Query that found the posts.
		 */
		$results = apply_filters( 'wpss_search_results', $titles, $query );

		// The filter may have added markup, such as an icon, to a title.
		$titles = array_map( 'wp_strip_all_tags', $titles );

		foreach ( $results as $title ) {
			if ( '' === trim( $title ) ) {
				continue;
			}

			$index = array_search( wp_strip_all_tags( $title ), $titles, true );
			$url   = '';

			if ( false !== $index ) {
				$url = get_permalink( $query->posts[ $index ] );

				// Posts can share a title, so the next match has to be a different post.
				unset( $titles[ $index ] );
			}

			$suggestions[] = array(
				'title' => wp_kses_post( $title ),
				'url'   => $url,
			);
		}
	}

	return $suggestions;
}
