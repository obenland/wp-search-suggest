<?php
/**
 * Plugin Name: Members-only Suggestions
 * Description: Also suggests private posts to logged-in users.
 *
 * @package wp-search-suggest
 */

declare( strict_types = 1 );

add_filter(
	'wpss_search_query_args',
	static function ( array $query_args ): array {
		if ( is_user_logged_in() ) {
			$query_args['post_status'] = array( 'publish', 'private' );
		}

		return $query_args;
	}
);
