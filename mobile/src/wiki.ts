// Wikipedia GeoSearch: bulunulan konumun çevresindeki tarihi/kültürel yerler + görseller.
import { distanceKm } from './location';

export type Place = {
  pageid: number;
  title: string;
  extract: string;
  thumbnail?: string;
  distanceKm?: number;
  url: string;
  lang: string;
};

const qs = (p: Record<string, string>) =>
  Object.entries(p)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

async function search(lang: string, lat: number, lng: number): Promise<Place[]> {
  const url =
    `https://${lang}.wikipedia.org/w/api.php?` +
    qs({
      action: 'query',
      format: 'json',
      origin: '*',
      generator: 'geosearch',
      ggscoord: `${lat}|${lng}`,
      ggsradius: '10000',
      ggslimit: '20',
      prop: 'pageimages|extracts|coordinates',
      piprop: 'thumbnail',
      pithumbsize: '600',
      exintro: '1',
      explaintext: '1',
      exsentences: '4',
      exlimit: 'max',
    });
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  const pages: any[] = Object.values(data?.query?.pages ?? {});
  return pages
    .filter((p) => p.extract)
    .map((p) => ({
      pageid: p.pageid,
      title: p.title,
      extract: p.extract,
      thumbnail: p.thumbnail?.source,
      distanceKm: p.coordinates?.[0] ? distanceKm({ lat, lng }, { lat: p.coordinates[0].lat, lng: p.coordinates[0].lon }) : undefined,
      url: `https://${lang}.wikipedia.org/?curid=${p.pageid}`,
      lang,
    }));
}

export async function fetchNearbyPlaces(lat: number, lng: number): Promise<Place[]> {
  let places = await search('tr', lat, lng);
  if (places.length < 5) {
    const en = await search('en', lat, lng);
    places = [...places, ...en.filter((e) => !places.some((p) => p.title === e.title))];
  }
  // Önce görseli olanlar, sonra mesafeye göre
  return places.sort((a, b) => {
    if (!!a.thumbnail !== !!b.thumbnail) return a.thumbnail ? -1 : 1;
    return (a.distanceKm ?? 99) - (b.distanceKm ?? 99);
  });
}
