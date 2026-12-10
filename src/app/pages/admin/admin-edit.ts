import { DOCUMENT, NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { applyEach, form, submit, validate, type FieldTree } from '@angular/forms/signals';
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
import { AdminField } from './admin-field';
import { AdminSavedNotice } from './admin-saved-notice';
import { applyAdminNoindex, invalid } from './form-helpers';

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
  imports: [AdminField, AdminSavedNotice, NgOptimizedImage, RouterLink, SiteFooter, SiteHeader],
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
                <deck-admin-saved-notice verb="Saved" [result]="result" />
              }
            </div>
            <form class="form" novalidate (submit)="onSubmit($event)">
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
                hint="Lowercase letters, digits and hyphens. It starts the deck's URL; the old URL redirects to the new one."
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
              <deck-admin-field
                class="field"
                fieldId="description"
                label="Description"
                type="textarea"
                hint="Markdown: paragraphs, line breaks, emphasis, links, lists and inline code. Raw HTML and images are not shown."
                [field]="form.description"
              />
              <deck-admin-field
                class="field"
                fieldId="recording"
                label="Recording"
                type="url"
                hint="The event's official recording on YouTube. Leave empty when there is none."
                [field]="form.recording"
              />

              <fieldset class="field">
                <legend class="label">Related links</legend>
                @if (form.links.length > 0) {
                  <div class="link-rows">
                    @for (link of form.links; track $index; let i = $index) {
                      <div class="link-row">
                        <deck-admin-field
                          class="field"
                          label="Link title"
                          autocomplete="off"
                          [fieldId]="'link-title-' + i"
                          [field]="link.title"
                        />
                        <deck-admin-field
                          class="field"
                          label="Link URL"
                          type="url"
                          autocomplete="off"
                          placeholder="https://…"
                          [fieldId]="'link-url-' + i"
                          [field]="link.url"
                        />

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
