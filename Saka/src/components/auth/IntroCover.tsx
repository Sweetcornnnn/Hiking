import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

/** The intro's last frame, laid over Login, then scrolled up to reveal it. */
export default function IntroCover() {
  const { width, height } = useWindowDimensions();
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [gone, setGone] = useState(false);
  const lift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let anim: Animated.CompositeAnimation | null = null;
    // give Login a moment to finish loading underneath, so the slide doesn't stutter
    const timer = setTimeout(() => {
      anim = Animated.timing(lift, { toValue: -height, duration: 800, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
      anim.start(({ finished }) => finished && setGone(true));
    }, 450);
    return () => {
      clearTimeout(timer);
      anim?.stop();
    };
  }, []);

  if (gone) return null;

  // same sizes as Intro.tsx, so the hand-over can't be seen
  const size = Math.min(width, height, 600) * 0.3;
  const image = (size * 1000) / 760;

  return (
    <Animated.View renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, styles.cover, { transform: [{ translateY: lift }] }]}>
      <View style={{ width: size, height: (size * 455) / 760 }}>
        <Image
          source={require('../../../assets/images/SakaLogo.png')}
          fadeDuration={0}
          style={{ position: 'absolute', width: image, height: image, left: (-120 * size) / 760, top: (-240 * size) / 760 }}
        />
      </View>
      <View style={styles.nameWrap}>
        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <View style={styles.dividerDiamond} />
          <View style={styles.dividerLine} />
        </View>
        <Text style={styles.appSub}>Peaks Around Aklan: First Steps</Text>
      </View>
      <View style={styles.quoteWrap}>
        <Text style={styles.quoteText}>{'\u201CDon\u2019t look up at the mountain in awe.\nClimb it until the mountain looks up at you.\u201D'}</Text>
      </View>
    </Animated.View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    cover: { zIndex: 2000, elevation: 30, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
    nameWrap: { alignItems: 'center', marginTop: 6, marginBottom: 10 },
    dividerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 5 },
    dividerLine: { width: 11, height: 1, backgroundColor: colors.accentBorder },
    dividerDiamond: { width: 3, height: 3, marginHorizontal: 4, backgroundColor: colors.accent },
    appSub: { color: colors.textFaint, fontSize: 8, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', textAlign: 'center' },
    quoteWrap: { paddingHorizontal: 8 },
    quoteText: { color: colors.textMuted, fontFamily: SERIF, fontSize: 9, lineHeight: 13, textAlign: 'center', fontStyle: 'italic' },
  });
}