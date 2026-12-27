/** Graphics settings. Only 'low' is light enough for most phones; 'auto' picks by device. */
export type QualityId = 'low' | 'medium' | 'high';

export interface Quality {
  id: QualityId;
  /** Rounded furniture and detailed surfaces. */
  hd: boolean;
  /** Bump and roughness maps, and physically based shading (off: only colour, plain lighting). */
  detail: boolean;
  /** 'live': characters cast shadows; 'static': only the map, drawn once. */
  shadows: 'live' | 'static';
  shadowSize: number;
  /** Lamps lit at the same time (the closest ones). */
  lights: number;
  /** Upper limit of the device pixel ratio. */
  pixelRatio: number;
  antialias: boolean;
  particles: number;
  decals: number;
  /** Bits of broken things lying around at the same time. */
  debris: number;
}

export const QUALITY: Record<QualityId, Quality> = {
  low: { id: 'low', hd: false, detail: false, shadows: 'static', shadowSize: 1024, lights: 2, pixelRatio: 1, antialias: false, particles: 250, decals: 60, debris: 25 },
  medium: { id: 'medium', hd: false, detail: true, shadows: 'live', shadowSize: 2048, lights: 4, pixelRatio: 1.5, antialias: true, particles: 600, decals: 150, debris: 60 },
  high: { id: 'high', hd: true, detail: true, shadows: 'live', shadowSize: 4096, lights: 8, pixelRatio: 2, antialias: true, particles: 1200, decals: 300, debris: 120 },
};

export const isTouch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const autoQuality = (): QualityId => (isTouch() ? 'low' : 'medium');
