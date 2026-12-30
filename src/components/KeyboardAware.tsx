// ScrollView que nunca deja el campo activo debajo del teclado.
//
// Con edge-to-edge (obligatorio en Android desde Expo SDK 54) la ventana ya
// no se redimensiona sola al abrir el teclado, así que KeyboardAvoidingView
// no basta. Aquí se mide el teclado, se añade ese espacio al final del
// contenido y se desplaza hasta el campo enfocado (y el botón de debajo).
// Solo usa APIs de React Native: funciona en Expo Go y en el APK.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Espacio que se deja visible bajo el campo (cabe el botón de continuar)
const VISIBLE_BELOW_INPUT = 96;

const KeyboardAwareContext = createContext<{ scrollToFocused: () => void }>({ scrollToFocused: () => {} });

/** Los campos de texto lo llaman al enfocarse. */
export const useKeyboardAware = () => useContext(KeyboardAwareContext);

interface Props extends ScrollViewProps {
  children: ReactNode;
}

export function KeyboardAwareScrollView({ children, contentContainerStyle, onScroll, ...props }: Props) {
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const keyboardTop = useRef<number | null>(null); // coordenada Y del borde superior del teclado
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const insets = useSafeAreaInsets();

  // Desplaza lo justo para que el campo enfocado (y lo que tiene debajo) quede visible
  const scrollToFocused = useCallback(() => {
    const input = TextInput.State.currentlyFocusedInput();
    const top = keyboardTop.current;
    if (!input || top === null) return;
    input.measureInWindow((_x, y, _w, h) => {
      const overflow = y + h + VISIBLE_BELOW_INPUT - top;
      if (overflow > 0) scrollRef.current?.scrollTo({ y: scrollY.current + overflow, animated: true });
    });
  }, []);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e: KeyboardEvent) => {
      keyboardTop.current = e.endCoordinates.screenY;
      setKeyboardHeight(e.endCoordinates.height);
      // Espera a que se aplique el padding antes de medir
      setTimeout(scrollToFocused, Platform.OS === 'ios' ? 50 : 120);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      keyboardTop.current = null;
      setKeyboardHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [scrollToFocused]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = e.nativeEvent.contentOffset.y;
      onScroll?.(e);
    },
    [onScroll],
  );

  const ctx = useMemo(() => ({ scrollToFocused: () => setTimeout(scrollToFocused, 60) }), [scrollToFocused]);

  return (
    <KeyboardAwareContext.Provider value={ctx}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        contentContainerStyle={[
          contentContainerStyle,
          { paddingBottom: (keyboardHeight > 0 ? keyboardHeight : insets.bottom) + 24 },
        ]}
        {...props}
      >
        {children}
      </ScrollView>
    </KeyboardAwareContext.Provider>
  );
}

/** Altura actual del teclado (0 si está cerrado). Para pies de pantalla fijos. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e: KeyboardEvent) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
