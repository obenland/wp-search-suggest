/**
 * Internal dependencies
 */
const {
	test,
	expect,
	LOGGED_OUT,
	type,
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
			requestUtils,
		} ) => {
			await requestUtils.activateTheme( theme );

			// The “Page not found” screen of these themes has a search form.
			await page.goto( '/?page_id=999999999' );
			await type(
				page.getByRole( 'main' ).locator( '[name="s"]' ),
				'zebra'
			);

			await expect( getList( page ).getByRole( 'option' ) ).toHaveText( [
				'Zebra crossing',
				'Zebra finch',
				'Zebras in the wild',
			] );
		} );
	}
} );

test( 'each search field on a page has its own suggestions', async ( {
	page,
	site,
} ) => {
	await page.goto( site.pages.twoFields );
	const options = getList( page ).getByRole( 'option' );

	await type( getField( page ), 'zebra' );
	await expect( options ).toHaveText( [
		'Zebra crossing',
		'Zebra finch',
		'Zebras in the wild',
	] );

	await type(
		page.getByRole( 'combobox', { name: 'Find more' } ),
		'giraffe'
	);
	await expect( options ).toHaveText( [ 'Giraffe house' ] );
} );

test( 'suggestions work when the script is deferred', async ( {
	page,
	site,
	activatePlugin,
} ) => {
	await activatePlugin( 'deferred-script' );
	await page.goto( site.pages.search );

	await type( getField( page ), 'zebra' );

	await expect( getList( page ).getByRole( 'option' ) ).toHaveText( [
		'Zebra crossing',
		'Zebra finch',
		'Zebras in the wild',
	] );
} );

test( 'the plugin doesn’t load jQuery', async ( { page, site } ) => {
	await page.goto( site.pages.search );

	await expect( getField( page ) ).toBeVisible();
	expect( await page.evaluate( () => 'jQuery' in window ) ).toBe( false );
} );
