<?php
/**
 * Plugin Name: Custom Suggestions
 * Description: Reverses the suggestions, puts an icon in front of them and adds one of its own.
 *
 * @package wp-search-suggest
 */

declare( strict_types = 1 );

add_filter(
	'wpss_search_results',
	static function ( array $titles ): array {
		$suggestions = array();

		foreach ( array_reverse( $titles ) as $title ) {
			$suggestions[] = '<span class="icon"></span> ' . $title;
		}

		$suggestions[] = 'All about stripes';

		return $suggestions;
	}
);
