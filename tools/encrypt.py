#!/usr/bin/env python3
"""Encrypt data.js -> data.enc.json so the plan can be published without exposing it.

Run after every change to data.js, then commit data.enc.json:
    python3 tools/encrypt.py

Asks for the password (or reads DASH_PASSWORD). Uses only the standard library plus the
`openssl` command: PBKDF2-SHA256 -> 64-byte key; AES-256-CBC with the first half,
HMAC-SHA256 over iv+ciphertext with the second half. boot.js does the reverse in the browser.
The salt is kept from the existing data.enc.json, so with the same password, devices that
chose "Remember on this device" stay signed in after you re-encrypt.
"""
import base64, getpass, hashlib, hmac, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data.js")
OUT = os.path.join(ROOT, "data.enc.json")
ITER = 600_000

def main():
    with open(SRC, "rb") as f:
        plain = f.read()

    pw = os.environ.get("DASH_PASSWORD")
    if not pw:
        pw = getpass.getpass("Dashboard password: ")
        if len(pw) < 8:
            sys.exit("Use at least 8 characters.")
        if getpass.getpass("Repeat password: ") != pw:
            sys.exit("Passwords don't match.")

    salt = None
    if os.path.exists(OUT):
        try:
            with open(OUT) as f:
                old = json.load(f)
            if old.get("iter") == ITER:
                salt = base64.b64decode(old["salt"])
        except Exception:
            pass
    salt = salt or os.urandom(16)

    key = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), salt, ITER, dklen=64)
    enc_key, mac_key = key[:32], key[32:]
    iv = os.urandom(16)
    ct = subprocess.run(
        ["openssl", "enc", "-aes-256-cbc", "-K", enc_key.hex(), "-iv", iv.hex()],
        input=plain, capture_output=True, check=True,
    ).stdout
    mac = hmac.new(mac_key, iv + ct, hashlib.sha256).digest()

    b = lambda x: base64.b64encode(x).decode()
    with open(OUT, "w") as f:
        json.dump({"v": 1, "kdf": "PBKDF2-SHA256", "iter": ITER, "salt": b(salt),
                   "cipher": "AES-256-CBC+HMAC-SHA256", "iv": b(iv), "ct": b(ct), "mac": b(mac)}, f)
        f.write("\n")
    print(f"Wrote {os.path.relpath(OUT, ROOT)} ({len(plain)} bytes of data.js encrypted).")

if __name__ == "__main__":
    main()
