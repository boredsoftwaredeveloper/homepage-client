import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeService } from '../../services/theme.service';
import { PortfolioDataService } from '../../services/portfolio-data.service';
import { AuthService } from '../../services/auth.service';
import { NavLink } from '../../models/nav-link.model';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent {
  readonly theme = inject(ThemeService);
  readonly auth = inject(AuthService);
  private readonly data = inject(PortfolioDataService);
  readonly navLinks: NavLink[] = this.data.getNavLinks();

  login(): void {
    this.auth.login();
  }

  async logout(): Promise<void> {
    await this.auth.logout();
  }
}
