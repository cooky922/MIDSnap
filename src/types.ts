export type FilterPreset = 'none' | 'sunny' | 'film' | 'bw' | 'coral' | 'lagoon';

export interface FrameItem {
  id: number;
  name: string;
  tag: string;
  slotCount: number;
  bytes: number;
  refCount: number;
  svgUrl: string;
  createdAt: number;
  updatedAt: number;
}

export interface PhotoItem {
  id: number;
  name: string;
  mime: string;
  bytes: number;
  refCount: number;
  url: string;
  createdAt: number;
}

export interface StripSlotDto {
  rowIdx: number;
  photoId: number | null;
  photoUrl: string | null;
  z: number;
  ox: number;
  oy: number;
}

export interface StripItem {
  id: string; // uid
  dbId: number;
  code: string;
  title: string;
  frameId: number;
  frameName: string;
  frameTag: string;
  frameSvgUrl: string | null;
  filterPreset: FilterPreset;
  caption: string;
  photoCount: number;
  slots: StripSlotDto[];
  thumbUrl: string;
  dl: number;
  pr: number;
  em: number;
  done: boolean;
  requestedCopies: number;
  lastDl: number | null;
  lastPr: number | null;
  link: string | null;
  linkExp: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface PrintDetails {
  paper: string;
  quality: string;
  borderless: boolean;
  fmt: string;
  copies: number;
}

export interface LogItem {
  id: number;
  stripUid: string;
  code: string;
  title: string;
  ts: number;
  frameName: string;
  frameTag: string;
  photoCount: number;
  downloads: number;
  prints: number;
  requestedCopies: number;
  done: boolean;
  downloadTimes: number[];
  printTimes: number[];
  printDetails: PrintDetails | null;
  thumbUrl: string;
}

export interface CacheStats {
  frames: {
    total: number;
    referenced: number;
    unreferenced: number;
    totalBytes: number;
    unreferencedBytes: number;
  };
  photos: {
    total: number;
    referenced: number;
    unreferenced: number;
    totalBytes: number;
    unreferencedBytes: number;
  };
  strips: { total: number };
  slots: { total: number };
  shareLinks: { active: number; expired: number };
  photoLog: { total: number };
}

export interface ShareConfig {
  ready: boolean;
  emailReady?: boolean;
  hours: number;
  max: number;
}

export interface BootstrapResponse {
  frames: FrameItem[];
  photos: PhotoItem[];
  midsnapped: StripItem[];
  log: LogItem[];
  cache: CacheStats;
  share: ShareConfig;
}

export interface StudioSlot {
  photoId: number | null;
  blob: Blob | null;
  url: string | null;
  img: ImageBitmap | null;
  z: number;
  ox: number;
  oy: number;
}

export interface ParsedRect {
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
  px?: { X: number; Y: number; w: number; h: number };
}

export interface ParsedFrame {
  frameId: number | null;
  name: string;
  tag: string;
  svgBlob: Blob;
  img: HTMLImageElement;
  vw: number;
  vh: number;
  rects: ParsedRect[];
  rowCount: number;
}

export type AppTab = 'studio' | 'frames' | 'strips' | 'log' | 'settings';

export type DefaultFrameMode = 'last_used' | 'pinned' | 'clear';

export interface StudioFramePrefs {
  mode: DefaultFrameMode;
  pinnedFrameId: number | null;
  lastUsedFrameId: number | null;
}

export interface AuthUser {
  username: string;
}

export interface AuthStatus {
  authenticated: boolean;
  user: AuthUser | null;
  configured: boolean;
}

export interface PrintSettings {
  imageForm: 'png' | 'jpg';
  defaultCopies: number;
  paperType: 'glossy' | 'matte' | 'luster';
  quality: 'high' | 'standard';
  borderless: boolean;
  remindBeforePrinting: boolean;
}


