# WP Search Suggest
Contributors: obenland
Tags: search, autocomplete, suggestions
Donate link: https://www.paypal.com/cgi-bin/webscr?cmd=_s-xclick&hosted_button_id=TLX9TH5XRURBA
Requires at least: 4.7
Tested up to: 7.2
Stable tag: 10
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Suggests matching posts and pages while visitors type in a search field, and takes them straight to the one they pick.

## Description

This plugin suggests matching posts and pages as soon as a visitor has typed two characters in a search field. Picking a suggestion opens it right away, without a stop at the search results.

* Works with every search field on the page, including the Search block. There’s no need to change template files.
* Works on cached pages and for logged-out visitors.
* Works with a keyboard and with screen readers.
* Needs no JavaScript library, and doesn’t load one.

### Translations
I will be more than happy to update the plugin with new locales, as soon as I receive them!
Currently available in:

* English
* Deutsch
* Czech


## Installation

1. Download WP Search Suggest.
2. Unzip the folder into the `/wp-content/plugins/` directory
3. Activate the plugin through the 'Plugins' menu in WordPress


## Frequently Asked Questions

### The plugin doesn't work with my theme. What's wrong?
Make sure your theme's search input field has an `id="s"` and/or `name="s"` as in TwentyTen and TwentyEleven. It'll work fine then.

### Why don’t I see any suggestions?
The suggestions come from the WordPress REST API, at `/wp-json/wp-search-suggest/v1/suggestions`. If a security plugin or your host blocks the REST API for logged-out visitors, allow that address. Searching keeps working either way.


## Screenshots

1. The suggested post and page titles.


## Filter Reference

**wpss_search_query_args** (*array|string*)
> The query args, passed to [WP_Query](http://codex.wordpress.org/Function_Reference/WP_Query "WP_Query in the WordPress Codex"), either as an array or a string.
> An array with the default query args and the current search query are passed to the filter.

**wpss_search_results** (*array*)
> An array with the result strings as values. An array with the default results and the WP_Query object are passed to the filter.
> Titles can be removed and reordered. Text that isn’t the title of a found post can be added too: picking it starts a search for that text.


## Changelog

### 10
* The suggestions now use your theme’s background and text colors if the theme provides them, also in its dark styles. In all other themes they stay dark on white.
* Suggestions have more space around them, so they’re easier to tap on a phone.
* Fixed bullets, gaps and line spacing of some themes showing up in the list of suggestions.

### 9
* Fixed suggestions not showing up on pages that were served from a cache for a longer time.
* Fixed picking a suggestion leading to a “Page not found” error when a menu item had the same title, or to a post that had since been deleted.
* Fixed titles with an ampersand or formatting starting a search instead of opening the post.
* Fixed posts with the same title all leading to one of them.
* Fixed long titles running off the screen, and suggestions being misaligned in right-to-left languages.
* Suggestions now work with screen readers. The Tab key moves on to the next field instead of opening the highlighted suggestion.
* No longer loads jQuery. If your theme relied on this plugin to load it, enqueue it in your theme.
* Requires WordPress 4.7 or newer.

### 8
* Fixed a bug where search requests from logged-out users would not return results. See https://wordpress.org/support/topic/only-works-when-logged-in-18/

### 7
* Fixed a bug where the plugin would not work with PHP 8.0 and above. See https://wordpress.org/support/topic/after-php-8-not-working-again/

### 6
* Bumped z-index of search result box to be compatible with Boldwp theme.

### 5
* Fixed a bug where suggested selections could end up redirecting to the wrong version of a post.

### 4
* Finally adds support for HTML5 search forms.

### 3
* Maintenance release.
* Updated code to adhere to WordPress Coding Standards.
* Tested for WordPress 5.0

### 2.1.0
* Maintenance release.
* Tested for WordPress 4.0

### 2.0.1
* Fixed a bug with how scripts and styles were enqueued.

### 2.0.0
* Now goes directly to the post selected.
* Changed license to GPLv2 or later
* Added Czech translation. Props Roman Opet.
* Minor formatting updates.
* Removed compatibility for pre-3.3. installations.

### 1.3.1
* Updated utility class
* Various minor code changes

### 1.3
* Cut down on filter calls
* Optimized AJAX handling with jQuery 1.7.1
* Tested for WordPress 3.3.1

### 1.2
* Added compatibility for WordPress 3.3
* Updated FAQ section

### 1.1
* Added filters so users can adjust the search query and displayed results to their needs (see Filter Reference)
* Fixed a bug where titles of unpublished posts were displayed

### 1.0
* Initial Release


## Upgrade Notice
Maintenance update for jQuery 1.7.1
