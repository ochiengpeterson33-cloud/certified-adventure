import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXPERIENCE_CATALOG,
  findExperienceCatalogEntry,
} from '../../src/data/experiencesCatalog.ts';

describe('Explore Our Experiences booking separation', () => {
  it('provides tailored catalog options and defaults for all 6 experiences', () => {
    const expectedIds = ['nganya', 'roadtrips', 'weddings', 'safari', 'coaster', 'private'];
    assert.deepEqual(
      EXPERIENCE_CATALOG.map((e) => e.id),
      expectedIds
    );

    for (const entry of EXPERIENCE_CATALOG) {
      assert.ok(entry.packageOptions.length >= 2, `${entry.id} should have package options`);
      assert.ok(entry.durationChoices.length >= 2, `${entry.id} should have duration choices`);
      assert.ok(entry.highlights.length >= 2, `${entry.id} should have highlights`);
      assert.equal(findExperienceCatalogEntry(entry.id).id, entry.id);
      assert.equal(findExperienceCatalogEntry(entry.title).id, entry.id);
    }
  });

  it('routes OurExperiences exclusively to ExperienceBookingModal rather than BookingModal event seats', () => {
    const ourExpSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/OurExperiences.tsx'),
      'utf8'
    );
    const expModalSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ExperienceBookingModal.tsx'),
      'utf8'
    );
    const publicSiteSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/PublicSite.tsx'),
      'utf8'
    );
    const dynamicPageSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/DynamicPage.tsx'),
      'utf8'
    );

    assert.match(ourExpSrc, /ExperienceBookingModal/);
    assert.match(ourExpSrc, /onOpenExperienceBooking/);
    assert.doesNotMatch(ourExpSrc, /onOpenBookingModal\?\.\(/);

    assert.doesNotMatch(expModalSrc, /BusSeatMap|Select Your Coach Seat|holdSeats/);
    assert.doesNotMatch(expModalSrc, /Choose Experience/);
    assert.match(expModalSrc, /Included with \{activeEntry\.title\}/);
    assert.match(expModalSrc, /resolveVerifiedBookingUser/);
    assert.match(expModalSrc, /event_id:\s*null/);

    assert.match(publicSiteSrc, /<OurExperiences[\s\S]*?onOpenExperienceBooking=\{handleOpenExperienceBooking\}/);
    assert.match(publicSiteSrc, /<UpcomingEvents[\s\S]*?onOpenBookingModal=\{handleOpenBookingModal\}/);
    assert.match(dynamicPageSrc, /onOpenExperienceBooking=\{handleOpenExperienceBooking\}/);
  });
});
