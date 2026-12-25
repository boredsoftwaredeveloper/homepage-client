import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HeaderComponent } from '../../components/header/header.component';
import { AppsService } from '../../services/apps.service';

/** Applications: the things built in labs-service, each opening on its own page. */
@Component({
  selector: 'app-apps-page',
  standalone: true,
  imports: [HeaderComponent, RouterLink],
  templateUrl: './apps-page.component.html',
  styleUrl: './apps-page.component.scss',
})
export class AppsPageComponent {
  readonly apps = inject(AppsService).getApps();
}
