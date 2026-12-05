/**
 * Panneau coulissant en bas d'écran (deux positions : réduit / déplié),
 * réalisé avec Animated + PanResponder (aucune dépendance native en plus).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePalette } from '../providers/SettingsProvider';

interface Props {
  /** Hauteur visible quand le panneau est réduit. */
  collapsedHeight: number;
  /** Fraction de l'écran occupée une fois déplié. */
  expandedRatio?: number;
  /** Position demandée par le parent (change => anime). */
  expanded?: boolean;
  onExpandedChange?: (v: boolean) => void;
  children: ReactNode;
}

export function SlidingPanel({ collapsedHeight, expandedRatio = 0.62, expanded = false, onExpandedChange, children }: Props) {
  const p = usePalette();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fullHeight = Math.round(height * expandedRatio);
  const collapsedY = Math.max(0, fullHeight - collapsedHeight - insets.bottom);
  const y = useRef(new Animated.Value(expanded ? 0 : collapsedY)).current;
  const [isExpanded, setIsExpanded] = useState(expanded);
  const current = useRef(expanded ? 0 : collapsedY);

  const snap = (toExpanded: boolean) => {
    const to = toExpanded ? 0 : collapsedY;
    current.current = to;
    Animated.spring(y, { toValue: to, useNativeDriver: true, bounciness: 4, speed: 16 }).start();
    if (toExpanded !== isExpanded) {
      setIsExpanded(toExpanded);
      onExpandedChange?.(toExpanded);
    }
  };

  useEffect(() => {
    snap(expanded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, collapsedY]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => y.setValue(Math.min(collapsedY, Math.max(0, current.current + g.dy))),
        onPanResponderRelease: (_, g) => {
          const pos = current.current + g.dy;
          if (g.vy < -0.5) snap(true);
          else if (g.vy > 0.5) snap(false);
          else snap(pos < collapsedY / 2);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [collapsedY, isExpanded],
  );

  return (
    <Animated.View
      style={[
        styles.panel,
        { height: fullHeight + insets.bottom, paddingBottom: insets.bottom, backgroundColor: p.surface, shadowColor: p.shadow, transform: [{ translateY: y }] },
      ]}
    >
      <View {...pan.panHandlers}>
        <Pressable
          onPress={() => snap(!isExpanded)}
          accessibilityRole="button"
          accessibilityLabel={isExpanded ? 'Réduire le panneau' : 'Déplier le panneau'}
          style={styles.handleZone}
        >
          <View style={[styles.handle, { backgroundColor: p.border }]} />
        </Pressable>
      </View>
      <View style={styles.content}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    elevation: 16,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
  },
  handleZone: { alignItems: 'center', paddingVertical: 10 },
  handle: { width: 44, height: 5, borderRadius: 3 },
  content: { flex: 1, paddingHorizontal: 16 },
});
