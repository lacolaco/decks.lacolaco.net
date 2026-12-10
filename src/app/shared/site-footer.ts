import { Component } from '@angular/core';
import { AUTHOR } from '../../data/deck';

@Component({
  selector: 'deck-site-footer',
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
  protected readonly author = AUTHOR;
}
