/** One way to answer a request: it answers the requests it `matches`. */
export interface Route<Input, Answer = Response> {
  matches: (input: Input) => boolean;
  respond: (input: Input) => Promise<Answer>;
}

/** Answers with the first of `routes` that matches, or with `fallback` when none does. */
export function respondWith<Input, Answer>(
  routes: readonly Route<Input, Answer>[],
  fallback: Route<Input, Answer>,
  input: Input,
): Promise<Answer> {
  return (routes.find((route) => route.matches(input)) ?? fallback).respond(input);
}
