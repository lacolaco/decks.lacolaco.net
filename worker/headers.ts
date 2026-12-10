/** Sets every entry of `values` on `headers` and returns it. */
export function setHeaders(headers: Headers, values: Readonly<Record<string, string>>): Headers {
  for (const [name, value] of Object.entries(values)) {
    headers.set(name, value);
  }
  return headers;
}
