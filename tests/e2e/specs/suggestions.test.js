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

/**
 * Finds the suggestions in the open list.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @return {import('@playwright/test').Locator} Suggestions.
 */
function getOptions( page ) {
	return getList( page ).getByRole( 'option' );
}

/**
 * Finds the suggestion that is marked as the current one.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @return {import('@playwright/test').Locator} Suggestion.
 */
function getSelected( page ) {
	return getList( page ).getByRole( 'option', { selected: true } );
}

test.describe( 'Picking a suggestion', () => {
	test( 'two typed characters are enough to click through to a post', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		const [ , post ] = await publishPosts(
			'Zyx crossing',
			'Zyx &amp; the <em>stripes</em>'
		);
		await openPage();

		await getField( page ).pressSequentially( 'zy' );
		await expect( getOptions( page ) ).toHaveText( [
			'Zyx crossing',
			'Zyx & the stripes',
		] );

		await getField( page ).press( 'Backspace' );
		await expect( getList( page ) ).toBeHidden();

		await getField( page ).press( 'y' );
		await getOptions( page ).getByText( 'stripes' ).click();
		await expect( page ).toHaveURL( post.link );
	} );

	test( 'posts with the same title open their own page', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		const [ , post ] = await publishPosts( 'Zebra twins', 'Zebra twins' );
		await openPage();

		await getField( page ).pressSequentially( 'zebra' );
		await getOptions( page ).nth( 1 ).click();

		await expect( page ).toHaveURL( post.link );
	} );

	test( 'the arrow keys and Enter pick a suggestion', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		const [ first ] = await publishPosts(
			'Zebra crossing',
			'Zebra finch',
			'Zebra stripes'
		);
		await openPage();
		const field = getField( page );

		await field.pressSequentially( 'zebra' );
		await expect( getOptions( page ) ).toHaveCount( 3 );
		await expect( getSelected( page ) ).toHaveCount( 0 );

		for ( const [ key, title ] of [
			[ 'ArrowDown', 'Zebra crossing' ],
			[ 'ArrowUp', 'Zebra stripes' ],
			[ 'ArrowUp', 'Zebra finch' ],
			[ 'ArrowDown', 'Zebra stripes' ],
			[ 'ArrowDown', 'Zebra crossing' ],
		] ) {
			await field.press( key );
			await expect( getSelected( page ) ).toHaveText( [ title ] );
		}

		await field.press( 'Enter' );
		await expect( page ).toHaveURL( first.link );
	} );

	test( 'Enter searches for the typed text while no suggestion is selected', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( 'Zebra crossing' );
		await openPage();

		await getField( page ).pressSequentially( 'zebra' );
		await expect( getOptions( page ) ).toHaveCount( 1 );
		await getField( page ).press( 'Enter' );

		await expect( page ).toHaveURL( /\?s=zebra$/ );
	} );

	test( 'moving the mouse selects a suggestion, but a resting mouse doesn’t', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( 'Zebra crossing', 'Zebra finch', 'Zebra stripes' );
		await openPage();
		const field = getField( page );

		await field.pressSequentially( 'zebra' );
		const { x, y } = await getOptions( page ).nth( 1 ).boundingBox();
		await field.press( 'Escape' );
		await expect( getList( page ) ).toBeHidden();

		// The list opens under the mouse, and the browser reports where the mouse is.
		await page.mouse.move( x + 10, y + 5 );
		await field.press( 'ArrowDown' );
		await expect( getOptions( page ) ).toHaveCount( 3 );
		await page.mouse.move( x + 10, y + 5 );
		await field.press( 'ArrowDown' );
		await expect( getSelected( page ) ).toHaveText( [ 'Zebra crossing' ] );

		await page.mouse.move( x + 12, y + 5 );
		await expect( getSelected( page ) ).toHaveText( [ 'Zebra finch' ] );
	} );
} );

test.describe( 'List of suggestions', () => {
	test( 'Escape and leaving the field close the list and keep the text', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( 'Zebra crossing' );
		await openPage();
		const field = getField( page );
		const { href } = new URL( page.url() );

		await field.pressSequentially( 'zebra' );
		await expect( getList( page ) ).toBeVisible();
		await field.press( 'Escape' );
		await expect( getList( page ) ).toBeHidden();
		await expect( field ).toHaveValue( 'zebra' );

		// The Down key brings the list back.
		await field.press( 'ArrowDown' );
		await expect( getList( page ) ).toBeVisible();
		await field.press( 'ArrowDown' );
		await expect( getSelected( page ) ).toHaveText( [ 'Zebra crossing' ] );

		await field.press( 'Tab' );
		await expect(
			page
				.getByRole( 'search' )
				.filter( { has: field } )
				.getByRole( 'button' )
		).toBeFocused();
		await expect( getList( page ) ).toBeHidden();
		await expect( field ).toHaveValue( 'zebra' );
		expect( page.url() ).toBe( href );
	} );

	test( 'every match of the typed text is highlighted', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( 'What? (Really) what? (Yes)' );
		await openPage();

		await getField( page ).pressSequentially( 'what? (' );

		await expect( getList( page ).locator( '.ac_match' ) ).toHaveText( [
			'What? (',
			'what? (',
		] );
	} );

	test( 'typing on replaces a search that is still running', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( 'Zebra crossing', 'Zebras in the wild' );
		await openPage();
		const field = getField( page );

		// Holds back the answer to the first search.
		let release;
		const released = new Promise( ( resolve ) => ( release = resolve ) );
		await page.route( /[?&]search=zebra(&|$)/, async ( route ) => {
			await released;
			await route.fallback();
		} );

		const requested = page.waitForRequest( /[?&]search=zebra(&|$)/ );
		const canceled = page.waitForEvent( 'requestfailed', ( request ) =>
			/[?&]search=zebra(&|$)/.test( request.url() )
		);
		await field.pressSequentially( 'zebra' );
		await requested;
		await field.press( 's' );
		await canceled;
		await expect( getOptions( page ) ).toHaveText( [
			'Zebras in the wild',
		] );
		release();
	} );

	test( 'going back to an earlier text doesn’t search for it again', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( 'Zebra crossing', 'Zebras in the wild' );
		await openPage();
		const field = getField( page );
		const searches = [];
		page.on( 'request', ( request ) => {
			const { searchParams } = new URL( request.url() );
			if ( searchParams.has( 'search' ) ) {
				searches.push( searchParams.get( 'search' ) );
			}
		} );

		await field.fill( 'zebra' );
		await expect( getOptions( page ) ).toHaveCount( 2 );
		await field.fill( 'zebras' );
		await expect( getOptions( page ) ).toHaveCount( 1 );
		await field.fill( 'zebra' );
		await expect( getOptions( page ) ).toHaveCount( 2 );

		expect( searches ).toEqual( [ 'zebra', 'zebras' ] );
	} );

	test( 'keys that belong to an input method don’t pick a suggestion', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( '斑馬線', '斑馬魚' );
		await openPage();
		const field = getField( page );
		await field.fill( '斑馬' );
		await expect( getOptions( page ) ).toHaveCount( 2 );

		// Composes a character, picks it from the input method’s own list and confirms it with Enter.
		const client = await page.context().newCDPSession( page );
		await client.send( 'Input.imeSetComposition', {
			text: 'ㄩ',
			selectionStart: 1,
			selectionEnd: 1,
		} );
		for ( const key of [ 'ArrowDown', 'Enter' ] ) {
			await client.send( 'Input.dispatchKeyEvent', {
				type: 'rawKeyDown',
				key,
				windowsVirtualKeyCode: 229,
			} );
		}
		await client.send( 'Input.insertText', { text: '魚' } );

		await expect( field ).toHaveValue( '斑馬魚' );
		await expect( getOptions( page ) ).toHaveText( [ '斑馬魚' ] );
	} );
} );

test.describe( 'Position of the list', () => {
	const LONG_TITLE = 'Zebra ' + 'and another zebra '.repeat( 12 ).trim();

	/**
	 * Measures how far the list is from the edges of the search field, and whether it fits the window.
	 *
	 * @param {import('@playwright/test').Page} page Page.
	 * @return {Promise<Object>} Distances in full pixels.
	 */
	async function measure( page ) {
		const field = await getField( page ).boundingBox();
		const list = await getList( page ).boundingBox();
		const width = await page.evaluate(
			() => document.documentElement.clientWidth
		);

		return {
			below: Math.round( Math.abs( list.y - field.y - field.height ) ),
			left: Math.round( Math.abs( list.x - field.x ) ),
			right: Math.round(
				Math.abs( list.x + list.width - field.x - field.width )
			),
			fits: list.x >= -0.5 && list.x + list.width <= width + 0.5,
		};
	}

	test( 'long titles stay on the screen, also when it gets smaller', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( LONG_TITLE );
		await openPage();

		await getField( page ).pressSequentially( 'zebra' );
		await expect( getList( page ) ).toBeVisible();
		expect( await measure( page ) ).toMatchObject( {
			below: 0,
			left: 0,
			fits: true,
		} );

		await page.setViewportSize( { width: 400, height: 700 } );
		await expect
			.poll( () => measure( page ) )
			.toMatchObject( { below: 0, left: 0, fits: true } );
	} );

	test( 'the list starts at the right in right-to-left languages', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( LONG_TITLE );
		await openPage(
			`<!-- wp:html --><div dir="rtl"><!-- /wp:html -->${ SEARCH_BLOCK }<!-- wp:html --></div><!-- /wp:html -->`
		);

		await getField( page ).pressSequentially( 'zebra' );
		await expect( getList( page ) ).toBeVisible();

		expect( await measure( page ) ).toMatchObject( {
			below: 0,
			right: 0,
			fits: true,
		} );
	} );

	test( 'the list follows a search field that scrolls', async ( {
		page,
		publishPosts,
		openPage,
	} ) => {
		await publishPosts( 'Zebra crossing' );
		await openPage(
			`<!-- wp:html --><div data-testid="scroller" style="height:200px;overflow:auto"><!-- /wp:html -->${ SEARCH_BLOCK }<!-- wp:html --><div style="height:900px"></div></div><!-- /wp:html -->`
		);

		await getField( page ).pressSequentially( 'zebra' );
		await expect( getList( page ) ).toBeVisible();
		const before = await getField( page ).boundingBox();
		await page
			.getByTestId( 'scroller' )
			.evaluate( ( element ) => element.scrollBy( 0, 30 ) );

		await expect
			.poll( async () => ( await getField( page ).boundingBox() ).y )
			.toBe( before.y - 30 );
		await expect
			.poll( () => measure( page ) )
			.toMatchObject( { below: 0, left: 0 } );
	} );
} );

test.describe( 'Colors of the list', () => {
	/**
	 * Sets the theme's colors and checks those of the open list, with the first suggestion selected.
	 *
	 * @param {import('@playwright/test').Page} page     Page.
	 * @param {string}                          base     Background color of the theme, 'initial' for none.
	 * @param {string}                          contrast Text color of the theme, 'initial' for none.
	 * @param {Object}                          expected Computed colors of the list.
	 */
	async function expectColors( page, base, contrast, expected ) {
		await page.evaluate(
			( [ background, text ] ) => {
				const { style } = document.documentElement;
				style.setProperty( '--wp--preset--color--base', background );
				style.setProperty( '--wp--preset--color--contrast', text );
			},
			[ base, contrast ]
		);

		const { background, text, selected } = expected;
		await expect( getList( page ) ).toHaveCSS(
			'background-color',
			background
		);
		await expect( getOptions( page ).last() ).toHaveCSS( 'color', text );
		await expect( getSelected( page ) ).toHaveCSS( 'color', text );
		await expect( getSelected( page ) ).toHaveCSS( 'outline-color', text );
		await expect( getSelected( page ) ).toHaveCSS(
			'background-color',
			selected
		);
	}

	test.beforeEach( async ( { page, publishPosts, openPage } ) => {
		await publishPosts( 'Zebra crossing', 'Zebra finch' );
		await openPage();
		await getField( page ).pressSequentially( 'zebra' );
		await expect( getOptions( page ) ).toHaveCount( 2 );
		await getField( page ).press( 'ArrowDown' );
		await expect( getSelected( page ) ).toHaveText( [ 'Zebra crossing' ] );
	} );

	test( 'the list uses the background and text color of the theme', async ( {
		page,
	} ) => {
		await expectColors( page, 'blue', 'yellow', {
			background: 'color(srgb 0 0 1)',
			text: 'color(srgb 1 1 0)',
			selected: 'color(srgb 1 1 0 / 0.12)',
		} );
	} );

	test( 'the list is white with dark text when the theme lacks one of the colors', async ( {
		page,
	} ) => {
		for ( const [ base, contrast ] of [
			[ 'blue', 'initial' ],
			[ 'initial', 'yellow' ],
		] ) {
			await expectColors( page, base, contrast, {
				background: 'rgb(255, 255, 255)',
				text: 'rgb(16, 16, 16)',
				selected: 'color(srgb 0.0627451 0.0627451 0.0627451 / 0.12)',
			} );
		}
	} );
} );

test( 'screen readers learn about the suggestions', async ( {
	page,
	publishPosts,
	openPage,
} ) => {
	await publishPosts( 'Zebra crossing', 'Zebra finch' );
	await openPage();
	const field = getField( page );
	const status = page.getByRole( 'status' );

	await expect( field ).toHaveAttribute( 'aria-expanded', 'false' );
	await field.pressSequentially( 'zebra' );
	await expect( status ).toHaveText(
		'Suggestions available: 2. Use the up and down arrow keys to choose.'
	);
	await expect( field ).toHaveAttribute( 'aria-expanded', 'true' );
	await expect( field ).toHaveAttribute(
		'aria-controls',
		await getList( page ).getAttribute( 'id' )
	);

	await field.press( 'ArrowDown' );
	await expect( field ).toHaveAttribute(
		'aria-activedescendant',
		await getSelected( page ).getAttribute( 'id' )
	);

	await field.pressSequentially( ' unicorn' );
	await expect( status ).toHaveText( 'No suggestions found.' );
	await expect( field ).toHaveAttribute( 'aria-expanded', 'false' );
	await expect( field ).not.toHaveAttribute( 'aria-activedescendant' );
} );
