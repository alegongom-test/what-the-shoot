import polygonClipping from 'polygon-clipping';
import type { Geom, MultiPolygon as PCMultiPolygon } from 'polygon-clipping';
import { area, cleanRing, rectRing, signedArea } from './geometry';
import type { MultiPolygon, Ring } from './schema';

/**
 * The footprint is the outline of the base plan (the "solar"), built by boolean ops:
 * start from an X×Y rectangle, then add or remove pieces to get any polygon.
 */

const close = (r: Ring): Ring => (r.length ? [...r, r[0]!] : r);

function toPC(mp: MultiPolygon): PCMultiPolygon {
  return mp.map((poly) => poly.map(close)) as PCMultiPolygon;
}

function fromPC(mp: PCMultiPolygon): MultiPolygon {
  const out: MultiPolygon = [];
  for (const poly of mp) {
    const rings = poly
      .map((r) => cleanRing(r.slice(0, -1) as Ring))
      .filter((r) => r.length >= 3 && area(r) > 1e-9);
    if (!rings.length) continue;
    // Normalise orientation: outer CCW, holes CW.
    const [outer, ...holes] = rings;
    out.push([
      signedArea(outer!) < 0 ? [...outer!].reverse() : outer!,
      ...holes.map((h) => (signedArea(h) > 0 ? [...h].reverse() : h)),
    ]);
  }
  return out;
}

export function rectFootprint(width: number, depth: number, x = 0, y = 0): MultiPolygon {
  return [[rectRing(x, y, width, depth)]];
}

export function addShape(fp: MultiPolygon, shape: Ring): MultiPolygon {
  if (!fp.length) return fromPC([[close(shape)]] as PCMultiPolygon);
  return fromPC(polygonClipping.union(toPC(fp) as Geom, [close(shape)] as Geom));
}

export function subtractShape(fp: MultiPolygon, shape: Ring): MultiPolygon {
  if (!fp.length) return fp;
  return fromPC(polygonClipping.difference(toPC(fp) as Geom, [close(shape)] as Geom));
}

export function footprintArea(fp: MultiPolygon): number {
  return fp.reduce((s, poly) => s + area(poly[0]!) - poly.slice(1).reduce((h, r) => h + area(r), 0), 0);
}

/** Move one vertex of the footprint. Indexes: polygon, ring, vertex. */
export function moveFootprintVertex(
  fp: MultiPolygon,
  polyIdx: number,
  ringIdx: number,
  vertIdx: number,
  p: [number, number],
): MultiPolygon {
  const next = fp.map((poly, pi) =>
    poly.map((ring, ri) => ring.map((v, vi) => (pi === polyIdx && ri === ringIdx && vi === vertIdx ? p : v))),
  );
  // Re-run a union on itself to resolve any self-intersection the move introduced.
  return fromPC(polygonClipping.union(toPC(next) as Geom));
}
