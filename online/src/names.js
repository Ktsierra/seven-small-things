// Names people give themselves. Short, printable, and not the ten words everybody tries first.
const ROT = s => s.replace(/[a-z]/g, c => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
// the first list is unwelcome anywhere in a name. The second only as a word of its own, or Ignazio couldn't play
const NO = 'avttre avttn snttbg shpx phag encvfg uvgyre juber chffl qvyqb intvan pbpxfhpx wrjoblf ergneq fvrturvy'.split(' ').map(ROT), WORDS = new Set('anmv anmvf crqb fyhg ovgpu crvavf cbea xvxr fcvp puvax genaal encr xxx pbba sntf snt'.split(' ').map(ROT));
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
/** Always gives back something that can be shown. */
export function tidyName(raw) {
  const name = String(raw ?? '').normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} ._'’-]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/^\p{M}+/u, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
  const flat = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[013457@$!]/g, c => LEET[c]), plain = flat.replace(/[^a-z]/g, '').replace(/scunthorpe|raccoon|tycoon|spice|snigger/g, '');        // innocent bystanders
  return !name || NO.some(w => plain.includes(w)) || WORDS.has(plain) || flat.split(/[^a-z]+/).some(w => WORDS.has(w)) ? 'Somebody' : name;
}
