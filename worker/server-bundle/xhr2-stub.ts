// Replaces xhr2, which the Angular server bundle imports but this site never calls.
export default {};
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a named export the bundle imports
export class XMLHttpRequest {}
