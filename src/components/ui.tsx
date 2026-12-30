// Piezas de interfaz reutilizables: botón, campos de texto, tarjeta y barra de progreso
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { forwardRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import type { IconName } from '@/constants/learning';
import { colors, radius, shadow, space, TOUCH_MIN, type } from '@/constants/theme';
import { useKeyboardAware } from './KeyboardAware';
import { useI18n } from '@/i18n';

/**
 * Jerarquía de acciones:
 *  · primary   — la acción principal de la pantalla (una sola, azul relleno)
 *  · secondary — alternativas (contorno azul)
 *  · ghost     — acciones terciarias (solo texto: cerrar, ahora no…)
 *  · danger    — destructivas (eliminar, salir de la sesión)
 *  · success   — continuar tras un acierto (feedback)
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

interface ButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: ButtonVariant;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
}

const VARIANTS: Record<ButtonVariant, { bg: string; fg: string; edge: string; border?: string }> = {
  primary: { bg: colors.primary, fg: colors.onPrimary, edge: colors.primaryDark },
  secondary: { bg: colors.surface, fg: colors.primary, edge: colors.primary, border: colors.primary },
  ghost: { bg: 'transparent', fg: colors.primary, edge: 'transparent' },
  danger: { bg: colors.secondary, fg: colors.onPrimary, edge: '#8E0B21' },
  success: { bg: colors.success, fg: colors.onPrimary, edge: '#0F5A2B' },
};

// Botón con estado de carga. El borde inferior más oscuro le da relieve (sin degradados).
export function Button({ title, onPress, disabled, loading, variant = 'primary', icon, style, accessibilityHint, testID }: ButtonProps) {
  const v = VARIANTS[variant];
  const flat = variant === 'ghost';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: v.bg, borderBottomColor: v.edge, opacity: disabled ? 0.45 : 1 },
        v.border ? { borderWidth: 2, borderBottomWidth: 4, borderColor: v.border } : null,
        flat && styles.flat,
        pressed && !disabled && (flat ? styles.flatPressed : styles.pressed),
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.buttonContent}>
          {icon && <MaterialCommunityIcons name={icon} size={20} color={v.fg} />}
          <Text style={[styles.buttonText, { color: v.fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

// Campo de texto con etiqueta. Al enfocarse se desplaza para no quedar bajo el teclado.
export const Field = forwardRef<TextInput, TextInputProps & { label: string; right?: ReactNode; error?: string | null; hint?: string }>(function Field(
  { label, right, onFocus, style, error, hint, ...props },
  ref,
) {
  const { scrollToFocused } = useKeyboardAware();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.muted}
          style={[styles.input, right ? styles.inputWithRight : null, error ? styles.inputError : null, style]}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          onFocus={(e) => {
            scrollToFocused();
            onFocus?.(e);
          }}
          {...props}
        />
        {right}
      </View>
      {error ? (
        <Text style={styles.fieldError} accessibilityLiveRegion="polite">{error}</Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
});

// Contraseña con botón de ojo para mostrarla u ocultarla
export const PasswordField = forwardRef<TextInput, Omit<TextInputProps, 'secureTextEntry'> & { label: string; error?: string | null; hint?: string }>(
  function PasswordField(props, ref) {
    const { t } = useI18n();
    const [visible, setVisible] = useState(false);
    return (
      <Field
        ref={ref}
        {...props}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType={props.textContentType ?? 'password'}
        right={
          <Pressable
            onPress={() => setVisible((v) => !v)}
            hitSlop={8}
            style={styles.eye}
            accessibilityRole="button"
            accessibilityLabel={visible ? t('auth.hidePassword') : t('auth.showPassword')}
            accessibilityState={{ checked: visible }}
          >
            <MaterialCommunityIcons name={visible ? 'eye-off-outline' : 'eye-outline'} size={24} color={colors.muted} />
          </Pressable>
        }
      />
    );
  },
);

// Contenedor blanco con borde redondeado
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// Barra de progreso horizontal (value entre 0 y 1)
export function ProgressBar({ value, color = colors.gold, height = 10, track = colors.border }: {
  value: number;
  color?: string;
  height?: number;
  track?: string;
}) {
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <View
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: track }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
    >
      <View style={{ width: `${pct}%`, height: '100%', borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  pressed: { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
  flat: { borderBottomWidth: 0, minHeight: TOUCH_MIN },
  flatPressed: { backgroundColor: colors.selected },
  buttonContent: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  buttonText: { fontSize: 16, fontWeight: '800' },
  field: { marginBottom: space.md },
  label: { color: colors.text, fontWeight: '600', marginBottom: 6 },
  fieldError: { color: colors.error, fontWeight: '600', marginTop: space.xs },
  fieldHint: { ...type.caption, marginTop: space.xs },
  inputError: { borderColor: colors.error, borderWidth: 2 },
  inputRow: { justifyContent: 'center' },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 50,
    fontSize: 16,
    color: colors.text,
  },
  inputWithRight: { paddingRight: 56 },
  // Área táctil de 48x48 (mínimo recomendado de accesibilidad)
  eye: { position: 'absolute', right: 2, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow,
    shadowOpacity: 0.06,
    elevation: 1,
  },
  track: { overflow: 'hidden', width: '100%' },
});
