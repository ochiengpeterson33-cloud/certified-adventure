import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeSocialUrl,
  buildWhatsAppHref,
  parseSocialLinksConfig,
  parseSocialVisibility,
  DEFAULT_SOCIAL_VISIBILITY,
} from '../src/lib/socialLinks.ts';

describe('Admin Social Media Links & URL Sanitization', () => {
  it('accepts valid http/https social URLs and normalizes bare domains', () => {
    assert.equal(sanitizeSocialUrl('https://x.com/certified'), 'https://x.com/certified');
    assert.equal(
      sanitizeSocialUrl('  http://instagram.com/certifiedadventures  '),
      'http://instagram.com/certifiedadventures'
    );
    assert.equal(sanitizeSocialUrl('x.com/certified'), 'https://x.com/certified');
    assert.equal(
      sanitizeSocialUrl('www.youtube.com/@certifiedadventures'),
      'https://www.youtube.com/@certifiedadventures'
    );
  });

  it('strictly rejects javascript:, data:, vbscript:, file:, and invalid inputs', () => {
    assert.equal(sanitizeSocialUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSocialUrl('  JaVaScRiPt:alert(1) '), null);
    assert.equal(sanitizeSocialUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeSocialUrl('vbscript:msgbox(1)'), null);
    assert.equal(sanitizeSocialUrl('file:///etc/passwd'), null);
    assert.equal(sanitizeSocialUrl('//evil.example/path'), null);
    assert.equal(sanitizeSocialUrl('not-a-domain'), null);
    assert.equal(sanitizeSocialUrl(''), null);
    assert.equal(sanitizeSocialUrl(null), null);
  });

  it('converts phone numbers and wa.me URLs safely for Messages/WhatsApp links', () => {
    assert.equal(buildWhatsAppHref('+254 707630535'), 'https://wa.me/254707630535');
    assert.equal(buildWhatsAppHref('https://wa.me/254707630535'), 'https://wa.me/254707630535');
    assert.equal(buildWhatsAppHref('wa.me/254707630535'), 'https://wa.me/254707630535');
    assert.equal(buildWhatsAppHref('javascript:alert(1)'), null);
    assert.equal(buildWhatsAppHref('123'), null);
  });

  it('parses both website-social-links JSON and legacy website_settings fields safely', () => {
    const parsedJson = parseSocialLinksConfig(
      JSON.stringify({
        twitter_url: 'https://x.com/certified',
        instagram_url: 'https://instagram.com/certified',
        tiktok_url: 'https://tiktok.com/@certified',
        youtube_url: 'https://youtube.com/@certified',
        whatsapp_url: 'https://wa.me/254707630535',
      })
    );
    assert.equal(parsedJson.twitter_url, 'https://x.com/certified');
    assert.equal(parsedJson.instagram_url, 'https://instagram.com/certified');
    assert.equal(parsedJson.tiktok_url, 'https://tiktok.com/@certified');
    assert.equal(parsedJson.youtube_url, 'https://youtube.com/@certified');
    assert.equal(parsedJson.whatsapp_url, 'https://wa.me/254707630535');

    const parsedLegacy = parseSocialLinksConfig({
      tiktok: 'https://tiktok.com/@legacy',
      instagram: 'https://instagram.com/legacy',
      youtube: 'https://youtube.com/legacy',
      phone: '+254700000000',
    });
    assert.equal(parsedLegacy.tiktok_url, 'https://tiktok.com/@legacy');
    assert.equal(parsedLegacy.instagram_url, 'https://instagram.com/legacy');
    assert.equal(parsedLegacy.youtube_url, 'https://youtube.com/legacy');
    assert.equal(parsedLegacy.contact_phone, '+254700000000');

    const corrupted = parseSocialLinksConfig('{invalid json');
    assert.equal(corrupted.twitter_url, '');
    assert.equal(corrupted.tiktok_url, '');
    assert.deepEqual(corrupted.visible_socials, DEFAULT_SOCIAL_VISIBILITY);
  });

  it('parses per-platform homepage visibility flags safely and defaults unknown/invalid values to true', () => {
    const allTrue = parseSocialVisibility(undefined);
    assert.deepEqual(allTrue, {
      tiktok: true,
      instagram: true,
      twitter: true,
      youtube: true,
      whatsapp: true,
    });

    const partial = parseSocialVisibility({
      tiktok: true,
      instagram: false,
      twitter: false,
      youtube: 'false', // non-boolean ignored safely
    });
    assert.deepEqual(partial, {
      tiktok: true,
      instagram: false,
      twitter: false,
      youtube: true,
      whatsapp: true,
    });

    const fromConfig = parseSocialLinksConfig(
      JSON.stringify({
        tiktok_url: 'https://tiktok.com/@certified',
        visible_socials: {
          tiktok: true,
          instagram: false,
          twitter: true,
          youtube: false,
          whatsapp: false,
        },
      })
    );
    assert.deepEqual(fromConfig.visible_socials, {
      tiktok: true,
      instagram: false,
      twitter: true,
      youtube: false,
      whatsapp: false,
    });
  });
});
