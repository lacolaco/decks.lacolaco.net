import { handle } from 'deck-app-server';
import { createWorker, type Env } from './app';

export default createWorker(handle) satisfies ExportedHandler<Env>;
