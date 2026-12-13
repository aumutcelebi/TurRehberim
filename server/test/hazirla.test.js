// uygulama/scripts/hazirla.js: iOS AppDelegate yaması (ekran kilitliyken ses)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { patchAppDelegate } = require('../../uygulama/scripts/hazirla.js');

const FIXTURE = fs.readFileSync(path.join(__dirname, 'fixtures', 'AppDelegate.swift'), 'utf8'); // Capacitor 8 varsayılanı
const MARK = '// TurRehberim: arka planda ses';

test('patchAppDelegate: Capacitor 8 varsayılan AppDelegate\'e ekler', () => {
  const r = patchAppDelegate(FIXTURE);
  assert.equal(r.changed, true);
  assert.equal(r.warning, undefined);
  assert.match(r.out, /^import UIKit\nimport AVFoundation\nimport Capacitor/m);
  assert.ok(r.out.includes(MARK));
  assert.ok(r.out.includes('try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)'));
  assert.ok(r.out.includes('try? AVAudioSession.sharedInstance().setActive(true)'));
  // yama didFinishLaunching gövdesinde, return true'dan önce
  const body = r.out.slice(r.out.indexOf('didFinishLaunchingWithOptions'));
  assert.ok(body.indexOf(MARK) < body.indexOf('return true'));
  assert.ok(body.indexOf('setActive(true)') < body.indexOf('return true'));
  // geri kalan içerik bozulmadı
  assert.ok(r.out.includes('func applicationDidBecomeActive'));
  assert.ok(r.out.includes('config.delegateClass = SceneDelegate.self'));
});

test('patchAppDelegate: ikinci çalıştırmada changed=false ve çıktı aynı', () => {
  const a = patchAppDelegate(FIXTURE);
  const b = patchAppDelegate(a.out);
  assert.equal(b.changed, false);
  assert.equal(b.out, a.out);
  assert.equal(a.out.split(MARK).length - 1, 1);
});

test('patchAppDelegate: didFinishLaunching yoksa değiştirmez ve warning döner', () => {
  const src = 'import UIKit\n\nclass AppDelegate: UIResponder {\n}\n';
  const r = patchAppDelegate(src);
  assert.equal(r.changed, false);
  assert.equal(r.out, src);
  assert.match(r.warning, /AppDelegate/);
});

test('patchAppDelegate: AVFoundation zaten import edilmişse ikinci import eklenmez', () => {
  const src = FIXTURE.replace('import UIKit\n', 'import UIKit\nimport AVFoundation\n');
  const r = patchAppDelegate(src);
  assert.equal(r.changed, true);
  assert.equal(r.out.match(/import AVFoundation/g).length, 1);
  assert.ok(r.out.includes(MARK));
});
