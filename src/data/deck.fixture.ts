import type { Deck } from './deck';

/** Decks the specs run against, one of each source kind, one with a Google Slides resource key and one with a recording. */
export const FIXTURE_DECKS: readonly Deck[] = [
  {
    id: '01M28FQ3C0TXES7SP9MH6W7EY1',
    slug: 'why-write-tests',
    title: 'なぜテストを書くか？',
    publishedAt: '2026-09-12T00:00:00+09:00',
    source: {
      kind: 'google-slides',
      presentationId: '1nlYpJ3cgt1LEUNnyGZCfHTt_AGfWHplQZCQpfvjOqHE',
    },
  },
  {
    id: '01KX68NTC07EQG44EFK08YBBGY',
    slug: 'whats-new-in-angular-2026',
    title: "What's New in Angular",
    publishedAt: '2026-07-11T00:00:00+09:00',
    source: {
      kind: 'google-slides',
      presentationId: '15lW3OWzULxR76KboycYViW6ExCfvo9pfDK5w1uEqpJM',
    },
    recording: 'https://www.youtube.com/watch?v=uLpqAdw1HaU',
  },
  {
    id: '01KS836KC0ETVGCCKC73RMZFJE',
    slug: 'when-to-write-tests',
    title: 'いつテストを書くか？',
    publishedAt: '2026-05-23T00:00:00+09:00',
    source: {
      kind: 'google-slides-published',
      publishedId:
        '2PACX-1vSuTOMT21i3AsVT0xiy9wZV1h2ZytSbFKjEFzcslLvmv2sHQ2VNgPRGXiEQid32557D1wxlB_XmlIpT',
    },
  },
  {
    id: '01HXHG99C0R3A4VN3VRG1M7X19',
    slug: 'type-safety-in-angular',
    title: 'Type-safety in Angular',
    publishedAt: '2024-05-11T00:00:00+09:00',
    source: {
      kind: 'google-slides',
      presentationId: '1lJ-4kesn8L0SnIJp1Ga69NXTI5Hc95ZaCwfns0PYfhw',
      resourceKey: '0-b0IY1EbZVyoSESDxc1THDQ',
    },
  },
  {
    id: '01CG9PHTC0ZH4X8KAQ9DF88N97',
    slug: 'angular-ivy-and-beyond',
    title: 'Angular Ivyとその先',
    publishedAt: '2018-06-19T00:00:00+09:00',
    source: { kind: 'pdf', file: 'angular-ivy-and-beyond-20180619.pdf' },
  },
];
