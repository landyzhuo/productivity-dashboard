// Boot: unlock the encrypted plan (data.enc.json) with your password, then start the app.
// - On localhost, the plain data.js is used directly (add ?lock to test the password screen).
// - data.js is never published; only data.enc.json (AES-256-CBC + HMAC-SHA256, key from PBKDF2) is.
// - "Remember on this device" stores the derived key (not the password) in localStorage.
(async function () {
  const KEYSTORE = "dash.key";
  const params = new URLSearchParams(location.search);
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) && !params.has("lock");
  const $ = (s) => document.querySelector(s);

  const loadScript = (src) => new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.onload = res; s.onerror = rej;
    document.body.appendChild(s);
  });

  async function start(code, encrypted) {
    if (code != null) {
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      await loadScript(url);
      URL.revokeObjectURL(url);
    }
    $("#lock").hidden = true;
    document.documentElement.classList.remove("locked");
    if (encrypted) {
      const btn = $("#lockBtn");
      btn.hidden = false;
      btn.addEventListener("click", () => { localStorage.removeItem(KEYSTORE); location.reload(); });
    }
    await loadScript("app.js");
  }

  if (isLocal) {
    try { await loadScript("data.js"); if (window.SEED) return start(null, false); } catch {}
  }

  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (u) => btoa(String.fromCharCode(...u));
  const msg = $("#lockMsg");

  let blob;
  try {
    const r = await fetch("data.enc.json", { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    blob = await r.json();
  } catch {
    $("#lock").hidden = false;
    msg.textContent = "Couldn't load the encrypted data (data.enc.json).";
    $("#lockForm").hidden = true;
    return;
  }

  async function derive(pw) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: b64(blob.salt), iterations: blob.iter }, k, 512);
    return new Uint8Array(bits);
  }
  async function decrypt(bits) {
    if (bits.length !== 64) return null;
    const iv = b64(blob.iv), ct = b64(blob.ct);
    const signed = new Uint8Array(iv.length + ct.length);
    signed.set(iv); signed.set(ct, iv.length);
    const mk = await crypto.subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("HMAC", mk, b64(blob.mac), signed))) return null;
    const ek = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-CBC", false, ["decrypt"]);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-CBC", iv }, ek, ct));
  }

  const saved = localStorage.getItem(KEYSTORE);
  if (saved) {
    try { const code = await decrypt(b64(saved)); if (code) return start(code, true); } catch {}
    localStorage.removeItem(KEYSTORE);
  }

  $("#lock").hidden = false;
  $("#lockPw").focus();
  $("#lockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#lockSubmit");
    btn.disabled = true; msg.textContent = "Unlocking…";
    try {
      const bits = await derive($("#lockPw").value);
      const code = await decrypt(bits);
      if (!code) { msg.textContent = "Wrong password."; $("#lockPw").select(); return; }
      if ($("#lockRemember").checked) localStorage.setItem(KEYSTORE, toB64(bits));
      $("#lockPw").value = "";
      await start(code, true);
    } catch {
      msg.textContent = "Something went wrong while unlocking.";
    } finally {
      btn.disabled = false;
    }
  });
})();
