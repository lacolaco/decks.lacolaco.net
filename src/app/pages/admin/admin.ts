import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormField, form, submit, validate, type FieldTree } from '@angular/forms/signals';
import { Meta } from '@angular/platform-browser';
import {
  DECK_SOURCE_KINDS,
  pdfSizeError,
  publishedDateError,
  slidesUrlError,
  slugError,
  titleError,
  type DeckEntryField,
  type DeckSourceKind,
} from '../../../data/deck-entry';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { DECK_REGISTRAR, type EntryFieldError, type RegisterRequest } from './admin-api';
import { PDF_THUMBNAILER } from './pdf-thumbnail';

interface DeckFormModel {
  title: string;
  slug: string;
  publishedDate: string;
  kind: DeckSourceKind;
  slidesUrl: string;
  pdf: File | null;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

const SOURCE_LABELS: Record<DeckSourceKind, string> = {
  pdf: 'PDF file',
  'google-slides': 'Google Slides URL',
};

/** A validator's message as the error of the field, or no error. */
const invalid = (message: string | undefined) =>
  message === undefined ? undefined : { kind: 'invalid', message };

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

@Component({
  selector: 'deck-admin',
  imports: [FormField, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <deck-site-header />
      <main class="main">
        <div class="container narrow">
          <h1 class="heading">Add a deck</h1>
          <div class="notice" role="status">
            @if (created(); as deck) {
              Added <a [href]="deck.url">{{ deck.url }}</a>
              @if (!deck.cachePurged) {
                <p class="notice-detail">
                  The deck is saved, but public pages may show the old list until the cache is
                  purged.
                </p>
              }
            }
          </div>
          <form class="form" novalidate (submit)="onSubmit($event)">
            @let titleMessage = errorOf(form.title);
            <div class="field">
              <label class="label" for="title">Title</label>
              <input
                id="title"
                class="input"
                type="text"
                autocomplete="off"
                [formField]="form.title"
                [attr.aria-invalid]="titleMessage ? 'true' : null"
                [attr.aria-describedby]="titleMessage ? 'title-error' : null"
              />
              @if (titleMessage) {
                <p class="error" id="title-error">{{ titleMessage }}</p>
              }
            </div>

            @let slugMessage = errorOf(form.slug);
            <div class="field">
              <label class="label" for="slug">Slug</label>
              <input
                id="slug"
                class="input"
                type="text"
                autocomplete="off"
                autocapitalize="none"
                spellcheck="false"
                [formField]="form.slug"
                [attr.aria-invalid]="slugMessage ? 'true' : null"
                [attr.aria-describedby]="slugMessage ? 'slug-hint slug-error' : 'slug-hint'"
              />
              <p class="hint" id="slug-hint">
                Lowercase letters, digits and hyphens. It starts the deck's URL.
              </p>
              @if (slugMessage) {
                <p class="error" id="slug-error">{{ slugMessage }}</p>
              }
            </div>

            @let dateMessage = errorOf(form.publishedDate);
            <div class="field">
              <label class="label" for="published-date">Published date</label>
              <input
                id="published-date"
                class="input"
                type="date"
                [formField]="form.publishedDate"
                [attr.aria-invalid]="dateMessage ? 'true' : null"
                [attr.aria-describedby]="dateMessage ? 'published-date-error' : null"
              />
              @if (dateMessage) {
                <p class="error" id="published-date-error">{{ dateMessage }}</p>
              }
            </div>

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
              @let urlMessage = errorOf(form.slidesUrl);
              <div class="field">
                <label class="label" for="slides-url">Google Slides URL</label>
                <input
                  id="slides-url"
                  class="input"
                  type="url"
                  autocomplete="off"
                  placeholder="https://docs.google.com/presentation/d/…"
                  [formField]="form.slidesUrl"
                  [attr.aria-invalid]="urlMessage ? 'true' : null"
                  [attr.aria-describedby]="urlMessage ? 'slides-url-error' : null"
                />
                @if (urlMessage) {
                  <p class="error" id="slides-url-error">{{ urlMessage }}</p>
                }
              </div>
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

            @if (formError(); as message) {
              <p class="error" id="form-error" role="alert">{{ message }}</p>
            }
            <button class="control submit" type="submit" [disabled]="form().submitting()">
              {{ form().submitting() ? 'Adding…' : 'Add deck' }}
            </button>
          </form>
        </div>
      </main>
      <deck-site-footer />
    </div>
  `,
  styles: `
    .main {
      flex: 1;
      padding-block: var(--page-padding-block);
    }

    /* Starts at the same left edge as every other page; only the line length is held back. */
    .narrow > * {
      max-width: 40rem;
    }

    .heading {
      margin: 0 0 var(--space-xl);
      font-size: var(--font-size-title);
      font-weight: var(--font-weight-strong);
      line-height: 1.35;
    }

    .notice {
      margin-bottom: var(--space-md);
      overflow-wrap: anywhere;
    }

    .notice:empty {
      display: none;
    }

    .notice-detail {
      margin: var(--space-2xs) 0 0;
    }

    .form {
      display: flex;
      flex-direction: column;
      gap: var(--space-lg);
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .label {
      padding: 0;
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-strong);
    }

    .input {
      width: 100%;
      min-height: 44px;
      padding: var(--space-xs) var(--space-sm);
      font: inherit;
      font-size: var(--font-size-field);
      color: var(--text);
      background-color: var(--surface);
      border: 1px solid var(--border-control);
      border-radius: var(--radius-md);
    }

    .input[aria-invalid='true'] {
      border-color: var(--error);
    }

    .hint,
    .error {
      margin: 0;
      font-size: var(--font-size-xs);
    }

    .hint {
      color: var(--text-muted);
    }

    .error {
      color: var(--error);
    }

    .choices {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-xl);
    }

    .choice {
      accent-color: var(--text);
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-height: 32px;
    }

    .input.file {
      padding-block: 9px;
    }

    /* The page's one action: filled with ink, unlike the borderless icon controls. */
    .submit {
      align-self: flex-start;
      min-height: 44px;
      margin-top: var(--space-xs);
      padding-inline: var(--space-xl);
      font: inherit;
      font-weight: var(--font-weight-strong);
      background-color: var(--text);
      color: var(--bg);
    }

    .submit:hover:not(:disabled) {
      background-color: var(--text-muted);
    }
  `,
})
export class Admin {
  private readonly registrar = inject(DECK_REGISTRAR);
  private readonly thumbnailer = inject(PDF_THUMBNAILER);
  private readonly origin = inject(DOCUMENT).location.origin;
  private readonly pdfInput = viewChild<ElementRef<HTMLInputElement>>('pdfInput');

  protected readonly sourceKinds = DECK_SOURCE_KINDS;
  protected readonly sourceLabels = SOURCE_LABELS;
  protected readonly model = signal<DeckFormModel>(this.emptyModel());
  protected readonly form = form(this.model, (path) => {
    validate(path.title, ({ value }) => invalid(titleError(value())));
    validate(path.slug, ({ value }) => invalid(slugError(value())));
    validate(path.publishedDate, ({ value }) => invalid(publishedDateError(value())));
    validate(path.slidesUrl, ({ value, valueOf }) =>
      valueOf(path.kind) === 'google-slides' ? invalid(slidesUrlError(value())) : undefined,
    );
    validate(path.pdf, ({ value, valueOf }) => {
      const file = value();
      if (valueOf(path.kind) !== 'pdf') {
        return undefined;
      }
      if (file === null) {
        return invalid('Choose a PDF file.');
      }
      return invalid(isPdfFile(file) ? pdfSizeError(file.size) : 'The file is not a PDF.');
    });
  });
  /** The address of the deck added last, and whether the cached public pages were purged; shown until the next submit. */
  protected readonly created = signal<{ url: string; cachePurged: boolean } | null>(null);
  protected readonly formError = signal<string | null>(null);

  constructor() {
    const meta = inject(Meta);
    // The screen is not for search engines: the Worker also sends `X-Robots-Tag`.
    meta.updateTag({ name: 'robots', content: 'noindex' }, 'name="robots"');
    inject(DestroyRef).onDestroy(() => {
      meta.removeTag('name="robots"');
    });
  }

  /** The message to show next to a field: its first error, once the field was touched or a submit was tried. */
  protected errorOf<T>(field: FieldTree<T>): string | null {
    const state = field();
    return state.touched() && state.invalid()
      ? (state.errors()[0].message ?? 'Invalid value.')
      : null;
  }

  protected onPdfChange(event: Event): void {
    const file: File | null = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.form.pdf().value.set(file);
    this.form.pdf().markAsTouched();
  }

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    this.created.set(null);
    this.formError.set(null);
    const submitted = await submit(this.form, () => this.register());
    if (!submitted) {
      this.focusFirstInvalid();
    }
  }

  private emptyModel(): DeckFormModel {
    return {
      title: '',
      slug: '',
      // Today in Japan, the day a deck is usually added.
      publishedDate: new Date(Date.now() + JST_OFFSET_MS).toISOString().slice(0, 10),
      kind: 'pdf',
      slidesUrl: '',
      pdf: null,
    };
  }

  /** Sends the deck. The API's field errors become the errors of the fields; the form-wide ones show under the fields. */
  private async register() {
    const { pdf, ...fields } = this.model();
    const request: RegisterRequest = { fields };
    if (fields.kind === 'pdf' && pdf) {
      try {
        request.pdf = { file: pdf, thumbnail: await this.thumbnailer(await pdf.arrayBuffer()) };
      } catch {
        return [
          {
            kind: 'server',
            message: 'The first page of this PDF could not be read. Choose another file.',
            fieldTree: this.form.pdf,
          },
        ];
      }
    }
    let result;
    try {
      result = await this.registrar(request);
    } catch {
      this.formError.set('The server could not be reached. Try again.');
      return undefined;
    }
    if (result.ok) {
      this.created.set({ url: `${this.origin}${result.path}`, cachePurged: result.cachePurged });
      this.form().reset(this.emptyModel());
      const input = this.pdfInput();
      if (input) {
        input.nativeElement.value = '';
      }
      return undefined;
    }
    const fieldTrees: Partial<Record<DeckEntryField, FieldTree<unknown>>> = {
      title: this.form.title,
      slug: this.form.slug,
      publishedDate: this.form.publishedDate,
      slidesUrl: this.form.slidesUrl,
      pdf: this.form.pdf,
    };
    const formWide = result.errors.filter((error: EntryFieldError) => !fieldTrees[error.field]);
    if (formWide.length > 0) {
      this.formError.set(formWide.map((error) => error.message).join(' '));
    }
    return result.errors.flatMap((error) => {
      const fieldTree = fieldTrees[error.field];
      return fieldTree ? [{ kind: 'server', message: error.message, fieldTree }] : [];
    });
  }

  private focusFirstInvalid(): void {
    const first = [
      this.form.title,
      this.form.slug,
      this.form.publishedDate,
      this.form.slidesUrl,
      this.form.pdf,
    ].find((field) => field().touched() && field().invalid());
    if (first === this.form.pdf) {
      this.pdfInput()?.nativeElement.focus();
    } else {
      first?.().focusBoundControl();
    }
  }
}
