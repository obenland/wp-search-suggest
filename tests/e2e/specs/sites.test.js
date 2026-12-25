/**
 * Internal dependencies
 */
const {
	test,
	expect,
	SEARCH_BLOCK,
	LOGGED_OUT,
	php,
	type,
	getField,
	getList,
} = require( '../utils' );

test.use( { storageState: LOGGED_OUT } );

test( 'a site can change the suggestions', async ( {
	page,
	site,
	activatePlugin,
} ) => {
	await activatePlugin( 'custom-suggestions' );
	await page.goto( site.pages.search );
	const options = getList( page ).getByRole( 'option' );

	await type( getField( page ), 'zebra' );
	await expect( options ).toHaveText( [
		'Zebras in the wild',
		'Zebra finch',
		'Zebra crossing',
		'All about stripes',
	] );
	await options.nth( 2 ).click();
	await expect( page ).toHaveURL( site.posts.crossing );

	// Text that isn’t the title of a post starts a search.
	await page.goBack();
	await getField( page ).clear();
	await type( getField( page ), 'zebra' );
	await options.getByText( 'All about stripes' ).click();
	await expect( page ).toHaveURL( /\?s=All\+about\+stripes$/ );
} );

test( 'searching still works when the REST API is blocked for visitors', async ( {
	page,
	site,
	activatePlugin,
} ) => {
	await activatePlugin( 'private-rest-api' );
	await page.goto( site.pages.search );

	const blocked = page.waitForResponse(
		( response ) =>
			response.url().includes( '/wp-search-suggest/v1/suggestions' ) &&
			response.status() === 401
	);
	await type( getField( page ), 'zebra' );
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
		site,
		activatePlugin,
	} ) => {
		await activatePlugin( 'members-only-suggestions' );
		await page.goto( site.pages.search );
		const options = getList( page ).getByRole( 'option' );

		await type( getField( page ), 'zebr' );
		await expect( options ).toHaveText( [
			'Zebra crossing',
			'Zebra finch',
			'Zebras in the wild',
			'Zebra secrets',
		] );

		await page.context().clearCookies();
		await type( getField( page ), 'a' );
		await expect( options ).toHaveText( [
			'Zebra crossing',
			'Zebra finch',
			'Zebras in the wild',
		] );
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

			// WordPress remembers which languages it found.
			wp_cache_flush();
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
		site,
	} ) => {
		await page.goto( site.pages.search );
		await type( getField( page ), 'xqzebra' );

		await expect( page.getByRole( 'status' ) ).toHaveText(
			'Nix gefunden.'
		);
	} );
} );

test.describe( 'Multilingual sites', () => {
	let germanPage;
	let added;

	test.beforeAll( async ( { requestUtils } ) => {
		await requestUtils.activatePlugin( 'polylang' );
		( { germanPage, ...added } = JSON.parse(
			php( `
				$model  = PLL()->model->languages;
				$before = wp_list_pluck( $model->get_list(), 'term_id' );
				foreach ( array( 'en_US', 'de_DE' ) as $locale ) {
					$model->add( array( 'locale' => $locale ) );
				}

				$posts = array();
				foreach ( array( 'en' => 'Zebra in English', 'de' => 'Zebra auf Deutsch' ) as $language => $title ) {
					$posts[] = wp_insert_post( array(
						'post_title'  => $title,
						'post_status' => 'publish',
					) );
					pll_set_post_language( end( $posts ), $language );
				}
				$posts[] = wp_insert_post( array(
					'post_title'   => 'Nachschlagen',
					'post_content' => '${ SEARCH_BLOCK }',
					'post_status'  => 'publish',
					'post_type'    => 'page',
				) );
				pll_set_post_language( end( $posts ), 'de' );

				echo wp_json_encode( array(
					'germanPage' => '/?page_id=' . end( $posts ),
					'posts'      => $posts,
					'languages'  => array_diff( wp_list_pluck( $model->get_list(), 'term_id' ), $before ),
				) );
			` )
		) );
	} );

	test.afterAll( async ( { requestUtils } ) => {
		php( `
			foreach ( array( ${ added.posts } ) as $id ) {
				wp_delete_post( $id, true );
			}
			foreach ( array( ${ Object.values( added.languages ) } ) as $id ) {
				PLL()->model->languages->delete( $id );
			}
		` );
		await requestUtils.deactivatePlugin( 'polylang' );
	} );

	test( 'pages suggest posts in their own language', async ( { page } ) => {
		await page.goto( germanPage );
		await type( getField( page ), 'zebra' );

		await expect( getList( page ).getByRole( 'option' ) ).toHaveText( [
			'Zebra auf Deutsch',
		] );
	} );
} );
