"""Rebuild a JSON file from the pieces of a browser handoff (scripts/handoff.js __pack, or scrape_regal.js __regalPack).

Usage: python3 -I scripts/unpack.py DIR OUT.json
DIR holds meta.json (the object __pack/__regalPack returned; a one-piece __pack result carries the piece as "only")
and otherwise 0.txt .. N-1.txt (the strings __part(i)/__regalPart(i) returned).
Prints the indices of pieces whose sha256 does not match (fetch those again), or writes OUT.json after checking
length (in characters), sha256 of the UTF-8 bytes, and that it parses as JSON. Exit code 0 only on success.
"""
import base64, gzip, hashlib, json, os, sys


def main(d, out):
    meta = json.load(open(os.path.join(d, "meta.json")))
    pieces, bad = [], []
    for i in range(meta["parts"]):
        p = os.path.join(d, f"{i}.txt")
        s = meta["only"] if meta.get("only") and i == 0 else open(p, encoding="ascii").read().strip() if os.path.exists(p) else ""
        if hashlib.sha256(s.encode()).hexdigest()[:16] != meta["partSha"][i]:
            bad.append(i)
        pieces.append(s)
    if bad:
        print(json.dumps({"ok": False, "badParts": bad}))
        return 1
    raw = gzip.decompress(base64.b64decode("".join(pieces))).decode("utf-8")
    if len(raw) != meta["rawLen"] or hashlib.sha256(raw.encode("utf-8")).hexdigest() != meta["rawSha256"]:
        print(json.dumps({"ok": False, "error": "length or sha256 mismatch", "len": len(raw)}))
        return 1
    data = json.loads(raw)
    with open(out, "w", encoding="utf-8") as f:
        f.write(raw)
    n = len(data.get("shows", [])) if isinstance(data, dict) else len(data)
    print(json.dumps({"ok": True, "out": out, "chars": len(raw), "items": n}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
