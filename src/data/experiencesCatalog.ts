export type ExperienceCatalogId =
  | 'nganya'
  | 'roadtrips'
  | 'weddings'
  | 'safari'
  | 'coaster'
  | 'private';

export interface ExperienceOptionChoice {
  id: string;
  label: string;
  summary: string;
}

export interface ExperienceCatalogEntry {
  id: ExperienceCatalogId;
  title: string;
  defaultLocation: string;
  tag: string;
  description: string;
  highlights: string[];
  packageOptions: ExperienceOptionChoice[];
  durationChoices: string[];
  defaultGuests: number;
  locationLabel: string;
  locationPlaceholder: string;
  notesPlaceholder: string;
}

export const EXPERIENCE_CATALOG: ExperienceCatalogEntry[] = [
  {
    id: 'nganya',
    title: 'Nganya Experience',
    defaultLocation: 'Nairobi City & Street Culture',
    tag: 'Culture & Vibe',
    description:
      "Ride Nairobi's most iconic matatus with curated sound, lighting, and local street culture.",
    highlights: [
      'Custom sound system & ambient LED lighting',
      'Curated Nairobi photo & street culture stops',
      'Dedicated host, driver & flexible route timing',
    ],
    packageOptions: [
      {
        id: 'night-cruise',
        label: 'Night Vibe Cruise',
        summary: 'Evening Nairobi circuit with full audio, lighting & stops.',
      },
      {
        id: 'city-culture',
        label: 'Daytime Street Culture Tour',
        summary: 'Guided matatu art, CBD landmarks & local food spots.',
      },
      {
        id: 'private-party',
        label: 'Private Celebration Charter',
        summary: 'Exclusive nganya hire for birthdays, shoots & group nights.',
      },
    ],
    durationChoices: ['3 Hours', 'Half Day (5 Hrs)', 'Full Evening', 'Custom Schedule'],
    defaultGuests: 12,
    locationLabel: 'Pickup Area & Preferred Route',
    locationPlaceholder: 'e.g. Westlands pickup -> CBD -> Kilimani',
    notesPlaceholder: 'Share preferred music vibe, photo stops, or pickup time...',
  },
  {
    id: 'roadtrips',
    title: 'Road Trips & Adventures',
    defaultLocation: 'Rift Valley & Scenic Escapes',
    tag: 'Adventure',
    description:
      'Weekend escapes and custom overland itineraries across lakes, highlands, and coastlines.',
    highlights: [
      'Flexible departure dates tailored to your crew',
      'Experienced road captain & scenic photography stops',
      'Optional camping, lodge, or day-trip planning',
    ],
    packageOptions: [
      {
        id: 'scenic-day',
        label: 'Scenic Day Escape',
        summary: 'Same-day round trip to Naivasha, Magadi, Nanyuki, or Aberdares.',
      },
      {
        id: 'weekend-escape',
        label: 'Weekend Getaway',
        summary: '2–3 day road trip with transfers and activity coordination.',
      },
      {
        id: 'custom-overland',
        label: 'Multi-Stop Custom Route',
        summary: 'Bespoke cross-county itinerary built around your group.',
      },
    ],
    durationChoices: ['1 Day Return', '2 Days / 1 Night', '3 Days / 2 Nights', '4+ Days'],
    defaultGuests: 6,
    locationLabel: 'Starting Point & Destination',
    locationPlaceholder: 'e.g. Nairobi -> Lake Naivasha & Hell’s Gate',
    notesPlaceholder: 'Tell us your dream stops, accommodation style, or departure time...',
  },
  {
    id: 'weddings',
    title: 'Weddings & Ruracio Transport',
    defaultLocation: 'Nairobi & Countrywide',
    tag: 'Special Events',
    description:
      'Coordinated, punctual, and stylish fleet transport for weddings, ruracios, and family convoys.',
    highlights: [
      'Spotless vehicles inspected prior to ceremony morning',
      'Uniformed chauffeurs & punctual convoy coordination',
      'Countrywide coverage for upcountry ruracios',
    ],
    packageOptions: [
      {
        id: 'guest-shuttle',
        label: 'Guest & Family Fleet',
        summary: 'Comfortable 22–33 seater coasters & vans for family convoys.',
      },
      {
        id: 'bridal-executive',
        label: 'Bridal & VIP Vehicles',
        summary: 'Executive SUVs & luxury cars for the couple and bridal party.',
      },
      {
        id: 'full-convoy',
        label: 'Full Wedding Convoy',
        summary: 'Combined bridal fleet plus guest shuttles across venues.',
      },
    ],
    durationChoices: ['Single Day Ceremony', 'Full Weekend (Ruracio)', 'Multi-Day Countrywide'],
    defaultGuests: 28,
    locationLabel: 'Pickup & Ceremony Venue',
    locationPlaceholder: 'e.g. Kiambu pickup -> Karen Venue / Upcountry',
    notesPlaceholder: 'Number of vehicles needed, ribbon theme, or schedule...',
  },
  {
    id: 'safari',
    title: 'Safari Tours',
    defaultLocation: 'Maasai Mara & Amboseli',
    tag: 'Wildlife',
    description:
      'Guided wildlife expeditions and private game drives across Kenya’s premier national parks.',
    highlights: [
      '4x4 pop-up roof safari cruisers & tour vans',
      'Certified Kenya wildlife driver-guides',
      'Park entry & camp/lodge transfer coordination',
    ],
    packageOptions: [
      {
        id: 'day-game-drive',
        label: 'Day Park Excursion',
        summary: 'Nairobi National Park, Amboseli, or Lake Nakuru day safari.',
      },
      {
        id: 'classic-safari',
        label: 'Mid-Range Lodge Safari',
        summary: 'Full-board lodge/tented camp stay with daily game drives.',
      },
      {
        id: 'luxury-expedition',
        label: 'Private Luxury 4x4 Safari',
        summary: 'Dedicated Land Cruiser, private guide & curated luxury camps.',
      },
    ],
    durationChoices: ['Day Trip', '2 Days / 1 Night', '3 Days / 2 Nights', '5+ Days'],
    defaultGuests: 4,
    locationLabel: 'Target Park & Pickup Point',
    locationPlaceholder: 'e.g. Maasai Mara (pickup from Nairobi / JKIA)',
    notesPlaceholder: 'Preferred parks, resident/non-resident rates, or camp tier...',
  },
  {
    id: 'coaster',
    title: 'Coaster & Group Hire',
    defaultLocation: 'Kenya Nationwide Charter',
    tag: 'Group Hire',
    description:
      'Reliable private coach and coaster charters for corporates, schools, churches, and retreats.',
    highlights: [
      '22 to 33-seater coasters with PA & AC options',
      'Licensed PSV compliance & seasoned highway drivers',
      'Door-to-door pickup anywhere in Kenya',
    ],
    packageOptions: [
      {
        id: 'corporate-retreat',
        label: 'Corporate / Team Building',
        summary: 'Punctual group transfers for offsites, conferences & retreats.',
      },
      {
        id: 'school-church',
        label: 'School, Campus & Church Charter',
        summary: 'Safe, compliant group travel for academic and fellowship trips.',
      },
      {
        id: 'multi-coach',
        label: 'Large Group (Multiple Coaches)',
        summary: 'Coordinated multi-vehicle dispatch for 40+ passengers.',
      },
    ],
    durationChoices: ['Single Day Return', '2 Days', '3 Days', '4+ Days Charter'],
    defaultGuests: 28,
    locationLabel: 'Pickup & Drop-Off Destination',
    locationPlaceholder: 'e.g. Nairobi CBD -> Elementaita / Mombasa',
    notesPlaceholder: 'Specify luggage space, PA mic, or multiple pickup points...',
  },
  {
    id: 'private',
    title: 'Private Car Hire',
    defaultLocation: 'Nairobi & Executive Travel',
    tag: 'Executive',
    description:
      'Discreet executive vehicles and professional chauffeurs for airport transfers, meetings, and family travel.',
    highlights: [
      'Flight-tracked JKIA & Wilson airport meet-and-greet',
      'Executive sedans, Prado TX/V8 & 7-seater vans',
      'Chauffeur-driven hourly, daily, or upcountry hire',
    ],
    packageOptions: [
      {
        id: 'airport-transfer',
        label: 'Airport Transfer (JKIA / Wilson)',
        summary: 'On-time pickup or drop-off with flight monitoring.',
      },
      {
        id: 'chauffeur-day',
        label: 'Chauffeur Daily Hire',
        summary: 'Dedicated executive vehicle and driver for Nairobi errands.',
      },
      {
        id: 'luxury-suv',
        label: 'Executive SUV / Upcountry Hire',
        summary: 'Prado or luxury 4x4 with chauffeur for regional travel.',
      },
    ],
    durationChoices: ['One-Way Transfer', 'Full Day (10 Hrs)', 'Weekend', 'Multi-Day'],
    defaultGuests: 2,
    locationLabel: 'Pickup & Drop-Off Address',
    locationPlaceholder: 'e.g. JKIA Terminal 1A -> Gigiri / Karen',
    notesPlaceholder: 'Flight number, preferred vehicle model, or child seat request...',
  },
];

export function findExperienceCatalogEntry(
  idOrTitle?: string | null
): ExperienceCatalogEntry {
  const clean = (idOrTitle || '').trim().toLowerCase();
  if (!clean) return EXPERIENCE_CATALOG[0];
  return (
    EXPERIENCE_CATALOG.find(
      (entry) =>
        entry.id.toLowerCase() === clean ||
        entry.title.toLowerCase() === clean
    ) || EXPERIENCE_CATALOG[0]
  );
}
