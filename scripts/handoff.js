// Compressed handoff for any string the page produced (Claude's built-in browser drops page downloads).
// Load it in the tab, then: `await window.__pack(str)` gzips the string, base64-encodes it and returns
// {rawLen, rawSha256, b64Len, parts, partSha}. Read each piece with `window.__part(i)` and save it to <dir>/<i>.txt,
// save the __pack result as <dir>/meta.json, then on the cloud side run: python3 -I scripts/unpack.py <dir> <out.json>
// (checks every piece, the length and the sha256 of the result, and that it parses as JSON).
// When the whole thing fits in one piece, the result carries it as `only`; meta.json alone is then enough.
window.__pack = async (str, PART = 9000) => {
  const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
  const enc = new TextEncoder();
  const gz = new Uint8Array(await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let bin = ''; for (let i = 0; i < gz.length; i += 0x8000) bin += String.fromCharCode.apply(null, gz.subarray(i, i + 0x8000));
  const b64 = btoa(bin), parts = Math.ceil(b64.length / PART);
  window.__part = i => b64.slice(i * PART, (i + 1) * PART);
  const partSha = [];
  for (let i = 0; i < parts; i++) partSha.push((await hex(enc.encode(window.__part(i)))).slice(0, 16));
  const meta = {rawLen: str.length, rawSha256: await hex(enc.encode(str)), b64Len: b64.length, parts, partSha};
  if (parts === 1) meta.only = b64;  // small result: the one piece rides along, no __part call needed
  return meta;
};
'handoff ready';
