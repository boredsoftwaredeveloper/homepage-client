import { Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { HeaderComponent } from '../../components/header/header.component';
import { AppsService } from '../../services/apps.service';
import { LabsWarmupService } from '../../services/labs-warmup.service';

/**
 * Applications: the things built in labs-service. A live one opens as a popup over this page (the router outlet). Its card
 * wakes labs-service as soon as it is about to be used (pointer, focus or touch), so the app is not cold when it opens.
 */
@Component({
  selector: 'app-apps-page',
  standalone: true,
  imports: [HeaderComponent, RouterLink, RouterOutlet],
  templateUrl: './apps-page.component.html',
  styleUrl: './apps-page.component.scss',
})
export class AppsPageComponent {
  readonly apps = inject(AppsService).getApps();
  readonly labs = inject(LabsWarmupService);
}
