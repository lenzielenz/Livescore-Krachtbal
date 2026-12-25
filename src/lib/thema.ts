// Licht of donker: de gebruiker kiest zelf, per toestel (gsm in de zon, pc 's avonds).
// Donker is de gewone stand. De kleuren zelf staan als light-dark(licht, donker) in styles.css;
// hier zetten we enkel data-thema op <html>.

export const THEMAS = ['donker', 'licht', 'auto'] as const
export type Thema = (typeof THEMAS)[number]

export const THEMA_SLEUTEL = 'kb-thema'
/** Kleur van de adresbalk en de statusbalk op een gsm: dezelfde als --bg. */
export const BALK = { donker: '#090a0c', licht: '#eef1f5' }

export function isThema(w: unknown): w is Thema {
  return typeof w === 'string' && (THEMAS as readonly string[]).includes(w)
}

/** Is het beeld nu licht? 'auto' volgt het toestel. */
export function isLicht(thema: Thema, toestelLicht: boolean): boolean {
  return thema === 'licht' || (thema === 'auto' && toestelLicht)
}

/**
 * Draait in <head>, vóór de pagina getekend wordt: anders flitst het scherm eerst donker.
 * Bewust klein en zonder import; een geblokkeerde localStorage mag niets breken.
 */
export const THEMA_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEMA_SLEUTEL}');if(t!=='licht'&&t!=='auto')return;var d=document.documentElement;d.dataset.thema=t;if(t==='licht'||matchMedia('(prefers-color-scheme: light)').matches){var m=document.querySelector('meta[name="theme-color"]');if(m)m.content='${BALK.licht}'}}catch(e){}})()`
