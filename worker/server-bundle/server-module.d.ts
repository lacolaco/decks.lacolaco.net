// The Angular server bundle `ng build` writes to dist/; vite.config.mts aliases this name to it.
declare module 'deck-app-server' {
  import type { DeckRequestContext } from '../../src/data/deck/deck';

  export function handle(request: Request, context: DeckRequestContext): Promise<Response | null>;
}
