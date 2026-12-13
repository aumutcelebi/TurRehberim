// Open-Meteo: ücretsiz, API anahtarı gerektirmez.
const CODES: Record<number, [string, string]> = {
  0: ['Açık', '☀️'],
  1: ['Az bulutlu', '🌤️'],
  2: ['Parçalı bulutlu', '⛅'],
  3: ['Kapalı', '☁️'],
  45: ['Sisli', '🌫️'],
  48: ['Kırağılı sis', '🌫️'],
  51: ['Hafif çisenti', '🌦️'],
  53: ['Çisenti', '🌦️'],
  55: ['Yoğun çisenti', '🌧️'],
  61: ['Hafif yağmur', '🌦️'],
  63: ['Yağmurlu', '🌧️'],
  65: ['Şiddetli yağmur', '🌧️'],
  71: ['Hafif kar', '🌨️'],
  73: ['Karlı', '🌨️'],
  75: ['Yoğun kar', '❄️'],
  80: ['Hafif sağanak', '🌦️'],
  81: ['Sağanak', '🌧️'],
  82: ['Şiddetli sağanak', '⛈️'],
  95: ['Gök gürültülü fırtına', '⛈️'],
  96: ['Dolulu fırtına', '⛈️'],
  99: ['Dolulu fırtına', '⛈️'],
};

export const describeWeather = (code: number) => CODES[code] ?? ['Bilinmiyor', '🌡️'];

export type Weather = {
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    weather_code: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
  };
};

export async function fetchWeather(lat: number, lng: number): Promise<Weather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=auto&forecast_days=5';
  const res = await fetch(url);
  if (!res.ok) throw new Error('Hava durumu alınamadı');
  return res.json();
}
