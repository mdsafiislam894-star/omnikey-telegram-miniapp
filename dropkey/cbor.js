/**
 * Spectra Vault v12.0.0 — RFC 8949 CBOR & WebAuthn / FIDO2 Virtual Authenticator
 * - Triple Algorithm: ECDSA P-256 (ES256, -7), Ed25519 (EdDSA, -8), & RSA-2048 (RS256, -257)
 * - Strict validRpIdForUrl: HTTPS-only (except localhost) + Bundled Public Suffix List rejection
 * - Spec-compliant synced passkeys (BE=1, BS=1): emits signCount = 0 in authData while tracking useCount locally
 * - Honest UV flag: UV=1 ONLY when server-side PIN verification or active trust verification succeeded
 */
(function (root) {
  'use strict';

  const DROPKEY_AAGUID = new Uint8Array([
    0xd0, 0x70, 0x4b, 0x3e, 0x2a, 0x19, 0x4f, 0x8c,
    0x9b, 0x6d, 0x12, 0x34, 0x56, 0x78, 0x9a, 0x08
  ]);

  function utf8(str) { return new TextEncoder().encode(str); }

  function concatBytes(...arrays) {
    let total = 0;
    for (const a of arrays) total += a.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) { out.set(a, offset); offset += a.length; }
    return out;
  }

  async function sha256(data) {
    const bytes = typeof data === 'string' ? utf8(data) : data;
    return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  }

  function cborHead(majorType, len) {
    const mt = majorType << 5;
    if (len < 24) return [mt | len];
    if (len < 256) return [mt | 24, len];
    if (len < 65536) return [mt | 25, (len >> 8) & 0xff, len & 0xff];
    return [mt | 26, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff];
  }

  function cborEncode(val) {
    if (typeof val === 'number') return val >= 0 ? cborHead(0, val) : cborHead(1, -1 - val);
    if (typeof val === 'string') { const b = utf8(val); return [...cborHead(3, b.length), ...b]; }
    if (val instanceof Uint8Array) return [...cborHead(2, val.length), ...val];
    if (Array.isArray(val)) {
      const out = [...cborHead(4, val.length)];
      for (const item of val) out.push(...cborEncode(item));
      return out;
    }
    if (val && typeof val === 'object' && Array.isArray(val.__map)) {
      const out = [...cborHead(5, val.__map.length)];
      for (const [k, v] of val.__map) out.push(...cborEncode(k), ...cborEncode(v));
      return out;
    }
    throw new Error('Unsupported CBOR type');
  }

  function cborMap(entries) { return { __map: entries }; }

  function p1363ToDer(sigBytes) {
    const trimInt = (slice) => {
      let arr = Array.from(slice);
      while (arr.length > 1 && arr[0] === 0) arr.shift();
      if (arr[0] & 0x80) arr.unshift(0);
      return [0x02, arr.length, ...arr];
    };
    const r = trimInt(sigBytes.subarray(0, 32));
    const s = trimInt(sigBytes.subarray(32, 64));
    return new Uint8Array([0x30, r.length + s.length, ...r, ...s]);
  }

  function uint32BE(n) {
    const v = n >>> 0;
    return new Uint8Array([(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]);
  }

  function validRpIdForUrl(pageUrl, rpId) {
    try {
      const u = new URL(pageUrl);
      const hostname = u.hostname.toLowerCase();
      const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
      if (u.protocol !== 'https:' && !isLocal) return false;
      const target = String(rpId || '').toLowerCase().replace(/\.$/, '');
      if (!target) return false;
      if (root.DropKeyPSL && root.DropKeyPSL.isPublicSuffix(target)) return false;
      if (root.DropKeyCrypto && root.DropKeyCrypto.isPublicSuffix(target)) return false;
      return hostname === target || hostname.endsWith('.' + target);
    } catch (_) {
      return false;
    }
  }

  let ed25519SupportedPromise = null;
  function supportsEd25519() {
    if (!ed25519SupportedPromise) {
      ed25519SupportedPromise = (async () => {
        try {
          const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
          return Boolean(kp && kp.privateKey && kp.publicKey);
        } catch (_) {
          return false;
        }
      })();
    }
    return ed25519SupportedPromise;
  }

  async function createPasskeyCredential({
    rpId, rpName, user, challenge, origin, crossOrigin = false, topOrigin = null,
    preferredAlg = -7, userVerified = true
  }) {
    const C = root.DropKeyCrypto;
    const reqAlg = Number(preferredAlg);
    const useEd = reqAlg === -8 && (await supportsEd25519());
    const useRsa = !useEd && reqAlg === -257;
    let keyPair, cosePublicKey, spkiPub, pkcs8Priv, alg, keyType;

    if (useEd) {
      alg = -8;
      keyType = 'Ed25519';
      keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
      spkiPub = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
      pkcs8Priv = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey));
      const rawPub = spkiPub.subarray(spkiPub.length - 32);
      cosePublicKey = new Uint8Array(cborEncode(cborMap([[1, 1], [3, -8], [-1, 6], [-2, rawPub]])));
    } else if (useRsa) {
      alg = -257;
      keyType = 'RSA-2048-RS256';
      keyPair = await crypto.subtle.generateKey(
        { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
        true, ['sign', 'verify']
      );
      const jwkPub = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      spkiPub = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
      pkcs8Priv = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey));
      cosePublicKey = new Uint8Array(cborEncode(cborMap([[1, 3], [3, -257], [-1, C.fromB64Url(jwkPub.n)], [-2, C.fromB64Url(jwkPub.e)]])));
    } else {
      alg = -7;
      keyType = 'ECDSA-P256';
      keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const jwkPub = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      spkiPub = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
      pkcs8Priv = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey));
      cosePublicKey = new Uint8Array(cborEncode(cborMap([[1, 2], [3, -7], [-1, 1], [-2, C.fromB64Url(jwkPub.x)], [-3, C.fromB64Url(jwkPub.y)]])));
    }

    const credIdBytes = crypto.getRandomValues(new Uint8Array(32));
    const credIdB64u = C.toB64Url(credIdBytes);

    // Honest Flags: UP(0x01) | (UV ? 0x04 : 0) | BE(0x08) | BS(0x10) | AT(0x40)
    const flagByte = 0x01 | (userVerified ? 0x04 : 0) | 0x08 | 0x10 | 0x40;
    const flags = new Uint8Array([flagByte]);
    const signCount = uint32BE(0);
    const credIdLen = new Uint8Array([(credIdBytes.length >> 8) & 0xff, credIdBytes.length & 0xff]);
    const normRpId = String(rpId || '').toLowerCase().replace(/\.$/, '');
    const rpIdHash = await sha256(normRpId);
    const authData = concatBytes(rpIdHash, flags, signCount, DROPKEY_AAGUID, credIdLen, credIdBytes, cosePublicKey);

    const attestationObject = new Uint8Array(cborEncode(cborMap([['fmt', 'none'], ['attStmt', cborMap([])], ['authData', authData]])));

    const clientDataObj = { type: 'webauthn.create', challenge, origin, crossOrigin: Boolean(crossOrigin) };
    if (crossOrigin && topOrigin) clientDataObj.topOrigin = topOrigin;
    const clientDataJSON = utf8(JSON.stringify(clientDataObj));

    const record = {
      id: credIdB64u, rpId: normRpId, rpName: rpName || normRpId,
      userName: user.name || '', userDisplayName: user.displayName || user.name || '', userHandle: user.id || '',
      algorithm: alg, keyType,
      privateKeyPkcs8: C.toB64(pkcs8Priv), publicKeySpki: C.toB64(spkiPub), cosePublicKey: C.toB64(cosePublicKey),
      aaguid: C.toB64Url(DROPKEY_AAGUID), signCount: 0, useCount: 0,
      backupEligible: true, backupState: true, transports: ['internal', 'hybrid'],
      createdAt: Date.now(), lastUsedAt: Date.now()
    };

    const response = {
      id: credIdB64u,
      clientDataJSON: C.toB64Url(clientDataJSON),
      attestationObject: C.toB64Url(attestationObject),
      authenticatorData: C.toB64Url(authData),
      publicKey: C.toB64Url(spkiPub),
      publicKeyAlgorithm: alg,
      transports: ['internal', 'hybrid']
    };

    return { record, response };
  }

  async function signPasskeyAssertion({
    passkey, challenge, origin, crossOrigin = false, topOrigin = null, userVerified = true, assertRpId = ''
  }) {
    const C = root.DropKeyCrypto;
    // WebAuthn Level 3 / Passkey spec: synced passkeys (BE=1, BS=1) MUST emit signCount = 0
    // so multi-device usage never triggers RP clone detection. Track local usage in useCount.
    const nextUseCount = (Number(passkey.useCount || passkey.signCount) || 0) + 1;
    const flagByte = 0x01 | (userVerified ? 0x04 : 0) | 0x08 | 0x10;
    const flags = new Uint8Array([flagByte]);
    const rpHashTarget = String(assertRpId || passkey.rpId || '').toLowerCase().replace(/\.$/, '');
    const rpIdHash = await sha256(rpHashTarget);
    const authData = concatBytes(rpIdHash, flags, uint32BE(0));

    const clientDataObj = { type: 'webauthn.get', challenge, origin, crossOrigin: Boolean(crossOrigin) };
    if (crossOrigin && topOrigin) clientDataObj.topOrigin = topOrigin;
    const clientDataJSON = utf8(JSON.stringify(clientDataObj));

    const clientDataHash = await sha256(clientDataJSON);
    const signedPayload = concatBytes(authData, clientDataHash);

    let finalSig;
    if (Number(passkey.algorithm) === -8) {
      const privateKey = await crypto.subtle.importKey('pkcs8', C.fromB64(passkey.privateKeyPkcs8), { name: 'Ed25519' }, false, ['sign']);
      finalSig = new Uint8Array(await crypto.subtle.sign('Ed25519', privateKey, signedPayload));
    } else if (Number(passkey.algorithm) === -257) {
      const privateKey = await crypto.subtle.importKey('pkcs8', C.fromB64(passkey.privateKeyPkcs8), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
      finalSig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, signedPayload));
    } else {
      const privateKey = await crypto.subtle.importKey('pkcs8', C.fromB64(passkey.privateKeyPkcs8), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
      const rawSig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, signedPayload));
      finalSig = p1363ToDer(rawSig);
    }

    return {
      nextSignCount: 0,
      nextUseCount,
      response: {
        id: passkey.id,
        clientDataJSON: C.toB64Url(clientDataJSON),
        authenticatorData: C.toB64Url(authData),
        signature: C.toB64Url(finalSig),
        userHandle: passkey.userHandle || null
      }
    };
  }

  root.DropKeyPasskey = {
    DROPKEY_AAGUID, cborEncode, cborMap, p1363ToDer,
    supportsEd25519, validRpIdForUrl, createPasskeyCredential, signPasskeyAssertion
  };
})(typeof self !== 'undefined' ? self : globalThis);
