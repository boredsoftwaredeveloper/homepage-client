/** One entry on the Applications page. */
export interface AppEntry {
  slug: string;
  name: string;
  tagline: string;
  /** Material icon name. */
  icon: string;
  /** `live` apps open; `soon` apps are listed so people can see what is coming. */
  status: 'live' | 'soon';
  /** Where a live app opens. */
  route?: string;
}
