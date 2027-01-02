import { homepage } from '../package.json'
import { actions, bindings, sameBindings, validBindings, type Bindings } from './input/bindings'

export const gameURL = homepage + 'dist/hornet.js'

// A saved bookmark can outlive the current release. Keep the names stable and
// copy only the two known input arrays for each action, never other site data.
export function encodeControls(map: Bindings) {
  const controls = actions.map((id) => [id, { codes: map[id].codes, buttons: map[id].buttons }])
  return 'v1.' + btoa(JSON.stringify(Object.fromEntries(controls)))
}

export function decodeControls(value: string | null) {
  if (!value?.startsWith('v1.') || value.length > 8192) return
  try {
    const data = JSON.parse(atob(value.slice(3)))
    if (validBindings(data)) return data
  } catch {
    // A damaged or truncated bookmark still launches with the site's controls.
  }
}

// Keep the loader independent of the host site's paths. The optional controls
// travel on the script element, never in the request URL. See docs/bookmarklet.md.
export function bookmarkURL(map: Bindings, includeDefaults = false) {
  const profile =
    !includeDefaults && sameBindings(map, bindings)
      ? ''
      : 's.dataset.hornetControls="' + encodeControls(map) + '";'
  const loader = `(()=>{
    const toy=document.querySelector('hornet-character[data-hornet-bookmark]');
    if(toy){toy.remove();return}
    if(document.querySelector('hornet-character,script[data-hornet-bookmark]'))return;
    const s=document.createElement('script');
    s.dataset.hornetBookmark='';
    ${profile}
    s.src=${JSON.stringify(gameURL)};
    s.onload=()=>s.remove();
    s.onerror=()=>{s.remove();alert('Hornet could not load here. Try another page or the browser extension.')};
    document.head.append(s)
  })()`
  return 'javascript:' + encodeURIComponent(loader.replace(/\n\s*/g, ''))
}
