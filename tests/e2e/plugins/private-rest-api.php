<?php
/**
 * Plugin Name: Private REST API
 * Description: Blocks the REST API for logged-out visitors, as some security plugins do.
 *
 * @package wp-search-suggest
 */

declare( strict_types = 1 );

add_filter(
	'rest_authentication_errors',
	static function ( $result ) {
		return is_user_logged_in() ? $result : new \WP_Error( 'rest_login_required', 'Please log in.', array( 'status' => 401 ) );
	}
);
