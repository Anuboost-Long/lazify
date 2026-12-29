/**
 * Whether a key belongs to an input method that is still composing, as Khmer and Chinese ones do.
 * WebKit sends the Enter that ends a composition after `isComposing` is already false, with code 229.
 */
export function isComposing(event: KeyboardEvent): boolean {
	return event.isComposing || event.keyCode === 229;
}
