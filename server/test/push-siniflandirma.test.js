// Gönderim hatası sınıflandırması (Paket F son inceleme)
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifySendError } = require('../src/push');

test('classifySendError: HTTP durumu varsa durumu döner; ağ hataları kalıcı değil; anahtar hataları silinir', () => {
  assert.equal(classifySendError({ statusCode: 410 }), 'status');
  assert.equal(classifySendError({ statusCode: 500 }), 'status');
  for (const code of ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ESOCKETTIMEDOUT']) assert.equal(classifySendError({ code, message: 'x' }), 'network', code);
  assert.equal(classifySendError({ message: 'Request timed out' }), 'network');
  assert.equal(classifySendError({ name: 'AbortError', message: 'The operation was aborted' }), 'network');
  assert.equal(classifySendError({ message: 'The subscription p256dh value should be 65 bytes long' }), 'invalid');
  assert.equal(classifySendError(new Error('Subscription keys.auth is invalid')), 'invalid');
  for (const code of ['CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'EPROTO', 'ERR_TLS_CERT_ALTNAME_INVALID', 'ENETDOWN', 'EADDRNOTAVAIL', 'EMFILE', 'ENOBUFS']) assert.equal(classifySendError({ code, message: 'x' }), 'network', code);
  assert.equal(classifySendError(new Error('Proxy connection ended before receiving CONNECT response')), 'network');
  assert.equal(classifySendError(new Error('Vapid subject is not a valid URL. mailto:x')), 'network');
  assert.equal(classifySendError(new Error('Vapid public key must be 65 bytes; subscription endpoint')), 'network');
  assert.equal(classifySendError(new Error('Something unknown')), 'network');
  assert.equal(classifySendError(null), 'network');
});
