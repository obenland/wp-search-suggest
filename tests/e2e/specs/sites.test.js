/**
 * Internal dependencies
 */
const {
	test,
	expect,
	SEARCH_BLOCK,
	LOGGED_OUT,
	php,
	getField,
	getList,
} = require( '../utils' );

test.use( { storageState: LOGGED_OUT } );

test( 'a site can change the suggestions', async ( {
	page,
	publishPosts,
	openPage,
	activatePlugin,
} ) => {
	await activatePlugin( 'custom-suggestions' );
	const [ first ] = await publishPosts( 'Zebra crossing', 'Zebra finch' );
	await openPage();
	const options = getList( page ).getByRole( 'option' );

	await getField( page ).pressSequentially( 'zebra' );
	await expect( options ).toHaveText( [
		'Zebra finch',
		'Zebra crossing',
		'All about stripes',
	] );
	await options.nth( 1 ).click();
	await expect( page ).toHaveURL( first.link );

	// Text that isn’t the title of a post starts a search.
	await page.goBack();
	await getField( page ).fill( 'zebra' );
	await options.getByText( 'All about stripes' ).click();
	await expect( page ).toHaveURL( /\?s=All\+about\+stripes$/ );
} );

test( 'searching still works when the REST API is blocked for visitors', async ( {
	page,
	publishPosts,
	openPage,
	activatePlugin,
} ) => {
	await activatePlugin( 'private-rest-api' );
	await publishPosts( 'Zebra crossing' );
	await openPage();

	const blocked = page.waitForResponse(
		( response ) =>
			response.url().includes( '/wp-search-suggest/v1/suggestions' ) &&
			response.status() === 401
	);
	await getField( page ).pressSequentially( 'zebra' );
	await blocked;
	await getField( page ).press( 'Enter' );

	await expect( page ).toHaveURL( /\?s=zebra$/ );
	await expect(
		page.getByRole( 'link', { name: 'Zebra crossing' } ).first()
	).toBeVisible();
} );

test.describe( 'Members', () => {
	test.use( { storageState: process.env.STORAGE_STATE_PATH } );

	test( 'suggestions follow what the user may see, also after the login ran out', async ( {
		page,
		publish,
		publishPosts,
		openPage,
		activatePlugin,
	} ) => {
		await activatePlugin( 'members-only-suggestions' );
		await publishPosts( 'Zebra crossing' );
		await publish( 'posts', {
			title: 'Zebra secrets',
			status: 'private',
			date: '2020-01-01T12:00:00',
		} );
		await openPage();
		const options = getList( page ).getByRole( 'option' );

		await getField( page ).fill( 'zebra' );
		await expect( options ).toHaveText( [
			'Zebra crossing',
			'Zebra secrets',
		] );

		await page.context().clearCookies();
		await getField( page ).fill( 'zebr' );
		await expect( options ).toHaveText( [ 'Zebra crossing' ] );
	} );
} );

test.describe( 'Translations', () => {
	test.beforeAll( () => {
		php( `
			require_once ABSPATH . WPINC . '/pomo/mo.php';
			$mo = new MO();
			$mo->add_entry( new Translation_Entry( array(
				'singular'     => 'No suggestions found.',
				'translations' => array( 'Nix gefunden.' ),
			) ) );
			wp_mkdir_p( WP_LANG_DIR . '/plugins' );
			$mo->export_to_file( WP_LANG_DIR . '/plugins/wp-search-suggest-de_AT.mo' );
			$mo->export_to_file( WP_LANG_DIR . '/de_AT.mo' );
		` );
		// WordPress only notices the new files in the next request.
		php( `
			update_option( 'wpss_e2e_language', get_option( 'WPLANG' ) );
			update_option( 'WPLANG', 'de_AT' );
		` );
	} );

	test.afterAll( () => {
		php( `
			update_option( 'WPLANG', get_option( 'wpss_e2e_language' ) );
			delete_option( 'wpss_e2e_language' );
			unlink( WP_LANG_DIR . '/plugins/wp-search-suggest-de_AT.mo' );
			unlink( WP_LANG_DIR . '/de_AT.mo' );
		` );
	} );

	test( 'the messages appear in the language of the site', async ( {
		page,
		openPage,
	} ) => {
		await openPage();
		await getField( page ).pressSequentially( 'xqzebra' );

		await expect( page.getByRole( 'status' ) ).toHaveText(
			'Nix gefunden.'
		);
	} );
} );

test.describe( 'Multilingual sites', () => {
	test.beforeAll( async ( { requestUtils } ) => {
		await requestUtils.activatePlugin( 'polylang' );
		php( `
			update_option( 'wpss_e2e_languages', wp_list_pluck( PLL()->model->languages->get_list(), 'term_id' ) );
			foreach ( array( 'en_US', 'de_DE' ) as $locale ) {
				PLL()->model->languages->add( array( 'locale' => $locale ) );
			}
		` );
	} );

	test.afterAll( async ( { requestUtils } ) => {
		php( `
			foreach ( PLL()->model->languages->get_list() as $language ) {
				if ( ! in_array( $language->term_id, get_option( 'wpss_e2e_languages' ), true ) ) {
					PLL()->model->languages->delete( $language->term_id );
				}
			}
			delete_option( 'wpss_e2e_languages' );
		` );
		await requestUtils.deactivatePlugin( 'polylang' );
	} );

	test( 'pages suggest posts in their own language', async ( {
		page,
		publish,
		publishPosts,
	} ) => {
		const [ english, german ] = await publishPosts(
			'Zebra crossing',
			'Zebra auf Deutsch'
		);
		const searchPage = await publish( 'pages', {
			title: 'Nachschlagen',
			content: SEARCH_BLOCK,
		} );
		php( `
			pll_set_post_language( ${ english.id }, 'en' );
			pll_set_post_language( ${ german.id }, 'de' );
			pll_set_post_language( ${ searchPage.id }, 'de' );
		` );

		await page.goto( `/?page_id=${ searchPage.id }` );
		await getField( page ).pressSequentially( 'zebra' );

		await expect( getList( page ).getByRole( 'option' ) ).toHaveText( [
			'Zebra auf Deutsch',
		] );
	} );
} );
