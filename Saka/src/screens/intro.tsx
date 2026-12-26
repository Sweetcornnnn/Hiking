import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../store/authStore';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

const SUBTITLE = 'Central Panay Range: First Steps';
const QUOTE = '\u201CDon\u2019t look up at the mountain in awe.\nClimb it until the mountain looks up at you.\u201D';
const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });
const LOGO_GOLD = '#E6A42A'; // same as SakaLogo.png

// Outlines traced from SakaLogo.png (its 1000 x 1000 canvas)
const SHAPES: number[][] = [
  // ridge + S
  [306,428, 362,489, 499,250, 598,420, 646,359, 710,453, 691,475, 646,411, 595,476, 499,310, 371,537, 336,537, 348,520, 306,476, 252,560, 359,560, 291,680, 131,680, 177,613, 214,613, 189,652, 272,652, 300,591, 192,591],
  // first A and its hole
  [494,403, 495,683, 467,683, 464,635, 392,635, 364,681, 329,681],
  [464,512, 464,605, 409,604],
  // K
  [524,408, 554,459, 555,589, 652,465, 670,490, 610,568, 676,681, 638,681, 585,591, 555,636, 553,680, 524,680],
  // last A and its hole
  [725,474, 870,681, 829,681, 801,634, 722,634, 748,681, 705,681, 650,572],
  [724,527, 777,604, 704,604, 688,575],
];
const toPath = (p: number[]) =>
  p.reduce((d, v, i) => d + (i % 2 ? ` ${v}` : ` ${i ? 'L' : 'M'}${v}`), '') + ' Z';
// The logo's shape, used as a stencil (each A includes its hole)
const STENCIL = [[0], [1, 2], [3], [4, 5]].map((g) => g.map((i) => toPath(SHAPES[i])).join(' '));

// Pen strokes: only the S and the mountain line are drawn
const PEN: number[][] = [
  [196,613, 160,666, 283,666, 330,575, 222,575, 306,455, 355,510, 340,530],
  [345,525, 499,280, 598,448, 646,385, 700,465],
];
// A, K, A are stamped in together. These mark the middle of the three letters in the logo
const AKA = { x: 589, y: 555 };
const lengths = PEN.map((p) => {
  let sum = 0;
  for (let i = 2; i < p.length; i += 2) sum += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return Math.ceil(sum);
});
const TOTAL = lengths.reduce((a, b) => a + b, 0);
// Each stroke gets its own slice of the timeline, so the pen moves at one steady speed
const STROKES = PEN.map((p, i) => {
  const from = lengths.slice(0, i).reduce((a, b) => a + b, 0) / TOTAL;
  return { d: toPath(p).replace(' Z', ''), length: lengths[i], from, to: from + lengths[i] / TOTAL };
});
const AnimatedPath = Animated.createAnimatedComponent(Path);

export default function IntroScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const [authRestored, setAuthRestored] = useState(false);
  const [finished, setFinished] = useState(false);
  const navigating = useRef(false);

  const draw = useRef(new Animated.Value(0)).current;
  const stamp = useRef(new Animated.Value(0)).current;
  const thud = useRef(new Animated.Value(0)).current;
  const solid = useRef(new Animated.Value(0)).current;
  const punch = useRef(new Animated.Value(0)).current;
  const lines = useRef(new Animated.Value(0)).current;
  const quote = useRef(new Animated.Value(0)).current;
  const words = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const screen = useRef(new Animated.Value(1)).current;
  const grow = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let mounted = true;
    let anim: Animated.CompositeAnimation | null = null;
    void useAuthStore.getState().loadSession().finally(() => mounted && setAuthRestored(true));

    const to = (v: Animated.Value, toValue: number, duration: number, native = true) =>
      Animated.timing(v, { toValue, duration, easing: Easing.inOut(Easing.cubic), useNativeDriver: native });

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!mounted) return;
        if (reduce) {
          solid.setValue(1);
          [words, lines, quote].forEach((v) => v.setValue(1));
          anim = Animated.delay(1500);
        } else {
          anim = Animated.sequence([
            // 1. write the S and the mountain line
            Animated.timing(draw, { toValue: 1, duration: 3200, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
            // 2. stamp A K A all at once, with a small thud
            Animated.timing(stamp, { toValue: 1, duration: 280, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
            to(thud, 1, 70),
            to(thud, 0, 160),
            to(solid, 1, 200),
            // 3. the divider launches from the bottom edge, speeding up all the way
            Animated.timing(lines, { toValue: 1, duration: 420, easing: Easing.in(Easing.poly(4)), useNativeDriver: true }),
            // 4. hard landing: the line bursts wide and the screen jolts
            Animated.parallel([
              Animated.sequence([
                Animated.timing(punch, { toValue: 1, duration: 60, useNativeDriver: true }),
                Animated.spring(punch, { toValue: 0, stiffness: 600, damping: 11, mass: 0.6, useNativeDriver: true }),
              ]),
              Animated.sequence(
                [-1, 1, -0.7, 0.45, -0.2, 0].map((toValue) =>
                  Animated.timing(shake, { toValue, duration: 38, useNativeDriver: true })),
              ),
            ]),
            // 5. the words were there all along; only their invisibility wears off
            Animated.parallel([to(words, 1, 1100), to(quote, 1, 1100)]),
            Animated.delay(2500),
          ]);
        }
        anim.start(({ finished: done }) => done && setFinished(true));
      });

    return () => {
      mounted = false;
      anim?.stop();
    };
  }, []);

  useEffect(() => {
    if (!finished || !authRestored || navigating.current) return;
    navigating.current = true;
    if (!isAuthenticated) {
      // Login shows this same frame on top and scrolls it away
      router.replace({ pathname: '/Login', params: { from: 'intro' } });
      return;
    }
    // signed in: zoom in and fade, so Loading appears
    const move = (toValue: number, v: Animated.Value) =>
      Animated.timing(v, { toValue, duration: 800, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    Animated.parallel([move(3, grow), move(0, screen)]).start(() => router.replace('/Loading'));
  }, [finished, authRestored, isAuthenticated, router]);

  const size = Math.min(width, height, 600) * 0.3; // logo artwork width
  const box = { width: size, height: (size * 455) / 760 };
  const image = (size * 1000) / 760;

  return (
    <View style={styles.root}>
      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.center,
          {
            opacity: screen,
            transform: [
              { translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-10, 10] }) },
              { translateY: shake.interpolate({ inputRange: [-1, 1], outputRange: [6, -6] }) },
              { scale: grow },
            ],
          },
        ]}
      >
        <Animated.View
          style={[box, { transform: [{ translateY: thud.interpolate({ inputRange: [0, 1], outputRange: [0, 5] }) }] }]}
          accessibilityRole="image"
          accessibilityLabel="Saka"
        >
          {!finished && (
          <Animated.View style={{ opacity: solid.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
            <Svg width={box.width} height={box.height} viewBox="120 240 760 455">
              <Defs>
                <ClipPath id="drawn">
                  <Path d={STENCIL[0]} />
                </ClipPath>
              </Defs>
              <G clipPath="url(#drawn)">
                {STROKES.map((s) => (
                  <AnimatedPath
                    key={s.d}
                    d={s.d}
                    fill="none"
                    stroke={LOGO_GOLD}
                    strokeWidth={76}
                    strokeLinecap="square"
                    strokeDasharray={[s.length, s.length + 200]}
                    strokeOpacity={draw.interpolate({ inputRange: [s.from, s.from + 0.001], outputRange: [0, 1], extrapolate: 'clamp' })}
                    strokeDashoffset={draw.interpolate({ inputRange: [s.from, s.to], outputRange: [s.length, 0], extrapolate: 'clamp' })}
                  />
                ))}
              </G>
            </Svg>
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  opacity: stamp.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
                  transform: [
                    // grow from the middle of the three letters, not the middle of the logo
                    { translateX: stamp.interpolate({ inputRange: [0, 1], outputRange: [(-(AKA.x - 500) * size) / 760, 0] }) },
                    { translateY: stamp.interpolate({ inputRange: [0, 1], outputRange: [(-(AKA.y - 467.5) * size) / 760, 0] }) },
                    { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [2, 1] }) },
                  ],
                },
              ]}
            >
              <Svg width={box.width} height={box.height} viewBox="120 240 760 455">
                {STENCIL.slice(1).map((d) => (
                  <Path key={d} d={d} fill={LOGO_GOLD} fillRule="evenodd" />
                ))}
              </Svg>
            </Animated.View>
          </Animated.View>
          )}
          <Animated.Image
            fadeDuration={0}
            source={require('../../assets/images/SakaLogo.png')}
            style={{ position: 'absolute', width: image, height: image, left: (-120 * size) / 760, top: (-240 * size) / 760, opacity: solid }}
          />
        </Animated.View>

        <View style={styles.nameWrap}>
          <Animated.View
            style={[
              styles.dividerRow,
              {
                // hidden until launch, then rises from below the screen
                opacity: lines.interpolate({ inputRange: [0, 0.01], outputRange: [0, 1], extrapolate: 'clamp' }),
                transform: [
                  { translateY: lines.interpolate({ inputRange: [0, 1], outputRange: [height * 0.6, 0] }) },
                  { translateY: punch.interpolate({ inputRange: [-1, 0, 1], outputRange: [-9, 0, 9] }) },
                  { scaleX: punch.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.5, 1, 3.2] }) },
                ],
              },
            ]}
          >
            <View style={styles.dividerLine} />
            <View style={[styles.dividerDiamond, { transform: [{ rotate: '45deg' }] }]} />
            <View style={styles.dividerLine} />
          </Animated.View>
          <Animated.Text
            style={[styles.appSub, { opacity: words }]}
          >
            {SUBTITLE}
          </Animated.Text>
        </View>
        <Animated.View
          style={[styles.quoteWrap, { opacity: quote }]}
        >
          <Text style={styles.quoteText}>{QUOTE}</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
    nameWrap: { alignItems: 'center', marginTop: 6, marginBottom: 10 },
    dividerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 5 },
    dividerLine: { width: 11, height: 1, backgroundColor: colors.accentBorder },
    dividerDiamond: { width: 3, height: 3, marginHorizontal: 4, backgroundColor: colors.accent },
    appSub: { color: colors.textFaint, fontSize: 8, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', textAlign: 'center' },
    quoteWrap: { paddingHorizontal: 8 },
    quoteText: { color: colors.textMuted, fontFamily: SERIF, fontSize: 9, lineHeight: 13, textAlign: 'center', fontStyle: 'italic' },
  });
}