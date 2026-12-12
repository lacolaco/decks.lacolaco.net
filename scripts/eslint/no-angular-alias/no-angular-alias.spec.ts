import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, it } from 'vitest';
import rule from './no-angular-alias.cjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

tester.run('no-angular-alias', rule, {
  valid: [
    "import { Component, HostBinding } from '@angular/core'; @Component({}) export class A { @HostBinding('class.a') a = true; }",
    "import { helper as h } from './local'; const x = h;",
    "import { inject } from '@angular/core'; const value = inject(Object);",
  ],
  invalid: [
    { code: "import { Component as Directive } from '@angular/core';", errors: 1 },
    { code: "import { HostBinding as HB } from '@angular/core';", errors: 1 },
    { code: "import { Component } from '@angular/core'; export { Component as C };", errors: 2 },
    { code: "export { Component } from '@angular/core';", errors: 1 },
    { code: "export * from '@angular/core';", errors: 1 },
    { code: "import { HostBinding } from '@angular/core'; const HB = HostBinding;", errors: 1 },
    { code: "import { Component } from '@angular/core'; let C; C = Component;", errors: 1 },
    { code: "import { Component } from '@angular/core'; const o = { C: Component };", errors: 1 },
    { code: "import { Component } from '@angular/core'; const c = [Component][0];", errors: 1 },
    {
      code: "import { Component } from '@angular/core'; export const f = (x: object) => Component(x);",
      errors: 1,
    },
  ],
});
