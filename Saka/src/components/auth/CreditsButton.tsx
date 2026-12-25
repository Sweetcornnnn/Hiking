import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop, Circle, Line, Rect, G } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CREDITS_SECTIONS, type CreditLink } from '../../data/credits';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { FULLSCREEN_MODAL_PROPS } from '../ModalScrim';

const GOLD = '#C9A96E';
const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

const styles = StyleSheet.create({ anchor: { position: 'absolute', width: 0, height: 0 } });

const CREDITS_TITLE = 'Credits';
const CREDITS_FOOTER = 'Content remains the property of its respective owners.';
const CREDITS_BLURB = 'Credits for app contributions and references used during SAKA’s development. Tap a link to visit its source.';

const HOUSE_X = 352;     // x position on the NEAR ridge (scene units), beside the mountain
const PLANE_H = 22;      // plane height before screen scaling
const PLANE_RATIO = 40 / 24;
const PLANE_REST_DEG = -8; // nose slightly up while it rests on the ridge
const PLANE_HOVER = 4;     // gap between the plane and the ridge
const FLIGHT_MS = 5400;

function PaperPlaneIcon({ height }: { height: number }) {
  const width = height * PLANE_RATIO;
  return (
    <Svg width={width} height={height} viewBox="0 0 40 24">
      <Path d="M2 2 L38 12 L11 12 Z" fill="#F3DDA8" />
      <Path d="M2 22 L38 12 L11 12 Z" fill={GOLD} />
      <Path d="M11 12 L26 12 L17 20 Z" fill="#B8955A" />
      <Path
        d="M2 2 L38 12 L2 22 L11 12 Z"
        fill="none"
        stroke="#FFF4D8"
        strokeOpacity={0.5}
        strokeWidth={0.6}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Points along a lazy glide: cruises across the top, weaves once, dives through the middle, then levels out onto the ridge. */
function buildFlightPath(x0: number, y0: number, x1: number, y1: number, amp: number) {
  const N = 48;
  const pts: { t: number; x: number; y: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const e = t * t * (3 - 2 * t); // starts and ends level, so it cruises along the top before diving
    pts.push({
      t,
      x: x0 + (x1 - x0) * t,
      y: y0 + (y1 - y0) * e + amp * Math.sin(2 * Math.PI * t) * (1 - t),
    });
  }
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(N, i + 1)];
    const tangent = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    const k = Math.min(1, Math.max(0, (p.t - 0.88) / 0.12));
    const s = k * k * (3 - 2 * k);
    return { ...p, deg: tangent + (PLANE_REST_DEG - tangent) * s };
  });
}

type PlanePhase = 'idle' | 'flying' | 'landed';

/**
 * The credits button: a paper plane. First it glides in from the top of the screen (phase "flying"),
 * then it rests on the ridge, hovering and pinging (phase "landed"). It is one element the whole
 * time, so what you see landing is exactly the button you can tap.
 * `start` is where the flight begins, relative to the resting spot.
 */
function CreditsPlane({
  px, py, h, phase, start, onLanded, onPress,
}: {
  px: number;
  py: number;
  h: number;
  phase: PlanePhase;
  start: { x: number; y: number } | null;
  onLanded: () => void;
  onPress: () => void;
}) {
  const w = h * PLANE_RATIO;
  const ringSize = w * 1.7;
  const restY = -(PLANE_HOVER + h / 2); // plane centre, relative to the anchor on the ridge
  const fly = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const beckon = useRef(new Animated.Value(0)).current;
  const label = useRef(new Animated.Value(0)).current;

  const path = React.useMemo(
    () => (start ? buildFlightPath(start.x, start.y, 0, 0, -Math.max(24, Math.abs(start.y) * 0.07)) : null),
    [start?.x, start?.y],
  );
  const ts = path ? path.map((p) => p.t) : [];
  const trail = path ? path.filter((_, i) => i > 1 && i < path.length - 2 && i % 3 === 0) : [];

  // Flight
  useEffect(() => {
    if (phase !== 'flying') return;
    const anim = Animated.timing(fly, { toValue: 1, duration: FLIGHT_MS, easing: Easing.linear, useNativeDriver: true });
    anim.start(({ finished }) => {
      if (finished) onLanded();
    });
    const safety = setTimeout(onLanded, FLIGHT_MS + 800); // never leave the button stuck in the air
    return () => {
      anim.stop();
      clearTimeout(safety);
    };
  }, [phase]);

  // Resting
  useEffect(() => {
    if (phase !== 'landed') return;
    fly.setValue(1);
    Animated.timing(label, { toValue: 1, duration: 600, useNativeDriver: true }).start();
    const hover = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    const ping = Animated.loop(
      Animated.timing(beckon, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true })
    );
    hover.start();
    ping.start();
    return () => {
      hover.stop();
      ping.stop();
    };
  }, [phase]);

  const flightStyle = path
    ? {
        opacity: fly.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 1, 1] }),
        transform: [
          { translateX: fly.interpolate({ inputRange: ts, outputRange: path.map((p) => p.x) }) },
          { translateY: fly.interpolate({ inputRange: ts, outputRange: path.map((p) => p.y) }) },
          // the resting tilt is applied inside, so the flight rotates relative to it
          { rotate: fly.interpolate({ inputRange: ts, outputRange: path.map((p) => `${p.deg - PLANE_REST_DEG}deg`) }) },
          { scale: fly.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0.6, 1.12, 1] }) },
        ],
      }
    : null;

  return (
    <View
      pointerEvents={phase === 'landed' ? 'box-none' : 'none'}
      style={[styles.anchor, { left: px, top: py, zIndex: phase === 'idle' ? Math.round(py) : 999, opacity: phase === 'idle' ? 0 : 1 }]}
    >
      {/* sparkles left behind in the air */}
      {phase === 'flying'
        ? trail.map((p, i) => (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: p.x - 2,
                top: restY + p.y - 2,
                width: i % 2 ? 3 : 4,
                height: i % 2 ? 3 : 4,
                borderRadius: 2,
                backgroundColor: i % 3 === 0 ? '#FFF4D8' : GOLD,
                opacity: fly.interpolate({ inputRange: [p.t, p.t + 0.012, p.t + 0.22], outputRange: [0, 0.8, 0], extrapolate: 'clamp' }),
              }}
            />
          ))
        : null}

      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: -ringSize / 2,
          top: restY - ringSize / 2,
          width: ringSize,
          height: ringSize,
          borderRadius: ringSize / 2,
          borderWidth: 1,
          borderColor: GOLD,
          opacity: beckon.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] }),
          transform: [{ scale: beckon.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1.5] }) }],
        }}
      />
      {/* soft shadow on the ridge, shrinking as the plane hovers up */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: -w * 0.3,
          top: -2,
          width: w * 0.6,
          height: 4,
          borderRadius: 2,
          backgroundColor: 'rgba(0,0,0,0.35)',
          opacity: Animated.multiply(label, bob.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0.5] })),
          transform: [{ scaleX: bob.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }) }],
        }}
      />
      <Animated.Text
        pointerEvents="none"
        style={[creditsStyles.houseLabel, { top: -(h + PLANE_HOVER) - 22, opacity: label }]}
      >
        {CREDITS_TITLE}
      </Animated.Text>

      <Animated.View
        pointerEvents="box-none"
        style={[{ position: 'absolute', left: -w / 2, top: -(h + PLANE_HOVER), width: w, height: h }, flightStyle]}
      >
        <Pressable
          onPress={onPress}
          disabled={phase !== 'landed'}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel="Show credits"
          style={{ width: w, height: h }}
        >
          <Animated.View
            style={{
              transform: [
                { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) },
                { rotate: bob.interpolate({ inputRange: [0, 1], outputRange: [`${PLANE_REST_DEG}deg`, `${PLANE_REST_DEG + 5}deg`] }) },
              ],
            }}
          >
            <PaperPlaneIcon height={h} />
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
//  Credits screen: full screen, opens from the house. Shows the people whose
//  content is used in the app. Edit CREDITS_SECTIONS above to change who appears.
// ─────────────────────────────────────────────────────────────────────────
function LinkIcon({ kind, color }: { kind: CreditLink['kind']; color: string }) {
  const common = { stroke: color, strokeWidth: 1.2, fill: 'none' as const };
  return (
    <Svg width={14} height={14} viewBox="0 0 14 14">
      {kind === 'youtube' ? (
        <>
          <Rect x={1} y={3} width={12} height={8} rx={2.5} {...common} />
          <Path d="M5.7 5.2 L9 7 L5.7 8.8 Z" fill={color} />
        </>
      ) : kind === 'facebook' ? (
        <>
          <Circle cx={7} cy={7} r={6} {...common} />
          <Path
            d="M7.8 12 V7.6 H9.2 L9.4 6 H7.8 V5.1 C7.8 4.6 8 4.4 8.6 4.4 H9.4 V3 C9.2 3 8.7 2.9 8.2 2.9 C6.9 2.9 6.2 3.6 6.2 4.9 V6 H4.9 V7.6 H6.2 V12 Z"
            fill={color}
          />
        </>
      ) : (
        <>
          <Circle cx={7} cy={7} r={6} {...common} />
          <Path d="M7 1 C4.4 3.4 4.4 10.6 7 13 C9.6 10.6 9.6 3.4 7 1 Z" {...common} />
          <Line x1={1} y1={7} x2={13} y2={7} stroke={color} strokeWidth={1.2} />
        </>
      )}
    </Svg>
  );
}

const LINK_KIND_NAME: Record<CreditLink['kind'], string> = {
  youtube: 'YouTube',
  facebook: 'Facebook page',
  website: 'Website',
};

function CreditsScreen({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const colors = useThemeStore((state) => state.colors);
  const ui = React.useMemo(() => createStyles(colors), [colors]);

  // A flat list so each section title can stick to the top while scrolling
  const rows: React.ReactNode[] = [
    <Text key="intro" style={ui.blurb}>{CREDITS_BLURB}</Text>,
  ];
  const sticky: number[] = [];
  CREDITS_SECTIONS.forEach((section) => {
    sticky.push(rows.length);
    rows.push(
      <View key={section.title} style={ui.section}>
        <Text style={ui.sectionTitle} accessibilityRole="header">{section.title}</Text>
      </View>,
    );
    section.items.forEach((item, i) => {
      rows.push(
        <View key={`${section.title}:${i}`} style={[ui.entry, i > 0 && ui.divided]}>
          <Text style={ui.name}>{item.name}</Text>
          {item.org ? <Text style={ui.org}>{item.org}</Text> : null}
          <Text style={ui.work}>{item.work}</Text>
          {item.links.map((link) => (
            <Pressable
              key={link.url}
              onPress={() => { Linking.openURL(link.url).catch(() => {}); }}
              accessibilityRole="link"
              accessibilityLabel={`${LINK_KIND_NAME[link.kind]}: ${link.label}`}
              style={({ pressed }) => [ui.link, pressed && ui.pressed]}
            >
              <LinkIcon kind={link.kind} color={colors.accent} />
              <Text style={ui.linkText} numberOfLines={2}>{link.label}</Text>
              <Text style={ui.arrow}>{'\u2197'}</Text>
            </Pressable>
          ))}
        </View>,
      );
    });
  });
  rows.push(<Text key="footer" style={ui.footer}>{CREDITS_FOOTER}</Text>);

  return (
    <Modal {...FULLSCREEN_MODAL_PROPS} visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[ui.screen, { paddingTop: insets.top }]}>
        <View style={ui.bar}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close credits"
            style={({ pressed }) => [ui.back, pressed && ui.pressed]}
          >
            <Svg width={18} height={18} viewBox="0 0 14 14">
              <Path d="M9 1.5 L3.5 7 L9 12.5" stroke={colors.accent} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>
          <Text style={ui.title} accessibilityRole="header">{CREDITS_TITLE}</Text>
          <View style={ui.back2} />
        </View>
        <ScrollView
          stickyHeaderIndices={sticky}
          contentContainerStyle={[ui.list, { paddingBottom: insets.bottom + 32 }]}
          showsVerticalScrollIndicator={false}
        >
          {rows}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Paper plane in the top-right corner; flies in, rests, and opens the credits. */
export default function CreditsButton() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<PlanePhase>('flying');
  const [open, setOpen] = useState(false);
  const h = 26;
  const px = width - (h * PLANE_RATIO) / 2 - 24;
  const py = height - insets.bottom - 24;
  return (
    <>
      <CreditsPlane px={px} py={py} h={h} phase={phase} start={{ x: -px - 40, y: -height * 0.5 }}
        onLanded={() => setPhase('landed')} onPress={() => setOpen(true)} />
      <CreditsScreen visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const creditsStyles = StyleSheet.create({
  houseLabel: {
    position: 'absolute',
    left: -30,
    top: -46,
    width: 60,
    textAlign: 'center',
    color: GOLD,
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
});

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
    back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    back2: { width: 44 },
    pressed: { opacity: 0.65 },
    title: { flex: 1, textAlign: 'center', color: colors.text, fontFamily: SERIF, fontSize: 24, fontWeight: '700' },
    list: { paddingHorizontal: 24 },
    blurb: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, paddingTop: 18, paddingBottom: 6 },
    section: { backgroundColor: colors.background, paddingTop: 16, paddingBottom: 10 },
    sectionTitle: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase' },
    entry: { paddingVertical: 18 },
    divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    name: { color: colors.text, fontFamily: SERIF, fontSize: 17, fontWeight: '700' },
    org: { color: colors.textMuted, fontSize: 12.5, marginTop: 3 },
    work: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 4 },
    link: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 6 },
    linkText: { flexShrink: 1, color: colors.accent, fontSize: 14, fontWeight: '600' },
    arrow: { color: colors.textMuted, fontSize: 14 },
    footer: { color: colors.textMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 16 },
  });
}