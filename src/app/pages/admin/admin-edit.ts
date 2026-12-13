import { NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormRoot, form } from '@angular/forms/signals';
import { ActivatedRoute, convertToParamMap, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { getDeckThumbnailPath } from '../../../data/deck/deck';
import { ADMIN_PATH } from '../../../data/deck-entry/deck-entry';
import { SiteFooter } from '../../shared/site-footer/site-footer';
import { SiteHeader } from '../../shared/site-header/site-header';
import { DECK_UPDATER, type UpdateResult } from './api/admin-api';
import { AdminDecks } from './api/admin-decks';
import {
  editFieldsOf,
  editFormFields,
  editModelOf,
  validateEditForm,
  type EditFormModel,
} from './form/admin-edit-form';
import { AdminField } from './admin-field';
import { AdminSavedNotice } from './admin-saved-notice';
import { DeckFormSubmit } from './form/deck-form-submit';
import { applyAdminNoindex } from './form/form-helpers';

const DECK_NOT_FOUND: UpdateResult = {
  ok: false,
  errors: [{ field: 'form', message: 'The deck could not be found.' }],
};

@Component({
  selector: 'decks-admin-edit',
  imports: [
    AdminField,
    AdminSavedNotice,
    FormRoot,
    NgOptimizedImage,
    RouterLink,
    SiteFooter,
    SiteHeader,
  ],
  template: `
    <div class="page-shell">
      <decks-site-header />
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
              @if (submission.saved(); as result) {
                <decks-admin-saved-notice verb="Saved" [result]="result" />
              }
            </div>
            <form class="form" [formRoot]="form">
              <decks-admin-field
                class="field"
                fieldId="title"
                label="Title"
                autocomplete="off"
                [field]="form.title"
              />
              <decks-admin-field
                class="field"
                fieldId="slug"
                label="Slug"
                autocomplete="off"
                hint="Lowercase letters, digits and hyphens. It starts the deck's URL; the old URL redirects to the new one."
                verbatim
                [field]="form.slug"
              />
              <decks-admin-field
                class="field"
                fieldId="published-date"
                label="Published date"
                type="date"
                [field]="form.publishedDate"
              />
              <decks-admin-field
                class="field"
                fieldId="description"
                label="Description"
                type="textarea"
                hint="Markdown: paragraphs, line breaks, emphasis, links, lists and inline code. Raw HTML and images are not shown."
                [field]="form.description"
              />
              <decks-admin-field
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
                        <decks-admin-field
                          class="field"
                          label="Link title"
                          autocomplete="off"
                          [fieldId]="'link-title-' + i"
                          [field]="link.title"
                        />
                        <decks-admin-field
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

              @if (submission.formError(); as message) {
                <p class="error" id="form-error" role="alert">{{ message }}</p>
              }
              <button class="control submit" type="submit" [disabled]="form().submitting()">
                {{ form().submitting() ? 'Saving…' : 'Save' }}
              </button>
            </form>
          }
        </div>
      </main>
      <decks-site-footer />
    </div>
  `,
  styleUrl: './admin-form.css',
})
export class AdminEdit {
  readonly adminDecks = inject(AdminDecks);

  readonly routeParams = toSignal(
    inject(ActivatedRoute, { optional: true })?.paramMap ?? of(convertToParamMap({})),
  );

  readonly urlId = input<string>();

  readonly adminPath = ADMIN_PATH;
  readonly resolvedUrlId = computed(
    () => this.urlId() ?? this.routeParams()?.get('urlId') ?? undefined,
  );
  readonly thumbnailOf = getDeckThumbnailPath;
  readonly deck = computed(() => {
    const id = this.resolvedUrlId();
    return id ? this.adminDecks.byUrlId(id) : undefined;
  });
  readonly model = linkedSignal(() => editModelOf(this.deck()));
  readonly updater = inject(DECK_UPDATER);

  readonly submission = new DeckFormSubmit({
    fields: editFormFields,
    send: (model: EditFormModel) => {
      const current = this.deck();
      return current
        ? this.updater({ id: current.id, fields: editFieldsOf(model) })
        : Promise.resolve(DECK_NOT_FOUND);
    },
    onSaved: ({ deck }) => {
      this.adminDecks.replace(deck);
      this.form().reset(editModelOf(deck));
    },
  });
  readonly form = form(this.model, validateEditForm, { submission: this.submission.submission });

  constructor() {
    applyAdminNoindex();
  }

  addLink(): void {
    this.model.update((current) => ({
      ...current,
      links: [...current.links, { title: '', url: '' }],
    }));
  }

  removeLink(index: number): void {
    this.model.update((current) => ({
      ...current,
      links: current.links.filter((_, i) => i !== index),
    }));
  }
}
