<?php
/**
 * Plugin Name: Deferred Script
 * Description: Loads the script of WP Search Suggest with the “defer” attribute.
 *
 * @package wp-search-suggest
 */

declare( strict_types = 1 );

add_action(
	'wp_enqueue_scripts',
	static function (): void {
		wp_script_add_data( 'wp-search-suggest', 'strategy', 'defer' );
	}
);
