/**
 * DropKey Pro v9.0.0 — MAIN World WebAuthn / FIDO2 Passkey Interceptor
 * - Fast 1.2s ACK handshake: if extension was reloaded on an open tab, falls back to native OS in 1.2s (never hangs 120s!)
 * - Honest platform/conditional availability check (only advertises true when signed in & enabled)
 * - Cleanly aborts superseded conditional get() requests & respects authenticatorAttachment
 */
(function () {
  'use strict';

  if (window.__dropkeyPasskeyHooked || !navigator.credentials) return;
  window.__dropkeyPasskeyHooked = true;

  const creds = navigator.credentials;
  const origCreate = creds.create.bind(creds);
  const origGet = creds.get.bind(creds);

  const pending = new Map();
  let reqSeq = 0;
  let activeConditional = null;

  function toB64Url(bufLike) {
    if (typeof bufLike === 'string') return bufLike;
    const arr =
      bufLike instanceof ArrayBuffer
        ? new Uint8Array(bufLike)
        : ArrayBuffer.isView(bufLike)
        ? new Uint8Array(bufLike.buffer, bufLike.byteOffset, bufLike.byteLength)
        : new Uint8Array(bufLike || []);
    let bin = '';
    for (let i = 0; i < arr.length; i += 8192) {
      bin += String.fromCharCode(...arr.subarray(i, i + 8192));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64Url(str) {
    const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = '='.repeat((4 - (norm.length % 4)) % 4);
    const bin = atob(norm + pad);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr.buffer;
  }

  function buildCredentialObject(id, responseObj, isCreation, alg = -7, attachment = 'platform') {
    try {
      if (isCreation && typeof AuthenticatorAttestationResponse !== 'undefined') {
        Object.setPrototypeOf(responseObj, AuthenticatorAttestationResponse.prototype);
      } else if (!isCreation && typeof AuthenticatorAssertionResponse !== 'undefined') {
        Object.setPrototypeOf(responseObj, AuthenticatorAssertionResponse.prototype);
      }
    } catch (_) {}

    const cred = {
      id,
      rawId: fromB64Url(id),
      type: 'public-key',
      authenticatorAttachment: attachment,
      response: responseObj,
      getClientExtensionResults: () => ({ credProps: { rk: true } }),
      toJSON() {
        const respJson = {};
        if (responseObj.clientDataJSON) respJson.clientDataJSON = toB64Url(responseObj.clientDataJSON);
        if (isCreation) {
          respJson.attestationObject = toB64Url(responseObj.attestationObject);
          respJson.authenticatorData = toB64Url(responseObj.getAuthenticatorData());
          respJson.publicKey = toB64Url(responseObj.getPublicKey());
          respJson.publicKeyAlgorithm = alg;
          respJson.transports = ['internal', 'hybrid'];
        } else {
          respJson.authenticatorData = toB64Url(responseObj.authenticatorData);
          respJson.signature = toB64Url(responseObj.signature);
          if (responseObj.userHandle) respJson.userHandle = toB64Url(responseObj.userHandle);
        }
        return {
          id, rawId: id, type: 'public-key', authenticatorAttachment: attachment,
          clientExtensionResults: { credProps: { rk: true } }, response: respJson
        };
      }
    };
    try {
      if (typeof PublicKeyCredential !== 'undefined') {
        Object.setPrototypeOf(cred, PublicKeyCredential.prototype);
      }
    } catch (_) {}
    return cred;
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data) return;

    // Bridge alive ACK — cancels the 1.2s stale-hook timeout!
    if (ev.data.__dkAck === true) {
      const entry = pending.get(ev.data.reqId);
      if (entry && entry.ackTimer) {
        clearTimeout(entry.ackTimer);
        entry.ackTimer = null;
      }
      return;
    }

    if (ev.data.__dkResp === true) {
      const entry = pending.get(ev.data.reqId);
      if (entry) {
        pending.delete(ev.data.reqId);
        entry.finish(ev.data);
      }
      return;
    }

    if (ev.data.__dkConditionalResolve === true && activeConditional && ev.data.response) {
      const r = ev.data.response;
      const responseObj = {
        clientDataJSON: fromB64Url(r.clientDataJSON),
        authenticatorData: fromB64Url(r.authenticatorData),
        signature: fromB64Url(r.signature),
        userHandle: r.userHandle ? fromB64Url(r.userHandle) : null
      };
      const cred = buildCredentialObject(r.id, responseObj, false);
      const { resolve } = activeConditional;
      activeConditional = null;
      resolve(cred);
    }
  });

  function askBridge(action, payload, signal, maxWaitMs = 120000, ackTimeoutMs = 1200) {
    return new Promise((resolve) => {
      const reqId = ++reqSeq;
      let done = false;
      const entry = { ackTimer: null, finish: null };
      const finish = (res) => {
        if (done) return;
        done = true;
        clearTimeout(maxTimer);
        if (entry.ackTimer) clearTimeout(entry.ackTimer);
        pending.delete(reqId);
        resolve(res);
      };
      entry.finish = finish;
      const maxTimer = setTimeout(() => finish({ ok: false, fallback: true }), maxWaitMs);
      // Fast 1.2s ACK guard: if content script is dead/unloaded, fallback immediately!
      entry.ackTimer = setTimeout(() => finish({ ok: false, fallback: true, stale: true }), ackTimeoutMs);
      pending.set(reqId, entry);

      if (signal) {
        if (signal.aborted) return finish({ ok: false, aborted: true });
        signal.addEventListener('abort', () => {
          window.postMessage({ __dkReq: true, reqId, action: 'pk_abort', payload: {} }, '*');
          finish({ ok: false, aborted: true });
        }, { once: true });
      }

      window.postMessage({ __dkReq: true, reqId, action, payload }, '*');
    });
  }

  async function isDropKeyPasskeyActive(requireUv = false) {
    try {
      const res = await askBridge('pk_status', {}, null, 500, 350);
      if (!res || !res.ok || !res.enabled) return false;
      return requireUv ? Boolean(res.pinRequired) : true;
    } catch (_) {
      return false;
    }
  }

  if (typeof PublicKeyCredential !== 'undefined') {
    const origUVPA = PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable;
    if (typeof origUVPA === 'function') {
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async function () {
        let native = false;
        try { native = await origUVPA.call(PublicKeyCredential); } catch (_) {}
        if (native) return true;
        return isDropKeyPasskeyActive(true);
      };
    }
    const origCMA = PublicKeyCredential.isConditionalMediationAvailable;
    if (typeof origCMA === 'function') {
      PublicKeyCredential.isConditionalMediationAvailable = async function () {
        let native = false;
        try { native = await origCMA.call(PublicKeyCredential); } catch (_) {}
        if (native) return true;
        return isDropKeyPasskeyActive();
      };
    }
  }

  creds.create = async function (options) {
    const pk = options && options.publicKey;
    if (!pk) return origCreate.apply(creds, arguments);

    try {
      const algs = (pk.pubKeyCredParams || []).map(p => p.alg);
      let preferredAlg = -7;
      if (algs.length) {
        if (algs.includes(-7)) preferredAlg = -7;
        else if (algs.includes(-257)) preferredAlg = -257;
        else return origCreate.apply(creds, arguments);
      }

      const attachment = (pk.authenticatorSelection && pk.authenticatorSelection.authenticatorAttachment) || 'platform';

      const res = await askBridge('pk_create', {
        rpId: (pk.rp && pk.rp.id) || location.hostname,
        rpName: (pk.rp && pk.rp.name) || document.title || location.hostname,
        user: {
          id: toB64Url(pk.user.id),
          name: pk.user.name || '',
          displayName: pk.user.displayName || pk.user.name || ''
        },
        challenge: toB64Url(pk.challenge),
        exclude: (pk.excludeCredentials || []).map(c => toB64Url(c.id)),
        preferredAlg
      }, options.signal);

      if (res && res.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
      if (res && res.excluded) throw new DOMException('The authenticator was previously registered.', 'InvalidStateError');
      if (!res || !res.ok || !res.response) return origCreate.apply(creds, arguments);

      const r = res.response;
      const responseObj = {
        clientDataJSON: fromB64Url(r.clientDataJSON),
        attestationObject: fromB64Url(r.attestationObject),
        getTransports: () => r.transports || ['internal', 'hybrid'],
        getPublicKey: () => fromB64Url(r.publicKey),
        getPublicKeyAlgorithm: () => r.publicKeyAlgorithm || preferredAlg,
        getAuthenticatorData: () => fromB64Url(r.authenticatorData)
      };

      return buildCredentialObject(r.id, responseObj, true, r.publicKeyAlgorithm || preferredAlg, attachment);
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.name === 'InvalidStateError')) throw err;
      return origCreate.apply(creds, arguments);
    }
  };

  creds.get = async function (options) {
    const pk = options && options.publicKey;
    if (!pk) return origGet.apply(creds, arguments);

    const payload = {
      rpId: pk.rpId || location.hostname,
      challenge: toB64Url(pk.challenge),
      allow: (pk.allowCredentials || []).map(c => toB64Url(c.id))
    };

    if (options.mediation === 'conditional') {
      // Cleanly abort any prior superseded conditional request so no Promise leaks!
      if (activeConditional) {
        const prev = activeConditional;
        activeConditional = null;
        try { prev.reject(new DOMException('Superseded by newer conditional request.', 'AbortError')); } catch (_) {}
      }

      return new Promise((resolve, reject) => {
        activeConditional = { resolve, reject, payload };
        window.postMessage({ __dkConditionalReady: true, payload }, '*');

        origGet.apply(creds, arguments).then((nativeCred) => {
          if (activeConditional && activeConditional.resolve === resolve) {
            activeConditional = null;
            resolve(nativeCred);
          }
        }).catch((err) => {
          if (activeConditional && activeConditional.resolve === resolve && options.signal && options.signal.aborted) {
            activeConditional = null;
            reject(err);
          }
        });

        if (options.signal) {
          options.signal.addEventListener('abort', () => {
            if (activeConditional && activeConditional.resolve === resolve) {
              activeConditional = null;
              window.postMessage({ __dkConditionalClear: true }, '*');
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            }
          }, { once: true });
        }
      });
    }

    try {
      const res = await askBridge('pk_get', payload, options.signal);
      if (res && res.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
      if (!res || !res.ok || !res.response) return origGet.apply(creds, arguments);

      const r = res.response;
      const responseObj = {
        clientDataJSON: fromB64Url(r.clientDataJSON),
        authenticatorData: fromB64Url(r.authenticatorData),
        signature: fromB64Url(r.signature),
        userHandle: r.userHandle ? fromB64Url(r.userHandle) : null
      };

      return buildCredentialObject(r.id, responseObj, false);
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      return origGet.apply(creds, arguments);
    }
  };

  // Also patch CredentialsContainer.prototype so pages caching prototype methods still route through DropKey Pro
  try {
    if (typeof CredentialsContainer !== 'undefined' && CredentialsContainer.prototype) {
      CredentialsContainer.prototype.create = creds.create;
      CredentialsContainer.prototype.get = creds.get;
    }
  } catch (_) {}
})();