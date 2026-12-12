import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { ADMIN_PATH, DECK_SOURCE_KINDS, type DeckSourceKind } from '../../../data/deck-entry';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { DECK_REGISTRAR } from './admin-api';
import {
  emptyDeckModel,
  entryFormFields,
  registerDeck,
  validateDeckForm,
  type DeckFormModel,
} from './admin-entry-form';
import { AdminField } from './admin-field';
import { AdminSavedNotice } from './admin-saved-notice';
import { DeckFormSubmit } from './deck-form-submit';
import { applyAdminNoindex, errorOf } from './form-helpers';
import { PDF_THUMBNAILER } from './pdf-thumbnail';

const SOURCE_LABELS: Record<DeckSourceKind, string> = {
  pdf: 'PDF file',
  'google-slides': 'Google Slides URL',
};

function clearFileInput(input: ElementRef<HTMLInputElement> | undefined): void {
  if (input) {
    input.nativeElement.value = '';
  }
}

@Component({
  selector: 'deck-admin',
  imports: [AdminField, AdminSavedNotice, FormField, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <deck-site-header />
      <main class="main">
        <div class="container narrow">
          <a class="back-link" [href]="adminPath">← Decks</a>
          <h1 class="heading">Add a deck</h1>
          <div class="notice" role="status">
            @if (submission.saved(); as deck) {
              <deck-admin-saved-notice verb="Added" [result]="deck" />
            }
          </div>
          <form class="form" novalidate (submit)="submission.submit($event)">
            <deck-admin-field
              class="field"
              fieldId="title"
              label="Title"
              autocomplete="off"
              [field]="form.title"
            />
            <deck-admin-field
              class="field"
              fieldId="slug"
              label="Slug"
              autocomplete="off"
              hint="Lowercase letters, digits and hyphens. It starts the deck's URL."
              verbatim
              [field]="form.slug"
            />
            <deck-admin-field
              class="field"
              fieldId="published-date"
              label="Published date"
              type="date"
              [field]="form.publishedDate"
            />

            <fieldset class="field">
              <legend class="label">Source</legend>
              <div class="choices">
                @for (kind of sourceKinds; track kind) {
                  <label class="choice">
                    <input type="radio" [value]="kind" [formField]="form.kind" />
                    {{ sourceLabels[kind] }}
                  </label>
                }
              </div>
            </fieldset>

            @if (model().kind === 'google-slides') {
              <deck-admin-field
                class="field"
                fieldId="slides-url"
                label="Google Slides URL"
                type="url"
                autocomplete="off"
                placeholder="https://docs.google.com/presentation/d/…"
                [field]="form.slidesUrl"
              />
            } @else {
              @let pdfMessage = errorOf(form.pdf);
              <div class="field">
                <label class="label" for="pdf">PDF file</label>
                <input
                  #pdfInput
                  id="pdf"
                  class="input file"
                  type="file"
                  accept="application/pdf,.pdf"
                  [attr.aria-invalid]="pdfMessage ? 'true' : null"
                  [attr.aria-describedby]="pdfMessage ? 'pdf-error' : null"
                  (change)="onPdfChange($event)"
                  (blur)="form.pdf().markAsTouched()"
                />
                @if (pdfMessage) {
                  <p class="error" id="pdf-error">{{ pdfMessage }}</p>
                }
              </div>
            }

            @if (submission.formError(); as message) {
              <p class="error" id="form-error" role="alert">{{ message }}</p>
            }
            <button class="control submit" type="submit" [disabled]="submission.pending()">
              {{ submission.pending() ? 'Adding…' : 'Add deck' }}
            </button>
          </form>
        </div>
      </main>
      <deck-site-footer />
    </div>
  `,
  styleUrl: './admin-form.css',
})
export class Admin {
  private readonly pdfInput = viewChild<ElementRef<HTMLInputElement>>('pdfInput');

  // A full load, so the list shows the deck this screen just added.
  protected readonly adminPath = ADMIN_PATH;
  protected readonly errorOf = errorOf;
  protected readonly sourceKinds = DECK_SOURCE_KINDS;
  protected readonly sourceLabels = SOURCE_LABELS;
  protected readonly model = signal<DeckFormModel>(emptyDeckModel());
  protected readonly form = form(this.model, validateDeckForm);

  private readonly registrar = inject(DECK_REGISTRAR);
  private readonly thumbnailer = inject(PDF_THUMBNAILER);

  protected readonly submission = new DeckFormSubmit({
    form: this.form,
    fields: (form) =>
      entryFormFields(form, () => {
        this.pdfInput()?.nativeElement.focus();
      }),
    send: (model) => registerDeck(model, this.registrar, this.thumbnailer),
    onSaved: () => {
      this.form().reset(emptyDeckModel());
      clearFileInput(this.pdfInput());
    },
  });

  constructor() {
    applyAdminNoindex();
  }

  protected onPdfChange(event: Event): void {
    const file: File | null = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.form.pdf().value.set(file);
    this.form.pdf().markAsTouched();
  }
}
