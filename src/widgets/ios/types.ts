/** Props for the iOS widgets: small, JSON-safe, images as files in the shared App Group folder. */
export type IosWidgetProps = {
  signedIn: boolean;
  updated: string;
  next: { title: string; time: string } | null;
  airing: { time: string; until: string } | null;
  alerts: { name: string; level: 'low' | 'out' | 'forecast'; image: string | null }[];
  low: number;
  out: number;
  rooms: {
    id: string;
    name: string;
    items: number;
    low: number;
    out: number;
    image: string | null;
  }[];
};
