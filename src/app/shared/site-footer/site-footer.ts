import { Component } from '@angular/core';
import { AUTHOR } from '../../../data/deck/deck';

@Component({
  selector: 'decks-site-footer',
  template: `
    <footer class="site-footer">
      <div class="container">
        <small class="copyright">© {{ author.name }}</small>
      </div>
    </footer>
  `,
  styleUrl: './site-footer.css',
})
export class SiteFooter {
  readonly author = AUTHOR;
}
