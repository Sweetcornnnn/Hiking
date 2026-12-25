export const PROJECT_OWNERS = [
  'Angel Lanorias',
  'Joy Dagohoy',
  'Renz Ibañez',
  'Carlos Conanan',
  'Jered Asuncion',
];

export type CreditLink = { kind: 'youtube' | 'facebook' | 'website'; label: string; url: string };

export type CreditItem = {
  name: string;
  org?: string;
  work: string;
  workLines?: 1 | 2;
  links: CreditLink[];
};

export type CreditSection = { title: string; items: CreditItem[] };

export const CREDITS_SECTIONS: CreditSection[] = [
  {
    title: 'App Credits',
    items: [
      {
        name: 'Neil Bagasa',
        work: 'Mountain and trail videos',
        links: [{ kind: 'youtube', label: 'YouTube channel', url: 'https://www.youtube.com/@neilbegasa' }],
      },
      {
        name: 'Jemly Lumaque',
        org: 'Peakseekers',
        work: 'Mountain information and itineraries',
        links: [{ kind: 'facebook', label: 'Peakseekers Facebook', url: 'https://www.facebook.com/Peakseekers02/' }],
      },
      {
        name: 'Denmark Espino',
        work: 'SAKA app logo',
        links: [{ kind: 'facebook', label: 'Facebook page', url: 'https://www.facebook.com/denm7rk' }],
      },
      {
        name: 'Bria',
        work: 'Mountain videos',
        links: [{ kind: 'youtube', label: 'YouTube channel', url: 'https://www.youtube.com/@briamotovlog' }],
      },
      {
        name: 'Johnson Sy',
        org: 'Facebook',
        work: 'Mount M golden-hour reel',
        workLines: 1,
        links: [{ kind: 'facebook', label: 'Watch reel', url: 'https://www.facebook.com/reel/1036214568930734' }],
      },
      {
        name: 'Zoren Iledan',
        org: 'Facebook',
        work: 'Mount M road-end adventure reel',
        workLines: 1,
        links: [{ kind: 'facebook', label: 'Watch reel', url: 'https://www.facebook.com/reel/1680483880748220' }],
      },
      {
        name: 'Riley',
        org: 'Riley.ph',
        work: 'Pandan Hills Travel Guide',
        links: [{ kind: 'website', label: 'Riley.ph', url: 'https://riley.ph' }],
      },
      {
        name: 'Pepin',
        org: 'Its My Panay',
        work: 'Feature post',
        links: [{ kind: 'website', label: 'Its My Panay', url: 'https://itsmypanay.blogspot.com' }],
      },
      {
        name: 'Carmie Dulguime',
        org: 'BeingKirei.com',
        work: 'Personal blog',
        links: [{ kind: 'website', label: 'Being Kirei', url: 'https://beingkirei.com' }],
      },
      {
        name: 'Gideon Lasco',
        org: 'Pinoy Mountaineer',
        work: 'Antique mountaineers summit Mt. Nausang',
        links: [{ kind: 'website', label: 'Pinoy Mountaineer', url: 'https://pinoymountaineer.com' }],
      },
    ],
  },
  {
    title: 'Website & Page References',
    items: [
      {
        name: 'Batan LGU Official Website',
        work: 'Tourism Sites page',
        links: [{ kind: 'website', label: 'Batan LGU', url: 'https://batan-aklan.gov.ph' }],
      },
      {
        name: 'Aklan Provincial Government',
        work: 'Tourism Contacts page; Libacao',
        links: [{ kind: 'website', label: 'Aklan.gov.ph', url: 'https://aklan.gov.ph' }],
      },
      {
        name: 'Wanderlog',
        work: 'Pandan Hills listing',
        links: [{ kind: 'website', label: 'Wanderlog', url: 'https://wanderlog.com' }],
      },
      {
        name: 'Sygic Travel / Wikivoyage',
        work: 'Batan guide',
        links: [{ kind: 'website', label: 'Travel guide', url: 'https://guides.travel.sygic.com' }],
      },
      {
        name: 'Trip.com',
        work: 'Pandan Hills cross-listing',
        links: [{ kind: 'website', label: 'Trip.com', url: 'https://jp.trip.com' }],
      },
      {
        name: 'PhilAtlas / Philippine Statistics Authority',
        work: 'Pudiot, Tangalan, Aklan; Municipality of Tangalan / Barangay Pudiot 2024 POPCEN',
        links: [{ kind: 'website', label: 'PhilAtlas', url: 'https://www.philatlas.com/luzon/r06/aklan/tangalan/pudiot.html' }],
      },
      {
        name: 'Mapcarta',
        work: 'Pudiot map/location; Mount Nausang',
        links: [
          { kind: 'website', label: 'Pudiot map', url: 'https://mapcarta.com/Pudiot' },
          { kind: 'website', label: 'Mount Nausang', url: 'https://mapcarta.com/Mount_Nausang' },
        ],
      },
      {
        name: 'Sangguniang Bayan of Tangalan',
        work: 'About Tangalan; Civil Society Organizations; Contact Us',
        links: [
          { kind: 'website', label: 'About Tangalan', url: 'https://sbtangalan.ph/about-us/' },
          { kind: 'website', label: 'Civil Society Organizations', url: 'https://sbtangalan.ph/news-and-updates/' },
          { kind: 'website', label: 'Contact Us', url: 'https://sbtangalan.ph/contact-us/' },
        ],
      },
      {
        name: 'Cebuano Wikipedia',
        work: 'Mount Nausang',
        links: [{ kind: 'website', label: 'Wikipedia article', url: 'https://ceb.wikipedia.org/wiki/Mount_Nausang' }],
      },
      {
        name: 'AKLAN FORUM Journal',
        work: 'Aklan hikers are safe',
        links: [{ kind: 'website', label: 'Journal post', url: 'https://aklanforum.blogspot.com' }],
      },
      {
        name: 'TheFreeDictionary',
        work: 'Aklan reference',
        links: [{ kind: 'website', label: 'TheFreeDictionary', url: 'https://encyclopedia.thefreedictionary.com' }],
      },
      {
        name: 'Wayback Machine',
        work: 'Aklan archived reference',
        links: [{ kind: 'website', label: 'Web Archive', url: 'https://web.archive.org' }],
      },
    ],
  },
];

export const CREDIT_ITEM_COUNT = CREDITS_SECTIONS.reduce((count, section) => count + section.items.length, 0);
