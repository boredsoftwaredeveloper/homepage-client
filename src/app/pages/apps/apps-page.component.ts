import { Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { HeaderComponent } from '../../components/header/header.component';
import { AppsService } from '../../services/apps.service';

/** Applications: the things built in labs-service. A live one opens as a popup over this page (the router outlet). */
@Component({
  selector: 'app-apps-page',
  standalone: true,
  imports: [HeaderComponent, RouterLink, RouterOutlet],
  templateUrl: './apps-page.component.html',
  styleUrl: './apps-page.component.scss',
})
export class AppsPageComponent {
  readonly apps = inject(AppsService).getApps();
}
