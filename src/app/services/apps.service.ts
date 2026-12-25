import { Injectable } from '@angular/core';
import { AppEntry } from '../models/app-entry.model';

/**
 * The applications on the Applications page. New ideas from labs-service are added here: a `live` entry with a
 * `route`, or a `soon` entry to announce it.
 */
@Injectable({ providedIn: 'root' })
export class AppsService {
  getApps(): AppEntry[] {
    return [
      {
        slug: 'hisab-barabar',
        name: 'Hisab Barabar',
        tagline: 'Split expenses with friends. Try it as a guest, or sign in to keep your groups.',
        icon: 'payments',
        status: 'live',
        route: '/apps/hisab-barabar',
      },
      {
        slug: 'gitbulk',
        name: 'gitbulk',
        tagline: 'Run git across many repositories at once. A download for your machine.',
        icon: 'download',
        status: 'soon',
      },
      {
        slug: 'ideas-board',
        name: 'Ideas board',
        tagline: 'Suggest the next thing to build, and vote on what is already there.',
        icon: 'lightbulb',
        status: 'soon',
      },
    ];
  }
}
