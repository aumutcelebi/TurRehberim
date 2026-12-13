import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Coords } from '../location';
import { colors } from '../theme';
import { describeWeather, fetchWeather, Weather } from '../weather';
import { Card, ErrorText, H2, Muted } from './ui';

const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export function WeatherCard({ coords, label }: { coords: Coords; label?: string }) {
  const [data, setData] = useState<Weather | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    fetchWeather(coords.lat, coords.lng).then(setData).catch((e) => setError(e.message));
  }, [coords.lat, coords.lng]);

  if (error) return <Card><ErrorText>{error}</ErrorText></Card>;
  if (!data) return <Card><ActivityIndicator color={colors.primary} /></Card>;

  const [desc, icon] = describeWeather(data.current.weather_code);
  return (
    <Card>
      {label ? <Muted>{label}</Muted> : null}
      <View style={styles.row}>
        <Text style={{ fontSize: 56 }}>{icon}</Text>
        <View>
          <Text style={styles.temp}>{Math.round(data.current.temperature_2m)}°</Text>
          <Text style={styles.desc}>{desc}</Text>
        </View>
      </View>
      <Muted>
        Hissedilen {Math.round(data.current.apparent_temperature)}° · Nem %{data.current.relative_humidity_2m} · Rüzgar{' '}
        {Math.round(data.current.wind_speed_10m)} km/s
      </Muted>
      <H2>5 Günlük</H2>
      <View style={styles.days}>
        {data.daily.time.map((t, i) => (
          <View key={t} style={styles.day}>
            <Text style={styles.dayName}>{i === 0 ? 'Bugün' : DAYS[new Date(t).getDay()]}</Text>
            <Text style={{ fontSize: 24 }}>{describeWeather(data.daily.weather_code[i])[1]}</Text>
            <Text style={styles.dayTemp}>
              {Math.round(data.daily.temperature_2m_max[i])}° / {Math.round(data.daily.temperature_2m_min[i])}°
            </Text>
            <Text style={styles.rain}>💧%{data.daily.precipitation_probability_max[i] ?? 0}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  temp: { color: colors.text, fontSize: 48, fontWeight: '800' },
  desc: { color: colors.muted, fontSize: 16 },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 4 },
  dayName: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  dayTemp: { color: colors.text, fontSize: 12, fontWeight: '600' },
  rain: { color: colors.muted, fontSize: 11 },
});
