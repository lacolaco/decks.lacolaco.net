import {
  formatDeckDate,
  getDeckPath,
  getDeckThumbnailPath,
  type Deck,
} from '../../../data/deck/deck';

export interface DeckCardView {
  id: string;
  title: string;
  path: string;
  thumbnailPath: string;
  publishedDate: string;
  hasRecording: boolean;
  priority: boolean;
}

type CardText = Pick<DeckCardView, 'id' | 'title' | 'publishedDate'>;
type CardMedia = Pick<DeckCardView, 'path' | 'thumbnailPath' | 'hasRecording'>;

function cardText(deck: Deck): CardText {
  const { id, title, publishedAt } = deck;
  return { id, title, publishedDate: formatDeckDate(publishedAt) };
}

function cardMedia(deck: Deck): CardMedia {
  const { recording } = deck;
  return {
    path: getDeckPath(deck),
    thumbnailPath: getDeckThumbnailPath(deck),
    hasRecording: recording !== undefined,
  };
}

export function toCardView(deck: Deck, index: number): DeckCardView {
  return { ...cardText(deck), ...cardMedia(deck), priority: index < 4 };
}
