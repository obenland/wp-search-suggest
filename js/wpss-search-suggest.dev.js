/**
 * Turns search fields into comboboxes that suggest matching posts.
 */
( function () {
	/** Fewest characters that trigger a request. */
	const MIN_LENGTH = 2;

	/** Milliseconds without typing before a request goes out. */
	const DELAY = 200;

	/** Request headers. The nonce, only there for logged-in users, makes the request theirs. */
	const headers = wpss_options.nonce ? { 'X-WP-Nonce': wpss_options.nonce } : {};

	/** Announces the number of suggestions to screen readers. */
	const status = document.createElement( 'div' );

	/**
	 * Wraps every occurrence of the search term in the element’s text.
	 *
	 * @param {HTMLElement} element Suggestion to highlight.
	 * @param {string}      term    Search term.
	 */
	function highlight( element, term ) {
		const pattern = new RegExp( '(' + term.replace( /[.*+?^${}()|[\]\\]/g, '\\$&' ) + ')', 'gi' );
		const walker = document.createTreeWalker( element, NodeFilter.SHOW_TEXT );
		const textNodes = [];

		while ( walker.nextNode() ) {
			textNodes.push( walker.currentNode );
		}

		textNodes.forEach( ( node ) => {
			// Splitting on a capture group puts the matches at the odd indexes.
			const parts = node.data.split( pattern ).map( ( text, index ) => {
				if ( index % 2 === 0 ) {
					return text;
				}

				const match = document.createElement( 'span' );
				match.className = 'ac_match';
				match.textContent = text;
				return match;
			} );

			node.replaceWith( ...parts );
		} );
	}

	/**
	 * Turns a search field into a combobox with suggestions.
	 *
	 * @param {HTMLInputElement} input Search field.
	 * @param {number}           index Position among the page’s search fields.
	 */
	function attach( input, index ) {
		const list = document.createElement( 'ul' );
		const cache = new Map();
		let suggestions = [];
		let active = -1;
		let pointer = '';
		let timeout;
		let request;

		/**
		 * Marks a suggestion as the current one.
		 *
		 * @param {number} position Position in the list, or -1 for none.
		 */
		function setActive( position ) {
			active = position;

			Array.from( list.children ).forEach( ( option, i ) => {
				option.classList.toggle( 'ac_over', i === active );
				option.setAttribute( 'aria-selected', String( i === active ) );
			} );

			if ( active === -1 ) {
				input.removeAttribute( 'aria-activedescendant' );
			} else {
				input.setAttribute( 'aria-activedescendant', list.children[ active ].id );
			}
		}

		/**
		 * Lines the list up with the search field.
		 */
		function place() {
			const field = input.getBoundingClientRect();
			const isRtl = getComputedStyle( input ).direction === 'rtl';

			list.dir = isRtl ? 'rtl' : 'ltr';
			list.style.maxWidth = ( isRtl ? field.right : document.documentElement.clientWidth - field.left ) + 'px';

			// Moved by the remaining distance, so it lands right whichever ancestor the theme positions.
			const current = list.getBoundingClientRect();
			const left = isRtl ? field.right - current.width : field.left;
			list.style.top = parseFloat( list.style.top ) + field.bottom - current.top + 'px';
			list.style.left = parseFloat( list.style.left ) + left - current.left + 'px';
		}

		/**
		 * Hides the list and drops any request that is still on its way.
		 */
		function close() {
			clearTimeout( timeout );
			request?.abort();
			setActive( -1 );
			list.style.display = 'none';
			input.setAttribute( 'aria-expanded', 'false' );
		}

		/**
		 * Shows the suggestions for a search term.
		 *
		 * @param {string} term    Search term.
		 * @param {Array}  results Suggestions from the REST API.
		 */
		function show( term, results ) {
			suggestions = results;
			status.textContent = results.length ? wpss_options.found.replace( '%s', results.length ) : wpss_options.none;

			if ( ! suggestions.length ) {
				close();
				return;
			}

			list.replaceChildren(
				...suggestions.map( ( { title }, i ) => {
					const option = document.createElement( 'li' );
					option.id = list.id + '-' + i;
					option.setAttribute( 'role', 'option' );
					option.innerHTML = title;
					highlight( option, term );
					return option;
				} )
			);

			setActive( -1 );
			pointer = '';
			list.style.display = 'block';
			input.setAttribute( 'aria-expanded', 'true' );
			place();
		}

		/**
		 * Requests suggestions for the current search term.
		 */
		async function suggest() {
			const term = input.value.trim();

			clearTimeout( timeout );
			request?.abort();

			if ( cache.has( term ) ) {
				show( term, cache.get( term ) );
				return;
			}

			const { signal } = ( request = new AbortController() );
			const url = new URL( wpss_options.url );
			url.searchParams.set( 'search', term );

			try {
				let response = await fetch( url, { signal, headers } );

				// An expired nonce, or one from someone else’s cached page. Public suggestions don’t need one.
				if ( response.status === 403 && headers[ 'X-WP-Nonce' ] ) {
					delete headers[ 'X-WP-Nonce' ];
					response = await fetch( url, { signal, headers } );
				}

				if ( ! response.ok ) {
					throw new Error( response.statusText );
				}

				const results = await response.json();
				cache.set( term, results );

				// Safari can still finish reading a response after its request was aborted.
				if ( ! signal.aborted ) {
					show( term, results );
				}
			} catch {
				// Searching still works without suggestions. An aborted request must not close a newer list.
				if ( ! signal.aborted ) {
					close();
				}
			}
		}

		/**
		 * Goes to the suggested post, or searches for the suggestion if it has no URL.
		 *
		 * @param {number} position Position in the list.
		 */
		function select( position ) {
			const { url } = suggestions[ position ];

			input.value = list.children[ position ].textContent;
			close();

			if ( url ) {
				window.location.assign( url );
			} else {
				input.form?.requestSubmit();
			}
		}

		list.id = 'wpss-suggestions-' + index;
		list.className = 'ac_results';
		list.style.display = 'none';
		list.style.top = '0';
		list.style.left = '0';
		list.setAttribute( 'role', 'listbox' );
		list.setAttribute( 'aria-label', wpss_options.label );
		document.body.append( list );

		input.autocomplete = 'off';
		input.setAttribute( 'role', 'combobox' );
		input.setAttribute( 'aria-autocomplete', 'list' );
		input.setAttribute( 'aria-expanded', 'false' );
		input.setAttribute( 'aria-controls', list.id );

		input.addEventListener( 'input', () => {
			clearTimeout( timeout );
			request?.abort();
			setActive( -1 );
			status.textContent = '';

			if ( input.value.trim().length < MIN_LENGTH ) {
				close();
			} else {
				timeout = setTimeout( suggest, DELAY );
			}
		} );

		input.addEventListener( 'keydown', ( event ) => {
			const isOpen = input.getAttribute( 'aria-expanded' ) === 'true';
			const last = list.children.length - 1;

			if ( event.isComposing ) {
				return;
			}

			if ( ! isOpen && event.key === 'ArrowDown' && input.value.trim().length >= MIN_LENGTH ) {
				suggest();
			} else if ( isOpen && event.key === 'ArrowDown' ) {
				setActive( active === last ? 0 : active + 1 );
				list.children[ active ].scrollIntoView( { block: 'nearest' } );
			} else if ( isOpen && event.key === 'ArrowUp' ) {
				setActive( active <= 0 ? last : active - 1 );
				list.children[ active ].scrollIntoView( { block: 'nearest' } );
			} else if ( isOpen && event.key === 'Enter' && active !== -1 ) {
				select( active );
			} else if ( isOpen && event.key === 'Escape' ) {
				close();
			} else {
				return;
			}

			// Keeps the caret, the form and a theme’s own Escape handling out of it.
			event.preventDefault();
			event.stopPropagation();
		} );

		input.addEventListener( 'blur', close );
		input.form?.addEventListener( 'submit', close );

		// Keeps the focus in the search field while a suggestion is clicked.
		list.addEventListener( 'mousedown', ( event ) => event.preventDefault() );

		list.addEventListener( 'mousemove', ( event ) => {
			const point = event.clientX + ',' + event.clientY;

			// Browsers also send this event when the list opens under a resting pointer.
			if ( pointer && pointer !== point ) {
				setActive( Array.from( list.children ).indexOf( event.target.closest( 'li' ) ) );
			}

			pointer = point;
		} );

		list.addEventListener( 'click', ( event ) => {
			const option = event.target.closest( 'li' );

			if ( option ) {
				event.preventDefault();
				select( Array.from( list.children ).indexOf( option ) );
			}
		} );

		[ 'resize', 'scroll' ].forEach( ( type ) => {
			window.addEventListener(
				type,
				() => {
					if ( input.getAttribute( 'aria-expanded' ) === 'true' ) {
						place();
					}
				},
				{ capture: true, passive: true }
			);
		} );
	}

	/**
	 * Sets up every search field on the page.
	 */
	function init() {
		status.setAttribute( 'role', 'status' );
		status.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
		document.body.append( status );

		document.querySelectorAll( 'input#s, input[name="s"]:not([type="hidden"])' ).forEach( attach );
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
