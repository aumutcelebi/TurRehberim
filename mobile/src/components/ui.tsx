import { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewProps,
} from 'react-native';
import { colors, radius } from '../theme';

type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  big?: boolean;
};

export function Button({ title, onPress, variant = 'primary', loading, disabled, big }: ButtonProps) {
  const bg = { primary: colors.primary, secondary: colors.cardAlt, danger: colors.danger, ghost: 'transparent' }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: colors.border },
        big && { paddingVertical: 18 },
      ]}
    >
      {loading ? <ActivityIndicator color={colors.text} /> : <Text style={[styles.buttonText, big && { fontSize: 18 }]}>{title}</Text>}
    </Pressable>
  );
}

export function Input({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.muted} style={[styles.input, style]} {...props} />
    </View>
  );
}

export function Card({ style, ...props }: ViewProps) {
  return <View style={[styles.card, style]} {...props} />;
}

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={styles.screen}>{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export const H1 = ({ children }: { children: ReactNode }) => <Text style={styles.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text style={styles.h2}>{children}</Text>;
export const Muted = ({ children }: { children: ReactNode }) => <Text style={styles.muted}>{children}</Text>;
export const ErrorText = ({ children }: { children: ReactNode }) =>
  children ? <Text style={{ color: colors.danger }}>{children}</Text> : null;

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { key: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={styles.tabs}>
      {options.map((o) => (
        <Pressable key={o.key} onPress={() => onChange(o.key)} style={[styles.tab, value === o.key && { backgroundColor: colors.primary }]}>
          <Text style={[styles.tabText, value === o.key && { color: colors.text }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 14, backgroundColor: colors.bg, flexGrow: 1 },
  button: { paddingVertical: 14, paddingHorizontal: 18, borderRadius: radius, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.text, fontWeight: '700', fontSize: 16 },
  label: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  input: { backgroundColor: colors.card, color: colors.text, borderRadius: radius, padding: 14, fontSize: 16, borderWidth: 1, borderColor: colors.border },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.border },
  h1: { color: colors.text, fontSize: 26, fontWeight: '800' },
  h2: { color: colors.text, fontSize: 18, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  tabs: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius, padding: 4, gap: 4 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radius - 4, alignItems: 'center' },
  tabText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
});
