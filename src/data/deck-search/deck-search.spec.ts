import type { Deck } from '../deck/deck';
import { searchDecks } from './deck-search';

const titles = [
  'いつテストを書くか？',
  'Angular Signalsのいま',
  'State of Angular 2024',
  'New in Angular 2023 Winter',
  'Type-safe GraphQL with Apollo & TypeScript (fec_fukuoka)',
  'Angular in Production (UIT Meetup Fukuoka)',
  'The First Step to Angular',
  'light-ts-loader',
];
const decks = titles.map((title) => ({ title }) as Deck);
const search = (query: string) => searchDecks(decks, query).map((deck) => deck.title);

describe('searchDecks', () => {
  it('returns every deck in order for an empty or blank query', () => {
    expect(search('')).toEqual(titles);
    expect(search('  　 ')).toEqual(titles);
  });

  it('matches an exact substring', () => {
    expect(search('Signals')).toEqual(['Angular Signalsのいま']);
  });

  it('ignores case', () => {
    expect(search('STATE OF')).toEqual(['State of Angular 2024']);
  });

  it('treats full-width and half-width characters alike', () => {
    expect(search('ａｎｇｕｌａｒ　２０２４')[0]).toBe('State of Angular 2024');
    expect(search('ＧｒａｐｈＱＬ')).toEqual([titles[4]]);
  });

  it('matches a Japanese substring', () => {
    expect(search('テストを書')).toEqual(['いつテストを書くか？']);
  });

  it('requires every whitespace-separated term to match', () => {
    expect(search('angular 2023')[0]).toBe('New in Angular 2023 Winter');
    expect(search('fukuoka angular')).toEqual(['Angular in Production (UIT Meetup Fukuoka)']);
    expect(search('angular graphql')).toEqual([]);
  });

  it('tolerates a typo in a long enough term and ranks it after exact matches', () => {
    expect(search('anguler')).toEqual([
      'Angular Signalsのいま',
      'State of Angular 2024',
      'New in Angular 2023 Winter',
      'Angular in Production (UIT Meetup Fukuoka)',
      'The First Step to Angular',
    ]);
    expect(search('typescrpit')).toEqual([titles[4]]);
    expect(search('angular fukuoca')).toEqual(['Angular in Production (UIT Meetup Fukuoka)']);
  });

  it('puts exact matches before approximate ones', () => {
    const mixed = ['Angulr tips', 'Angular tips'].map((title) => ({ title }) as Deck);
    expect(searchDecks(mixed, 'angular').map((deck) => deck.title)).toEqual([
      'Angular tips',
      'Angulr tips',
    ]);
  });

  it('does not fuzzy-match terms shorter than 4 characters', () => {
    expect(search('ngu')).toEqual(titles.filter((title) => title.toLowerCase().includes('ngu')));
    expect(search('xyz')).toEqual([]);
    expect(search('agu')).toEqual([]);
  });

  it('returns nothing when no title matches', () => {
    expect(search('kubernetes')).toEqual([]);
  });
  it('matches digit-only terms by substring only', () => {
    expect(search('2024')).toEqual(['State of Angular 2024']);
  });
});
