import { DOCUMENT, NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { form, submit } from '@angular/forms/signals';
import { ActivatedRoute, convertToParamMap, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { getDeckThumbnailPath } from '../../../data/deck';
import { ADMIN_PATH } from '../../../data/deck-entry';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { DECK_UPDATER } from './admin-api';
import { AdminDecks } from './admin-decks';
import { editModelOf, validateEditForm } from './admin-edit-form';
import { AdminField } from './admin-field';
import { clearNotices, type SavedDeck } from './admin-form-flow';
import { AdminSavedNotice } from './admin-saved-notice';
import { focusFirstInvalidUnlessSubmitted, saveDeck, type EditFormContext } from './admin-save';
import { applyAdminNoindex } from './form-helpers';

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
  private readonly adminDecks = inject(AdminDecks);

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
  protected readonly model = linkedSignal(() => editModelOf(this.deck()));
  protected readonly form = form(this.model, validateEditForm);
  protected readonly saved = signal<SavedDeck | null>(null);
  protected readonly formError = signal<string | null>(null);

  private readonly context: EditFormContext = {
    model: this.model,
    form: this.form,
    deck: this.deck,
    updater: inject(DECK_UPDATER),
    adminDecks: this.adminDecks,
    origin: inject(DOCUMENT).location.origin,
    saved: this.saved,
    formError: this.formError,
  };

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
    clearNotices(this.saved, this.formError);
    const submitted = await submit(this.form, () => saveDeck(this.context));
    focusFirstInvalidUnlessSubmitted(submitted, this.form);
  }
}
