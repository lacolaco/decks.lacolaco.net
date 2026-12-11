/** One way to answer a request: it answers the requests it `matches`. */
export interface Route<Input> {
  matches: (input: Input) => boolean;
  respond: (input: Input) => Promise<Response>;
}

/** Answers with the first of `routes` that matches, or with `fallback` when none does. */
export function respondWith<Input>(
  routes: readonly Route<Input>[],
  fallback: Route<Input>,
  input: Input,
): Promise<Response> {
  return (routes.find((route) => route.matches(input)) ?? fallback).respond(input);
}
