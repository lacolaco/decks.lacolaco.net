import { DOCUMENT, NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  applyEach,
  FormField,
  form,
  submit,
  validate,
  type FieldTree,
} from '@angular/forms/signals';
import { ActivatedRoute, convertToParamMap, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { formatDeckDate, getDeckThumbnailPath, type Deck, type DeckLink } from '../../../data/deck';
import {
  ADMIN_PATH,
  linkTitleError,
  linkUrlError,
  publishedAtOfDate,
  publishedDateError,
  recordingUrlError,
  slugError,
  titleError,
  type DeckEditField,
  type DeckEditFields,
} from '../../../data/deck-entry';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { DECK_UPDATER } from './admin-api';
import { AdminDecks } from './admin-decks';
import { applyAdminNoindex, errorOf, invalid } from './form-helpers';

interface EditFormModel {
  title: string;
  slug: string;
  publishedDate: string;
  description: string;
  links: DeckLink[];
  recording: string;
}

@Component({
  selector: 'deck-admin-edit',
  imports: [FormField, NgOptimizedImage, RouterLink, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <deck-site-header />
      <main class="main">
        <div class="container narrow">
          <a class="back-link" [routerLink]="adminPath">← Decks</a>
          <h1 class="heading">Edit deck</h1>
          @if (deck(); as current) {
            <img
              class="deck-thumbnail"
              [ngSrc]="thumbnailOf(current)"
              alt=""
              width="640"
              height="360"
              priority
            />
            <div class="notice" role="status">
              @if (saved(); as result) {
                Saved <a [href]="result.url">{{ result.url }}</a>
                @if (!result.cachePurged) {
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
                  Lowercase letters, digits and hyphens. It starts the deck's URL; the old URL
                  redirects to the new one.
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

              @let descriptionMessage = errorOf(form.description);
              <div class="field">
                <label class="label" for="description">Description</label>
                <textarea
                  id="description"
                  class="input textarea"
                  rows="4"
                  [formField]="form.description"
                  [attr.aria-invalid]="descriptionMessage ? 'true' : null"
                  [attr.aria-describedby]="
                    descriptionMessage ? 'description-hint description-error' : 'description-hint'
                  "
                ></textarea>
                <p class="hint" id="description-hint">
                  Markdown: paragraphs, line breaks, emphasis, links, lists and inline code. Raw
                  HTML and images are not shown.
                </p>
                @if (descriptionMessage) {
                  <p class="error" id="description-error">{{ descriptionMessage }}</p>
                }
              </div>

              @let recordingMessage = errorOf(form.recording);
              <div class="field">
                <label class="label" for="recording">Recording</label>
                <input
                  id="recording"
                  class="input"
                  type="url"
                  [formField]="form.recording"
                  [attr.aria-invalid]="recordingMessage ? 'true' : null"
                  [attr.aria-describedby]="
                    recordingMessage ? 'recording-hint recording-error' : 'recording-hint'
                  "
                />
                <p class="hint" id="recording-hint">
                  The event's official recording on YouTube. Leave empty when there is none.
                </p>
                @if (recordingMessage) {
                  <p class="error" id="recording-error">{{ recordingMessage }}</p>
                }
              </div>

              <fieldset class="field">
                <legend class="label">Related links</legend>
                @if (form.links.length > 0) {
                  <div class="link-rows">
                    @for (link of form.links; track $index; let i = $index) {
                      <div class="link-row">
                        @let linkTitleMessage = errorOf(link.title);
                        <div class="field">
                          <label class="label" [for]="'link-title-' + i">Link title</label>
                          <input
                            [id]="'link-title-' + i"
                            class="input"
                            type="text"
                            autocomplete="off"
                            [formField]="link.title"
                            [attr.aria-invalid]="linkTitleMessage ? 'true' : null"
                            [attr.aria-describedby]="
                              linkTitleMessage ? 'link-title-error-' + i : null
                            "
                          />
                          @if (linkTitleMessage) {
                            <p class="error" [id]="'link-title-error-' + i">
                              {{ linkTitleMessage }}
                            </p>
                          }
                        </div>

                        @let linkUrlMessage = errorOf(link.url);
                        <div class="field">
                          <label class="label" [for]="'link-url-' + i">Link URL</label>
                          <input
                            [id]="'link-url-' + i"
                            class="input"
                            type="url"
                            autocomplete="off"
                            placeholder="https://…"
                            [formField]="link.url"
                            [attr.aria-invalid]="linkUrlMessage ? 'true' : null"
                            [attr.aria-describedby]="linkUrlMessage ? 'link-url-error-' + i : null"
                          />
                          @if (linkUrlMessage) {
                            <p class="error" [id]="'link-url-error-' + i">{{ linkUrlMessage }}</p>
                          }
                        </div>

                        <button
                          class="control secondary-button link-remove"
                          type="button"
                          [attr.aria-label]="'Remove link ' + (i + 1)"
                          (click)="removeLink(i)"
                        >
                          Remove
                        </button>
                      </div>
                    }
                  </div>
                }
                <button class="control secondary-button" type="button" (click)="addLink()">
                  Add link
                </button>
              </fieldset>

              @if (formError(); as message) {
                <p class="error" id="form-error" role="alert">{{ message }}</p>
              }
              <button class="control submit" type="submit" [disabled]="form().submitting()">
                {{ form().submitting() ? 'Saving…' : 'Save' }}
              </button>
            </form>
          }
        </div>
      </main>
      <deck-site-footer />
    </div>
  `,
  styleUrl: './admin-form.css',
})
export class AdminEdit {
  private readonly updater = inject(DECK_UPDATER);
  private readonly adminDecks = inject(AdminDecks);
  private readonly origin = inject(DOCUMENT).location.origin;

  private readonly routeParams = toSignal(
    inject(ActivatedRoute, { optional: true })?.paramMap ?? of(convertToParamMap({})),
  );

  readonly urlId = input<string>();

  protected readonly adminPath = ADMIN_PATH;
  protected readonly errorOf = errorOf;
  private readonly resolvedUrlId = computed(
    () => this.urlId() ?? this.routeParams()?.get('urlId') ?? undefined,
  );
  protected readonly thumbnailOf = getDeckThumbnailPath;
  protected readonly deck = computed(() => {
    const id = this.resolvedUrlId();
    return id ? this.adminDecks.byUrlId(id) : undefined;
  });
  protected readonly model = linkedSignal(() => this.modelOf(this.deck()));
  protected readonly form = form(this.model, (path) => {
    validate(path.title, ({ value }) => invalid(titleError(value())));
    validate(path.slug, ({ value }) => invalid(slugError(value())));
    validate(path.publishedDate, ({ value }) => invalid(publishedDateError(value())));
    validate(path.recording, ({ value }) => invalid(recordingUrlError(value())));
    applyEach(path.links, (linkPath) => {
      validate(linkPath.title, ({ value }) => invalid(linkTitleError(value())));
      validate(linkPath.url, ({ value }) => invalid(linkUrlError(value())));
    });
  });
  protected readonly saved = signal<{ url: string; cachePurged: boolean } | null>(null);
  protected readonly formError = signal<string | null>(null);

  constructor() {
    applyAdminNoindex();
  }

  protected addLink(): void {
    this.model.update((current) => ({
      ...current,
      links: [...current.links, { title: '', url: '' }],
    }));
  }

  protected removeLink(index: number): void {
    this.model.update((current) => ({
      ...current,
      links: current.links.filter((_, i) => i !== index),
    }));
  }

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    this.saved.set(null);
    this.formError.set(null);
    const submitted = await submit(this.form, () => this.save());
    if (!submitted) {
      this.focusFirstInvalid();
    }
  }

  private modelOf(deck: Deck | undefined): EditFormModel {
    if (!deck) {
      return {
        title: '',
        slug: '',
        publishedDate: '',
        description: '',
        links: [],
        recording: '',
      };
    }
    return {
      title: deck.title,
      slug: deck.slug,
      publishedDate: formatDeckDate(deck.publishedAt),
      description: deck.description ?? '',
      links: (deck.links ?? []).map((link) => ({ ...link })),
      recording: deck.recording ?? '',
    };
  }

  private async save() {
    const current = this.deck();
    if (!current) {
      this.formError.set('The deck could not be found.');
      return undefined;
    }
    const raw = this.model();
    const fields: DeckEditFields = {
      title: raw.title.trim(),
      slug: raw.slug,
      publishedDate: raw.publishedDate,
      description: raw.description.trim(),
      links: raw.links.map((link) => ({
        title: link.title.trim(),
        url: link.url.trim(),
      })),
      recording: raw.recording.trim(),
    };
    let result;
    try {
      result = await this.updater({ id: current.id, fields });
    } catch {
      this.formError.set('The server could not be reached. Try again.');
      return undefined;
    }
    if (result.ok) {
      const publishedAt = publishedAtOfDate(fields.publishedDate) ?? current.publishedAt;
      const updated: Deck = {
        id: current.id,
        slug: fields.slug,
        title: fields.title,
        publishedAt,
        source: current.source,
        ...(fields.description.length > 0 ? { description: fields.description } : {}),
        ...(fields.links.length > 0 ? { links: [...fields.links] } : {}),
        ...(fields.recording.length > 0 ? { recording: fields.recording } : {}),
      };
      this.adminDecks.replace(updated);
      this.form().reset(this.modelOf(updated));
      this.saved.set({ url: `${this.origin}${result.path}`, cachePurged: result.cachePurged });
      return undefined;
    }
    const formWide = result.errors.filter((error) => !this.fieldTreeFor(error.field));
    if (formWide.length > 0) {
      this.formError.set(formWide.map((error) => error.message).join(' '));
    }
    return result.errors.flatMap((error) => {
      const fieldTree = this.fieldTreeFor(error.field);
      return fieldTree ? [{ kind: 'server', message: error.message, fieldTree }] : [];
    });
  }

  private fieldTreeFor(field: DeckEditField): FieldTree<unknown> | undefined {
    switch (field) {
      case 'title':
        return this.form.title;
      case 'slug':
        return this.form.slug;
      case 'publishedDate':
        return this.form.publishedDate;
      case 'description':
        return this.form.description;
      case 'recording':
        return this.form.recording;
      default: {
        const match = /^links\.(\d+)\.(title|url)$/.exec(field);
        if (!match) {
          return undefined;
        }
        const index = Number(match[1]);
        if (index >= this.form.links.length) {
          return undefined;
        }
        const row = this.form.links[index];
        return match[2] === 'title' ? row.title : row.url;
      }
    }
  }

  private focusFirstInvalid(): void {
    const linkFields: FieldTree<unknown>[] = [];
    for (const link of this.form.links) {
      linkFields.push(link.title, link.url);
    }
    const first = [
      this.form.title,
      this.form.slug,
      this.form.publishedDate,
      this.form.description,
      this.form.recording,
      ...linkFields,
    ].find((field) => field().touched() && field().invalid());
    first?.().focusBoundControl();
  }
}
