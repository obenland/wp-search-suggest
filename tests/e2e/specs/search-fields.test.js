/**
 * Internal dependencies
 */
const {
	test,
	expect,
	SEARCH_BLOCK,
	LOGGED_OUT,
	getField,
	getList,
} = require( '../utils' );

test.use( { storageState: LOGGED_OUT } );

test.describe( 'Search fields of themes', () => {
	let activeTheme;

	test.beforeAll( async ( { requestUtils } ) => {
		const [ theme ] = await requestUtils.rest( {
			path: '/wp/v2/themes',
			params: { status: 'active' },
		} );
		activeTheme = theme.stylesheet;
	} );

	test.afterAll( async ( { requestUtils } ) => {
		await requestUtils.activateTheme( activeTheme );
	} );

	// Twenty Ten uses WordPress’ classic search form, Twenty Eleven its own, and Twenty Twenty-One the HTML5 form.
	for ( const theme of [ 'twentyten', 'twentyeleven', 'twentytwentyone' ] ) {
		test( `${ theme } gets suggestions`, async ( {
			page,
			publishPosts,
			requestUtils,
		} ) => {
			await requestUtils.activateTheme( theme );
			await publishPosts( 'Zebra crossing' );

			// The “Page not found” screen of these themes has a search form.
			await page.goto( '/?page_id=999999999' );
			await page
				.getByRole( 'main' )
				.locator( '[name="s"]' )
				.pressSequentially( 'zebra' );

			await expect( getList( page ).getByRole( 'option' ) ).toHaveText( [
				'Zebra crossing',
			] );
		} );
	}
} );

test( 'each search field on a page has its own suggestions', async ( {
	page,
	publishPosts,
	openPage,
} ) => {
	await publishPosts( 'Zebra crossing', 'Giraffe house' );
	await openPage(
		SEARCH_BLOCK + SEARCH_BLOCK.replace( 'Find animals', 'Find more' )
	);
	const options = getList( page ).getByRole( 'option' );

	await getField( page ).pressSequentially( 'zebra' );
	await expect( options ).toHaveText( [ 'Zebra crossing' ] );

	await page
		.getByRole( 'combobox', { name: 'Find more' } )
		.pressSequentially( 'giraffe' );
	await expect( options ).toHaveText( [ 'Giraffe house' ] );
} );

test( 'suggestions work when the script is deferred', async ( {
	page,
	publishPosts,
	openPage,
	activatePlugin,
} ) => {
	await activatePlugin( 'deferred-script' );
	await publishPosts( 'Zebra crossing' );
	await openPage();

	await getField( page ).pressSequentially( 'zebra' );

	await expect( getList( page ).getByRole( 'option' ) ).toHaveText( [
		'Zebra crossing',
	] );
} );

test( 'the plugin doesn’t load jQuery', async ( { page, openPage } ) => {
	await openPage();

	await expect( getField( page ) ).toBeVisible();
	expect( await page.evaluate( () => 'jQuery' in window ) ).toBe( false );
} );
