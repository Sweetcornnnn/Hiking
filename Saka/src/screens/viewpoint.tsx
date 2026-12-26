/**
 * Viewpoint screen for a single trail stop (portrait).
 *
 * Top to bottom: stacked photo carousel, stop details, Sakagram, with a
 * pinned action bar. The card-stack carousel swipes sideways and scrolls with the page.
 */

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Modal,
  ScrollView,
  Animated,
  StyleSheet,
  useWindowDimensions,
  StatusBar,
  Image,
  ImageSourcePropType,
  ViewToken,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Image as ExpoImage } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchViewpointDetail } from '../services/viewpointService';
import OfflineStatusIndicator from '../components/OfflineStatusIndicator';
import SakagramSection from '../components/sakagram/SakagramSection';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../components/ModalScrim';
import LoadingScreen from './Loading';
import { useTutorial, TutorialHelpButton } from '../components/TutorialModal';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';
import { useAuthStore } from '../store/authStore';

// ── ProfileCard design tokens ─────────────────────────────────────────────
export const PC = {
  bgCard:        '#0E1520',
  bgPanel:       '#111927',
  bgAvatar:      '#1E2D42',
  bgSubtle:      'rgba(255,255,255,0.05)',
  bgDangerSubtle:'rgba(224,112,112,0.07)',
  border:        'rgba(255,255,255,0.07)',
  borderSubtle:  'rgba(255,255,255,0.08)',
  borderGold:    'rgba(201,169,110,0.4)',
  borderDanger:  'rgba(224,112,112,0.2)',
  gold:          '#C9A96E',
  green:         '#6FAF8A',
  danger:        '#E07070',
  textPrimary:   '#FFFFFF',
  textSecondary: 'rgba(255,255,255,0.7)',
  textMuted:     '#8A9BB0',
  textFaint:     'rgba(255,255,255,0.38)',
  textFaintest:  'rgba(255,255,255,0.28)',
  radius:        16,
  radiusBtn:     8,
};

// ── Fallback image used when a viewpoint has no bundled image yet ─────────
const FALLBACK_IMAGE: ImageSourcePropType = require('../../assets/images/SakaLogo.png');

// ── Mt. Madja-as viewpoint image map ───────────────────────────────────────
const IMAGE_MAP: Record<string, ImageSourcePropType> = {
  'v1-1': require('../../assets/Viewpoints/mt-madjaas/v1-barangay-flores-trailhead/Screenshot 2026-10-27 104622.png'),
  'v1-2': require('../../assets/Viewpoints/mt-madjaas/v1-barangay-flores-trailhead/Screenshot 2026-10-27 104721.png'),
  'v1-3': require('../../assets/Viewpoints/mt-madjaas/v1-barangay-flores-trailhead/Screenshot 2026-10-27 104747.png'),
  'v1-4': require('../../assets/Viewpoints/mt-madjaas/v1-barangay-flores-trailhead/Screenshot 2026-10-27 104933.png'),
  'v2-1': require('../../assets/Viewpoints/mt-madjaas/v2-first-water-source (Manugbuyo)/water source 1.jpg'),
  'v2-2': require('../../assets/Viewpoints/mt-madjaas/v2-first-water-source (Manugbuyo)/water source 2.jpg'),
  'v2-3': require('../../assets/Viewpoints/mt-madjaas/v2-first-water-source (Manugbuyo)/water source 3.jpg'),
  'v2-4': require('../../assets/Viewpoints/mt-madjaas/v2-first-water-source (Manugbuyo)/water source.webp'),
  'v3-1': require('../../assets/Viewpoints/mt-madjaas/v3-bantang-camp1/bantang camp 1.jpg'),
  'v3-2': require('../../assets/Viewpoints/mt-madjaas/v3-bantang-camp1/Screenshot 2026-10-27 105842.png'),
  'v3-3': require('../../assets/Viewpoints/mt-madjaas/v3-bantang-camp1/Screenshot 2026-10-27 110154.png'),
  'v4-1': require('../../assets/Viewpoints/mt-madjaas/v4-madjaas-viewdeck 1/CrownShines.png'),
  'v4-2': require('../../assets/Viewpoints/mt-madjaas/v4-madjaas-viewdeck 1/madjaas vd 1.jpg'),
  'v4-3': require('../../assets/Viewpoints/mt-madjaas/v4-madjaas-viewdeck 1/madjaas vd 2.jpg'),
  'v4-4': require('../../assets/Viewpoints/mt-madjaas/v4-madjaas-viewdeck 1/madjaas vd 3.jpg'),
  'v4-5': require('../../assets/Viewpoints/mt-madjaas/v4-madjaas-viewdeck 1/madjaas vd 4.jpg'),
  'v4-6': require('../../assets/Viewpoints/mt-madjaas/v4-madjaas-viewdeck 1/madjaas vd 5.jpg'),
  'v4-7': require('../../assets/Viewpoints/mt-madjaas/v4-madjaas-viewdeck 1/madjaas vd 6.jpg'),
  'v5-1': require('../../assets/Viewpoints/mt-madjaas/v5-libog-falls/libog falls.jpg'),
  'v5-2': require('../../assets/Viewpoints/mt-madjaas/v5-libog-falls/libog falls 1.jpg'),
  'v5-3': require('../../assets/Viewpoints/mt-madjaas/v5-libog-falls/libog falls 3.jpg'),
  'v5-4': require('../../assets/Viewpoints/mt-madjaas/v5-libog-falls/Screenshot 2026-10-27 111404.png'),
  'v5-5': require('../../assets/Viewpoints/mt-madjaas/v5-libog-falls/Screenshot 2026-10-27 111440.png'),
  'v5-6': require('../../assets/Viewpoints/mt-madjaas/v5-libog-falls/Screenshot 2026-10-27 111504.png'),
  'v6-1': require('../../assets/Viewpoints/mt-madjaas/v6-camp 2 (upper Camp)/camp 2.jpg'),
  'v6-2': require('../../assets/Viewpoints/mt-madjaas/v6-camp 2 (upper Camp)/camp 2-1.jpg'),
  'v6-3': require('../../assets/Viewpoints/mt-madjaas/v6-camp 2 (upper Camp)/camp 2-2.jpg'),
  'v7-1': require('../../assets/Viewpoints/mt-madjaas/v7-ridge-trail-section (Madjaas Viewdeck 2)/Screenshot 2026-10-27 120306.png'),
  'v7-2': require('../../assets/Viewpoints/mt-madjaas/v7-ridge-trail-section (Madjaas Viewdeck 2)/Screenshot 2026-10-27 120333.png'),
  'v7-3': require('../../assets/Viewpoints/mt-madjaas/v7-ridge-trail-section (Madjaas Viewdeck 2)/Screenshot 2026-10-27 120353.png'),
  'v7-4': require('../../assets/Viewpoints/mt-madjaas/v7-ridge-trail-section (Madjaas Viewdeck 2)/Screenshot 2026-10-27 120409.png'),
  'v7-5': require('../../assets/Viewpoints/mt-madjaas/v7-ridge-trail-section (Madjaas Viewdeck 2)/Screenshot 2026-10-27 120428.png'),
  'v8-1': require('../../assets/Viewpoints/mt-madjaas/v8-summit-ridge (Knife Edge)/summit rdige 1.jpg'),
  'v8-2': require('../../assets/Viewpoints/mt-madjaas/v8-summit-ridge (Knife Edge)/summit ridge.jpg'),
  'v8-3': require('../../assets/Viewpoints/mt-madjaas/v8-summit-ridge (Knife Edge)/Summit.png'),
  'v9-1': require('../../assets/Viewpoints/mt-madjaas/v9-mount-madjaas-summit/madjaas summit.jpg'),
  'v9-2': require('../../assets/Viewpoints/mt-madjaas/v9-mount-madjaas-summit/madjaas summit 1.jpg'),
  'v9-3': require('../../assets/Viewpoints/mt-madjaas/v9-mount-madjaas-summit/madjaas summit 2.jpg'),
  'v9-4': require('../../assets/Viewpoints/mt-madjaas/v9-mount-madjaas-summit/madjaas summit 3.jpg'),
  'v9-5': require('../../assets/Viewpoints/mt-madjaas/v9-mount-madjaas-summit/madjaas summit 4.jpg'),
  'v9-6': require('../../assets/Viewpoints/mt-madjaas/v9-mount-madjaas-summit/madjaas summit 5.jpg'),
  'v9-7': require('../../assets/Viewpoints/mt-madjaas/v9-mount-madjaas-summit/SummitRidge.jpg'),
  'mb1-1': require('../../assets/Viewpoints/mt-balinsayaw/v6-barangay-mabusao-trailhead/mabusao trailhead 1.jpg'),
  'mb1-2': require('../../assets/Viewpoints/mt-balinsayaw/v6-barangay-mabusao-trailhead/mabusao trailhead 2.jpg'),
  'mb1-3': require('../../assets/Viewpoints/mt-balinsayaw/v6-barangay-mabusao-trailhead/mabusao trailhead 3.jpg'),
  'mb1-4': require('../../assets/Viewpoints/mt-balinsayaw/v6-barangay-mabusao-trailhead/mabusao trailhead 4.jpg'),
  'mb1-5': require('../../assets/Viewpoints/mt-balinsayaw/v6-barangay-mabusao-trailhead/mabusao trailhead 5.jpg'),
  'mb2-1': require('../../assets/Viewpoints/mt-balinsayaw/v5-mabusao-river-crossing/mabusao river 1.jpg'),
  'mb2-2': require('../../assets/Viewpoints/mt-balinsayaw/v5-mabusao-river-crossing/mabusao river 2.jpg'),
  'mb2-3': require('../../assets/Viewpoints/mt-balinsayaw/v5-mabusao-river-crossing/mabusao river 3.jpg'),
  'mb2-4': require('../../assets/Viewpoints/mt-balinsayaw/v5-mabusao-river-crossing/mabusao river 4.jpg'),
  'mb3-1': require('../../assets/Viewpoints/mt-balinsayaw/v4-jungle-trail-section/trail sec 1.jpg'),
  'mb3-2': require('../../assets/Viewpoints/mt-balinsayaw/v4-jungle-trail-section/trail sec  2.jpg'),
  'mb3-3': require('../../assets/Viewpoints/mt-balinsayaw/v4-jungle-trail-section/trail sec 3.jpg'),
  'mb3-4': require('../../assets/Viewpoints/mt-balinsayaw/v4-jungle-trail-section/trail sec 4.jpg'),
  'mb4-1': require('../../assets/Viewpoints/mt-balinsayaw/v3-balinsayaw-grassland/grassland 1.jpg'),
  'mb4-2': require('../../assets/Viewpoints/mt-balinsayaw/v3-balinsayaw-grassland/grassland 2.jpg'),
  'mb4-3': require('../../assets/Viewpoints/mt-balinsayaw/v3-balinsayaw-grassland/grassland 3.jpg'),
  'mb4-4': require('../../assets/Viewpoints/mt-balinsayaw/v3-balinsayaw-grassland/grassland 4.jpg'),
  'mb4-5': require('../../assets/Viewpoints/mt-balinsayaw/v3-balinsayaw-grassland/grassland 5.jpg'),
  mb5: require('../../assets/Viewpoints/mt-balinsayaw/v2-upper-ridge-viewpoint/upper ridge viewpoint.jpg'),
  'mb5-1': require('../../assets/Viewpoints/mt-balinsayaw/v2-upper-ridge-viewpoint/upper ridge view 1.jpg'),
  'mb5-2': require('../../assets/Viewpoints/mt-balinsayaw/v2-upper-ridge-viewpoint/upper ridge view 2.jpg'),
  'mb5-3': require('../../assets/Viewpoints/mt-balinsayaw/v2-upper-ridge-viewpoint/upper ridge view 3.jpg'),
  'mb5-4': require('../../assets/Viewpoints/mt-balinsayaw/v2-upper-ridge-viewpoint/upper ridge view 4.jpg'),
  'mb5-5': require('../../assets/Viewpoints/mt-balinsayaw/v2-upper-ridge-viewpoint/upper ridge view 5.jpg'),
  'mb5-6': require('../../assets/Viewpoints/mt-balinsayaw/v2-upper-ridge-viewpoint/upper ridge view 6.jpg'),
  'mb6-1': require('../../assets/Viewpoints/mt-balinsayaw/v1-mountain-balinsayaw-summit/mt balinsayaw summit.jpg'),
  'mb6-2': require('../../assets/Viewpoints/mt-balinsayaw/v1-mountain-balinsayaw-summit/summit 1.jpg'),
  'mb6-3': require('../../assets/Viewpoints/mt-balinsayaw/v1-mountain-balinsayaw-summit/summit 2.jpg'),
  'mb6-4': require('../../assets/Viewpoints/mt-balinsayaw/v1-mountain-balinsayaw-summit/summit 3.jpg'),
  'ph1-1': require('../../assets/Viewpoints/pandan-hills/v1-barangay-bay ang-trailhead/bay ang trailhead 1.jpg'),
  'ph1-2': require('../../assets/Viewpoints/pandan-hills/v1-barangay-bay ang-trailhead/bay ang trailhead 2.jpg'),
  'ph1-3': require('../../assets/Viewpoints/pandan-hills/v1-barangay-bay ang-trailhead/bay ang trailhead 3.jpg'),
  'ph1-4': require('../../assets/Viewpoints/pandan-hills/v1-barangay-bay ang-trailhead/bay ang trailhead 4.jpg'),
  'ph1-5': require('../../assets/Viewpoints/pandan-hills/v1-barangay-bay ang-trailhead/bay ang trailhead 5.jpg'),
  'ph1-6': require('../../assets/Viewpoints/pandan-hills/v1-barangay-bay ang-trailhead/bay ang trailhead 6.jpg'),
  'ph2-1': require('../../assets/Viewpoints/pandan-hills/v2-pandan-hills-lower-trail/ph lower trail 1.jpg'),
  'ph2-2': require('../../assets/Viewpoints/pandan-hills/v2-pandan-hills-lower-trail/pd lower trail 2.jpg'),
  'ph2-3': require('../../assets/Viewpoints/pandan-hills/v2-pandan-hills-lower-trail/pd lower trail 3.jpg'),
  'ph2-4': require('../../assets/Viewpoints/pandan-hills/v2-pandan-hills-lower-trail/pd lower trail 4.jpg'),
  'ph2-5': require('../../assets/Viewpoints/pandan-hills/v2-pandan-hills-lower-trail/pd lower trail 5.jpg'),
  'ph3-1': require('../../assets/Viewpoints/pandan-hills/v3-pandan-hills-viewpoint/pd viewpoints 1.jpg'),
  'ph3-2': require('../../assets/Viewpoints/pandan-hills/v3-pandan-hills-viewpoint/pd viewpoints 2.jpg'),
  'ph3-3': require('../../assets/Viewpoints/pandan-hills/v3-pandan-hills-viewpoint/pd viewpoints 3.jpg'),
  'ph3-4': require('../../assets/Viewpoints/pandan-hills/v3-pandan-hills-viewpoint/pd viewpoints 4.jpg'),
  'ph3-5': require('../../assets/Viewpoints/pandan-hills/v3-pandan-hills-viewpoint/pd viewpoints 5.jpg'),
  'ph4-1': require('../../assets/Viewpoints/pandan-hills/v4-pandan-hills-cross/pd cross.jpg'),
  'ph4-2': require('../../assets/Viewpoints/pandan-hills/v4-pandan-hills-cross/pd cross 1.jpg'),
  'ph4-3': require('../../assets/Viewpoints/pandan-hills/v4-pandan-hills-cross/pd cross 2.jpg'),
  'ph4-4': require('../../assets/Viewpoints/pandan-hills/v4-pandan-hills-cross/pd cross 3.jpg'),
  'ph4-5': require('../../assets/Viewpoints/pandan-hills/v4-pandan-hills-cross/pd cross 4.jpg'),
  'ph4-6': require('../../assets/Viewpoints/pandan-hills/v4-pandan-hills-cross/pd cross 5.jpg'),
  'ph5-1': require('../../assets/Viewpoints/pandan-hills/v5-pandan-hills-summit/pd summit.jpg'),
  'ph5-2': require('../../assets/Viewpoints/pandan-hills/v5-pandan-hills-summit/pd summit 1.jpg'),
  'ph5-3': require('../../assets/Viewpoints/pandan-hills/v5-pandan-hills-summit/pd summit 2.jpg'),
  'ph5-4': require('../../assets/Viewpoints/pandan-hills/v5-pandan-hills-summit/pd summit 3.jpg'),
  'ph5-5': require('../../assets/Viewpoints/pandan-hills/v5-pandan-hills-summit/pd summit 4.jpg'),
  'ph5-6': require('../../assets/Viewpoints/pandan-hills/v5-pandan-hills-summit/pd summit 5.jpg'),
  'ng1-1': require('../../assets/maps/nangtud.png'),
  'ng2-1': require('../../assets/Viewpoints/mt-nangtud/ng2/Screenshot 2026-10-27 100031.png'),
  'ng2-2': require('../../assets/Viewpoints/mt-nangtud/ng2/Screenshot 2026-10-27 100558.png'),
  'ng2-3': require('../../assets/Viewpoints/mt-nangtud/ng2/Screenshot 2026-10-27 102936.png'),
  'ng2-4': require('../../assets/Viewpoints/mt-nangtud/ng2/Screenshot 2026-10-27 102952.png'),
  'ng2-5': require('../../assets/Viewpoints/mt-nangtud/ng2/Screenshot 2026-10-27 103054.png'),
  'ng3-1': require('../../assets/Viewpoints/mt-nangtud/ng3/Screenshot 2026-10-27 102830.png'),
  'ng3-2': require('../../assets/Viewpoints/mt-nangtud/ng3/Screenshot 2026-10-27 105348.png'),
  'ng3-3': require('../../assets/Viewpoints/mt-nangtud/ng3/Screenshot 2026-10-27 111001.png'),
  'ng3-4': require('../../assets/Viewpoints/mt-nangtud/ng3/Screenshot 2026-10-27 111036.png'),
  'ng3-5': require('../../assets/Viewpoints/mt-nangtud/ng3/Screenshot 2026-10-27 111103.png'),
  'ng3-6': require('../../assets/Viewpoints/mt-nangtud/ng3/Screenshot 2026-10-27 111136.png'),
  'ng4-1': require('../../assets/Viewpoints/mt-nangtud/ng4/Screenshot 2026-10-27 104937.png'),
  'ng4-2': require('../../assets/Viewpoints/mt-nangtud/ng4/Screenshot 2026-10-27 105141.png'),
  'ng4-3': require('../../assets/Viewpoints/mt-nangtud/ng4/Screenshot 2026-10-27 105301.png'),
  'ng5-1': require('../../assets/Viewpoints/mt-nangtud/ng5/Screenshot 2026-10-27 103335.png'),
  'ng5-2': require('../../assets/Viewpoints/mt-nangtud/ng5/Screenshot 2026-10-27 103352.png'),
  'ng5-3': require('../../assets/Viewpoints/mt-nangtud/ng5/Screenshot 2026-10-27 105215.png'),
  'ng6-1': require('../../assets/Viewpoints/mt-nangtud/ng6/Screenshot 2026-10-27 103848.png'),
  'ng6-2': require('../../assets/Viewpoints/mt-nangtud/ng6/Screenshot 2026-10-27 104056.png'),
  'ng6-3': require('../../assets/Viewpoints/mt-nangtud/ng6/Screenshot 2026-10-27 104838.png'),
  'ng7-1': require('../../assets/Viewpoints/mt-nangtud/ng7/Screenshot 2026-10-27 103913.png'),
  'ng7-2': require('../../assets/Viewpoints/mt-nangtud/ng7/Screenshot 2026-10-27 104056.png'),
  'ng7-3': require('../../assets/Viewpoints/mt-nangtud/ng7/Screenshot 2026-10-27 104647.png'),
  'ng7-4': require('../../assets/Viewpoints/mt-nangtud/ng7/Screenshot 2026-10-27 104712.png'),
  'ng8-1': require('../../assets/Viewpoints/mt-nangtud/ng8/Screenshot 2026-10-27 103352.png'),
  'ng8-2': require('../../assets/Viewpoints/mt-nangtud/ng8/Screenshot 2026-10-27 103503.png'),
  'ng8-3': require('../../assets/Viewpoints/mt-nangtud/ng8/Screenshot 2026-10-27 103535.png'),
  'ng8-4': require('../../assets/Viewpoints/mt-nangtud/ng8/Screenshot 2026-10-27 103818.png'),
  'ng8-5': require('../../assets/Viewpoints/mt-nangtud/ng8/Screenshot 2026-10-27 104551.png'),
  'ng8-6': require('../../assets/Viewpoints/mt-nangtud/ng8/Screenshot 2026-10-27 104712.png'),
  'ng9-1': require('../../assets/Viewpoints/mt-nangtud/ng9/Screenshot 2026-10-27 103535.png'),
  'ng9-2': require('../../assets/Viewpoints/mt-nangtud/ng9/Screenshot 2026-10-27 103622.png'),
  'ng9-3': require('../../assets/Viewpoints/mt-nangtud/ng9/Screenshot 2026-10-27 103647.png'),
  'ng9-4': require('../../assets/Viewpoints/mt-nangtud/ng9/Screenshot 2026-10-27 104114.png'),
  'ng9-5': require('../../assets/Viewpoints/mt-nangtud/ng9/Screenshot 2026-10-27 105011.png'),
  'ng9-6': require('../../assets/Viewpoints/mt-nangtud/ng9/Screenshot 2026-10-27 105313.png'),
  'm1-1': require('../../assets/Viewpoints/mt-m/m1/m1-1.jpg'),
  'm2-1': require('../../assets/Viewpoints/mt-m/m2/m2-1.jpg'),
  'm2-2': require('../../assets/Viewpoints/mt-m/m2/m2-2.jpg'),
  'm3-1': require('../../assets/Viewpoints/mt-m/m3/m3-1.jpg'),
  'm3-2': require('../../assets/Viewpoints/mt-m/m3/m3-2.jpg'),
  'm4-1': require('../../assets/Viewpoints/mt-m/m4/m4-1.jpg'),
  'm4-2': require('../../assets/Viewpoints/mt-m/m4/m4-2.jpg'),
  'm5-1': require('../../assets/Viewpoints/mt-m/m5/m4-5.jpg'),
  'm5-2': require('../../assets/Viewpoints/mt-m/m5/m5-5.jpg'),
  'm6-1': require('../../assets/Viewpoints/mt-m/m6/m6-1.jpg'),
  'm7-1': require('../../assets/Viewpoints/mt-m/m7/m7-1.jpg'),
  'm7-2': require('../../assets/Viewpoints/mt-m/m7/m7-2.jpg'),
};

interface StatChipProps {
  icon: string;
  label: string;
  value: string;
}

export interface MediaItem {
  type: 'image' | 'video';
  key?: string;
  uri?: string;
}

const MADJAAS_GALLERIES: Record<string, MediaItem[]> = {
  v1: [1, 2, 3, 4].map((index) => ({ type: 'image', key: `v1-${index}` })),
  v2: [1, 2, 3, 4].map((index) => ({ type: 'image', key: `v2-${index}` })),
  'madjaas-flores-first-water-source-manugbuyo': [1, 2, 3, 4].map((index) => ({ type: 'image', key: `v2-${index}` })),
  v3: [1, 2, 3].map((index) => ({ type: 'image', key: `v3-${index}` })),
  'madjaas-flores-03': [1, 2, 3].map((index) => ({ type: 'image', key: `v3-${index}` })),
  v4: [1, 2, 3, 4, 5, 6, 7].map((index) => ({ type: 'image', key: `v4-${index}` })),
  'madjaas-flores-04': [1, 2, 3, 4, 5, 6, 7].map((index) => ({ type: 'image', key: `v4-${index}` })),
  v5: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `v5-${index}` })),
  'madjaas-flores-05': [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `v5-${index}` })),
  v6: [1, 2, 3].map((index) => ({ type: 'image', key: `v6-${index}` })),
  'madjaas-flores-06': [1, 2, 3].map((index) => ({ type: 'image', key: `v6-${index}` })),
  v7: [1, 2, 3, 4, 5].map((index) => ({ type: 'image', key: `v7-${index}` })),
  'madjaas-flores-ridge-trail-section-madja-as-viewdeck-2': [1, 2, 3, 4, 5].map((index) => ({ type: 'image', key: `v7-${index}` })),
  v8: [1, 2, 3].map((index) => ({ type: 'image', key: `v8-${index}` })),
  'madjaas-flores-summit-ridge-knife-edge-madja-as-viewdeck-4': [1, 2, 3].map((index) => ({ type: 'image', key: `v8-${index}` })),
  v9: [1, 2, 3, 4, 5, 6, 7].map((index) => ({ type: 'image', key: `v9-${index}` })),
};

const BALINSAYAW_GALLERIES: Record<string, MediaItem[]> = {
  mb1: [1, 2, 3, 4, 5].map((index) => ({ type: 'image', key: `mb1-${index}` })),
  mb2: [1, 2, 3, 4].map((index) => ({ type: 'image', key: `mb2-${index}` })),
  mb3: [1, 2, 3, 4].map((index) => ({ type: 'image', key: `mb3-${index}` })),
  mb4: [1, 2, 3, 4, 5].map((index) => ({ type: 'image', key: `mb4-${index}` })),
  mb5: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `mb5-${index}` })),
  mb6: [
    { type: 'image', key: 'mb6-1' },
    { type: 'image', key: 'mb6-2' },
    { type: 'image', key: 'mb6-3' },
    { type: 'image', key: 'mb6-4' },
  ],
};

const PANDAN_GALLERIES: Record<string, MediaItem[]> = {
  ph1: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `ph1-${index}` })),
  ph2: [1, 2, 3, 4, 5].map((index) => ({ type: 'image', key: `ph2-${index}` })),
  ph3: [1, 2, 3, 4, 5].map((index) => ({ type: 'image', key: `ph3-${index}` })),
  ph4: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `ph4-${index}` })),
  ph5: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `ph5-${index}` })),
};

const NANGTUD_GALLERIES: Record<string, MediaItem[]> = {
  ng1: [{ type: 'image', key: 'ng1-1' }],
  ng2: [1, 2, 3, 4, 5].map((index) => ({ type: 'image', key: `ng2-${index}` })),
  ng3: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `ng3-${index}` })),
  ng4: [1, 2, 3].map((index) => ({ type: 'image', key: `ng4-${index}` })),
  ng5: [1, 2, 3].map((index) => ({ type: 'image', key: `ng5-${index}` })),
  ng6: [1, 2, 3].map((index) => ({ type: 'image', key: `ng6-${index}` })),
  ng7: [1, 2, 3, 4].map((index) => ({ type: 'image', key: `ng7-${index}` })),
  ng8: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `ng8-${index}` })),
  ng9: [1, 2, 3, 4, 5, 6].map((index) => ({ type: 'image', key: `ng9-${index}` })),
};

const MT_M_GALLERIES: Record<string, MediaItem[]> = {
  m1: [{ type: 'image', key: 'm1-1' }],
  m2: [1, 2].map((index) => ({ type: 'image', key: `m2-${index}` })),
  m3: [1, 2].map((index) => ({ type: 'image', key: `m3-${index}` })),
  m4: [1, 2].map((index) => ({ type: 'image', key: `m4-${index}` })),
  m5: [1, 2].map((index) => ({ type: 'image', key: `m5-${index}` })),
  m6: [{ type: 'image', key: 'm6-1' }],
  m7: [1, 2].map((index) => ({ type: 'image', key: `m7-${index}` })),
};

/**
 * Resolves the gallery for a viewpoint. Shared by the hiker-facing screen below
 * and the manager's live editor so both always show the same media.
 */
export function getViewpointMedia({
  data,
  viewpointId,
  mountainId,
  mountainName,
  viewpointNumber,
}: {
  data: any;
  viewpointId?: string;
  mountainId?: string;
  mountainName?: string;
  viewpointNumber: number;
}): MediaItem[] {
  const madjaasGallery = MADJAAS_GALLERIES[data?.id ?? viewpointId ?? ''];
  if (madjaasGallery) {
    return madjaasGallery;
  }

  const isNangtud = /nangtud/i.test(mountainName ?? '')
    || mountainId === 'nangtud'
    || mountainId === 'e8dbcdf2-2120-4ed4-a677-69f9a2c7dc65';
  const fallbackNangtudNumber = Number(
    data?.sort_order ?? /^ng([1-9])$/i.exec(String(data?.id ?? ''))?.[1]
  );
  if (isNangtud) {
    const number = Number.isInteger(viewpointNumber) && viewpointNumber >= 1 && viewpointNumber <= 9
      ? viewpointNumber
      : fallbackNangtudNumber;
    const gallery = NANGTUD_GALLERIES[`ng${number}`];
    if (gallery) {
      return gallery;
    }
  }
  const isBungsodHills = /(?:mt\.?\s*m\b|bungsod\s+hills)/i.test(mountainName ?? '')
    || mountainId === 'd39ff04a-069b-4d90-b448-f66e6ae05772';
  const fallbackMtMNumber = Number(
    data?.sort_order ?? /^m([1-7])$/i.exec(String(data?.id ?? ''))?.[1]
  );
  if (isBungsodHills) {
    const number = Number.isInteger(viewpointNumber) && viewpointNumber >= 1 && viewpointNumber <= 7
      ? viewpointNumber
      : fallbackMtMNumber;
    const gallery = MT_M_GALLERIES[`m${number}`];
    if (gallery) {
      return gallery;
    }
  }
  if (data?.media && Array.isArray(data.media) && data.media.length > 0) {
    return data.media as MediaItem[];
  }
  if (BALINSAYAW_GALLERIES[data?.id]) {
    return BALINSAYAW_GALLERIES[data.id];
  }
  if (PANDAN_GALLERIES[data?.id]) {
    return PANDAN_GALLERIES[data.id];
  }
  if (data?.imageKey) {
    return Array.from({ length: 6 }, () => ({ type: 'image' as const, key: data.id }));
  }
  return [];
}

export default function ViewpointScreen() {
  const router      = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { width, height } = useWindowDimensions();
  const carouselHeight = Math.round(Math.min(width * 0.56, height * 0.3));
  const params      = useLocalSearchParams();
  const viewpointId = params.viewpointId as string | undefined;
  const mountainId  = params.mountainId as string | undefined;
  const mountainName = params.mountainName as string | undefined;
  const viewpointNumber = Number(params.viewpointNumber);

  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadingScreenComplete, setLoadingScreenComplete] = React.useState(false);
  const [activeImageReady, setActiveImageReady] = React.useState(false);
  const [imageModalVisible, setImageModalVisible] = React.useState(false);
  const [modalMedia, setModalMedia] = React.useState<MediaItem | null>(null);
  const scrollY = React.useRef(new Animated.Value(0)).current;
  const [introHeadHeight, setIntroHeadHeight] = React.useState(0);
  const [stickyVisible, setStickyVisible] = React.useState(false);
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);
  const sakagramY = React.useRef(Number.MAX_SAFE_INTEGER);
  const [viewH, setViewH] = React.useState(0);
  const [inSakagram, setInSakagram] = React.useState(false);
  const stickyProgress = React.useRef(new Animated.Value(0)).current;
  const addPhotoProgress = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    Animated.timing(stickyProgress, {
      toValue: stickyVisible ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [stickyProgress, stickyVisible]);
  React.useEffect(() => {
    Animated.timing(addPhotoProgress, {
      toValue: inSakagram ? 1 : 0,
      duration: 260,
      useNativeDriver: false,
    }).start();
  }, [addPhotoProgress, inSakagram]);
  // Hook sits above the early returns; waits until the loading screen is gone
  const tutorial = useTutorial('viewpoint', { ready: loadingScreenComplete && !!data });

  React.useEffect(() => {
    let active = true;

    const loadViewpoint = async () => {
      setLoading(true);
      setData(null);
      setLoadingScreenComplete(false);
      setActiveImageReady(false);

      try {
        const selectedId = viewpointId || 'v1';
        const nextData = await fetchViewpointDetail(selectedId);
        if (active) {
          setData(nextData);
        }
      } catch (error) {
        console.warn('[ViewpointScreen] Failed to load data from Supabase', error);
        if (active) {
          setData(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void loadViewpoint();

    return () => {
      active = false;
    };
  }, [viewpointId]);

  const mediaList: MediaItem[] = React.useMemo(
    () => getViewpointMedia({ data, viewpointId, mountainId, mountainName, viewpointNumber }),
    [data, mountainId, mountainName, viewpointId, viewpointNumber],
  );
  const firstMedia = mediaList[0];
  const waitsForFirstImage = Boolean(
    firstMedia?.type === 'image' &&
    (firstMedia.key ? IMAGE_MAP[firstMedia.key] : firstMedia.uri)
  );
  const markActiveImageReady = React.useCallback(() => {
    setActiveImageReady(true);
  }, []);

  const openMediaModal = (item: MediaItem) => {
    setModalMedia(item);
    setImageModalVisible(true);
  };

  const modalImageSource = modalMedia?.type === 'image'
    ? (modalMedia.key
        ? (IMAGE_MAP[modalMedia.key] ?? FALLBACK_IMAGE)
        : modalMedia.uri
          ? { uri: modalMedia.uri }
          : FALLBACK_IMAGE)
    : null;

  if (loading || (!data && !loadingScreenComplete)) {
    return (
      <LoadingScreen
        ready={!loading}
        loadingDuration={1000}
        onComplete={() => setLoadingScreenComplete(true)}
      />
    );
  }

  if (!data) {
    return (
      <View style={styles.errorContainer}>
        <View style={styles.errorIcon}>
          <Ionicons name="alert-circle-outline" size={32} color={colors.accent} />
        </View>
        <Text style={styles.errorTitle}>Viewpoint not found</Text>
        <Text style={styles.errorSub}>This stop doesn't exist in the trail data.</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.errorBtn}>
          <Ionicons name="chevron-back" size={14} color={colors.textSecondary} />
          <Text style={styles.errorBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      <Animated.ScrollView
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: (e: any) => {
            const y = e.nativeEvent.contentOffset.y;
            const shouldShowSticky = introHeadHeight > 0 && y >= introHeadHeight;
            if (shouldShowSticky !== stickyVisible) setStickyVisible(shouldShowSticky);
            const shouldShowAddPhoto = sakagramY.current > 0 && y + viewH * 0.58 >= sakagramY.current;
            if (shouldShowAddPhoto !== inSakagram) setInSakagram(shouldShowAddPhoto);
          },
        })}
        scrollEventThrottle={16}
        onLayout={(e: any) => setViewH(e.nativeEvent.layout.height)}
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 64 + Math.max(insets.bottom, 10) + 12 }}
        showsVerticalScrollIndicator={false}
      >
      <View
        style={[styles.introHead, { paddingTop: insets.top }]}
        onLayout={(e) => setIntroHeadHeight(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
      >
        <Text style={styles.introEyebrow}>You are exploring</Text>
        <Text style={styles.introTitle} numberOfLines={2}>
          {mountainName || data.mountainName || data.mountain?.name || 'Mountain'}
        </Text>
      </View>
      <View style={styles.heroMediaContainer}>
            <VerticalMediaCarousel
              horizontal
              key={data.id}
              media={mediaList}
              height={carouselHeight}
              fallbackLabel={data.name}
              onPressImage={openMediaModal}
              onActiveImageReady={markActiveImageReady}
            />
      </View>

            <View style={styles.trHead}>
              {Number(viewpointNumber) > 0 && (
                <View style={styles.trBadge}>
                  <Ionicons name="trail-sign" size={13} color={colors.background} />
                  <Text style={styles.trBadgeText}>Waypoint {viewpointNumber}</Text>
                </View>
              )}
              <Text style={styles.trTitle}>{data.name}</Text>
              <Text style={styles.subtitleText}>{data.subtitle}</Text>
              <View style={styles.trSign}>
                <StatChip icon="footsteps" label="Distance" value={data.distanceFromStart} />
                <StatChip icon="trending-up" label="Elevation" value={data.elevation ?? '—'} />
                <StatChip icon="sunny" label="Best time" value={data.bestTime.split(' ')[0]} />
              </View>
              <Text style={styles.trStory}>{data.description}</Text>
            </View>

            <TrailBreak />
            <View style={styles.trSection}>
              <Text style={styles.trHeading}>On the trail</Text>
              {data.features.map((f: any, i: number) => (
                <View key={i} style={styles.trStep}>
                  <View style={styles.trRail}>
                    <View style={[styles.trMarker, { backgroundColor: f.safe ? colors.success : colors.danger }]}>
                      <Ionicons name={f.icon as any} size={14} color={colors.background} />
                    </View>
                    {i < data.features.length - 1 && <View style={styles.trPath} />}
                  </View>
                  <Text style={[styles.trStepText, !f.safe && { color: colors.danger }]}>{f.text}</Text>
                </View>
              ))}
              {!!data.trailNotes?.length && (
                <View style={styles.trTip}>
                  <View style={styles.trTipHead}>
                    <Ionicons name="bonfire" size={18} color={colors.accent} />
                    <Text style={styles.trTipTitle}>Campfire tips</Text>
                  </View>
                  {data.trailNotes.map((note: string, i: number) => (
                    <Text key={i} style={styles.trTipText}>{note}</Text>
                  ))}
                </View>
              )}
            </View>
            <View onLayout={(e) => { sakagramY.current = e.nativeEvent.layout.y; }}>
            <SakagramSection
              viewpointId={data.id}
              viewpointName={data.name}
              mountainName={mountainName}
              mountainId={data.mountainId || mountainId}
              onPressAuthor={(userId) => router.push({ pathname: '/chat/UserProfile', params: { userId } } as any)}
            />
            </View>
      </Animated.ScrollView>

      {/* Sticky header */}
      <Animated.View
        pointerEvents={stickyVisible ? 'none' : 'none'}
        style={[styles.stickyHead, {
          paddingTop: insets.top + 8,
          opacity: stickyProgress,
          transform: [{
            translateY: stickyProgress.interpolate({
              inputRange: [0, 1],
              outputRange: [-18, 0],
            }),
          }],
        }]}
      >
          <View style={styles.stickyText}>
            <Text style={styles.stickyEyebrow} numberOfLines={1}>
              {data.name}{Number(viewpointNumber) > 0 ? ` · Waypoint ${viewpointNumber}` : ''}
            </Text>
            <View style={styles.stickyTitleRow}>
              <Ionicons name="flag" size={14} color={colors.accent} />
              <Text style={styles.stickyTitle} numberOfLines={1}>
                {mountainName || data.mountainName || data.mountain?.name || 'Mountain'}
              </Text>
            </View>
            <View style={styles.stickyInfoRow}>
              <Text style={styles.stickyInfo} numberOfLines={1}>{data.distanceFromStart}</Text>
              <Text style={styles.stickyInfo} numberOfLines={1}>{data.elevation ?? '—'}</Text>
              <Text style={styles.stickyInfo} numberOfLines={1}>{data.difficulty ?? 'Moderate'}</Text>
            </View>
          </View>
        <View style={styles.walkTrack} />
      </Animated.View>
      <View style={[styles.headHelp, { top: insets.top + 20 }]}>
        <TutorialHelpButton onPress={tutorial.open} />
      </View>
      <View style={[styles.offlineSlot, { top: insets.top + 14 }]}>
        <OfflineStatusIndicator />
      </View>

      <View
        style={[
          styles.actionsRow,
          {
            bottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <TouchableOpacity
          style={styles.mapFooterBtn}
          onPress={() => router.back()}
          activeOpacity={0.85}
          accessibilityLabel="Back to map"
          accessibilityRole="button"
        >
          <Ionicons name="map-outline" size={21} color={colors.textSecondary} />
        </TouchableOpacity>
        <Animated.View
          style={[
            styles.addPhotoFooterSlot,
            {
              width: addPhotoProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 58] }),
              opacity: addPhotoProgress,
              transform: [{ scale: addPhotoProgress.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }) }],
            },
          ]}
        >
          <TouchableOpacity
            style={styles.addPhotoFooterBtn}
            onPress={() => {
              if (!currentUserId) {
                router.replace('/Login');
                return;
              }
              const id = data.mountainId || mountainId;
              router.push({
                pathname: '/journal',
                params: { viewpointId: data.id, ...(id ? { mountainId: id } : {}), newEntry: '1', fromSakagram: '1' },
              });
            }}
            activeOpacity={0.85}
            accessibilityLabel="Add photo"
            accessibilityRole="button"
          >
            <View style={styles.cameraWithPlus}>
              <Ionicons name="camera-outline" size={21} color={colors.background} />
              <View style={styles.cameraPlusBadge}>
                <Ionicons name="add" size={10} color={colors.accent} />
              </View>
            </View>
          </TouchableOpacity>
        </Animated.View>
        <TouchableOpacity
          style={styles.scheduleFooterBtn}
          onPress={() => {
            if (!mountainId) return;
            router.push({ pathname: '/Calendar', params: { mountainId } });
          }}
          activeOpacity={0.85}
          accessibilityLabel="Schedule hike"
          accessibilityRole="button"
        >
          <Ionicons name="calendar-outline" size={21} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={imageModalVisible}
        supportedOrientations={['portrait']}
        animationType="fade"
        onRequestClose={() => setImageModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setImageModalVisible(false)}>
          <View style={styles.imageModalBackdrop}>
            <ModalScrim color="rgba(0,0,0,0.72)" />
            <TouchableWithoutFeedback>
              <View style={styles.imageModalCard}>
                {modalMedia?.type === 'video' ? (
                  <View style={styles.imageModalPlaceholder}>
                    <Ionicons name="videocam-outline" size={28} color={colors.accent} />
                    <Text style={styles.imageModalPlaceholderText}>Video unavailable</Text>
                  </View>
                ) : modalImageSource ? (
                  <Image source={modalImageSource} style={styles.imageModalImage} resizeMode="contain" />
                ) : null}
                <TouchableOpacity
                  style={[
                    styles.imageModalClose,
                    { top: insets.top + 12, left: 16 },
                  ]}
                  onPress={() => setImageModalVisible(false)}
                  accessibilityLabel="Close media viewer"
                  accessibilityRole="button"
                >
                  <Ionicons name="close" size={18} color={colors.background} />
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {tutorial.element}
      {!loadingScreenComplete && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}>
          <LoadingScreen
            ready={!loading && (!waitsForFirstImage || activeImageReady)}
            loadingDuration={1000}
            onComplete={() => setLoadingScreenComplete(true)}
          />
        </View>
      )}
    </View>
  );
}

// ── Card-stack vertical carousel ──────────────────────────────
const CARD_HEIGHT_RATIO = 0.5;
const CARD_GAP = -10;
const CARD_INSET = 10;
const LOOP_REPEATS = 3;

export function VerticalMediaCarousel({
  media,
  height,
  fallbackLabel,
  onPressImage,
  onActiveImageReady,
  horizontal = false,
}: {
  horizontal?: boolean;
  media: MediaItem[];
  height: number;
  fallbackLabel?: string;
  onPressImage: (item: MediaItem) => void;
  onActiveImageReady: () => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const scrollPos = React.useRef(new Animated.Value(0)).current;
  const listRef = React.useRef<any>(null);

  const { width } = useWindowDimensions();
  const CARD_HEIGHT = horizontal ? height : height * CARD_HEIGHT_RATIO;
  const CARD_WIDTH = horizontal ? Math.round(width * 0.9) : Math.round(width * 0.78);
  const ITEM_SIZE = horizontal ? CARD_WIDTH : CARD_HEIGHT + CARD_GAP;
  const EDGE_PADDING = horizontal ? (width - CARD_WIDTH) / 2 : (height - CARD_HEIGHT) / 2;

  const loopedMedia = React.useMemo(() => {
    if (media.length === 0) return [];
    return Array.from({ length: media.length * LOOP_REPEATS }, (_, i) => media[i % media.length]);
  }, [media]);
  const middleRepeatStart = media.length * Math.floor(LOOP_REPEATS / 2);
  const edgeBuffer = media.length;

  const handleMomentumScrollEnd = (e: any) => {
    if (media.length === 0) return;
    const offset = e.nativeEvent.contentOffset[horizontal ? 'x' : 'y'];
    const index = Math.round(offset / ITEM_SIZE);
    if (index < edgeBuffer || index >= loopedMedia.length - edgeBuffer) {
      const positionInLoop = ((index % media.length) + media.length) % media.length;
      const recenteredIndex = middleRepeatStart + positionInLoop;
      listRef.current?.scrollToOffset({ offset: recenteredIndex * ITEM_SIZE, animated: false });
    }
  };

  if (media.length === 0) {
    return (
      <View style={[styles.emptyMediaState, { height }]}>
        <Ionicons name="image-outline" size={28} color={colors.accent} />
        {fallbackLabel ? (
          <Text style={styles.heroPlaceholderText} numberOfLines={2}>{fallbackLabel}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ height, width: '100%', overflow: 'hidden' }}>
      <Animated.FlatList
        ref={listRef}
        data={loopedMedia}
        keyExtractor={(_, i) => `media-${i}`}
        horizontal={horizontal}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        decelerationRate="fast"
        bounces={false}
        initialScrollIndex={middleRepeatStart}
        snapToInterval={ITEM_SIZE}
        snapToAlignment="start"
        contentContainerStyle={
          horizontal
            ? { paddingHorizontal: EDGE_PADDING }
            : { paddingVertical: EDGE_PADDING, paddingHorizontal: CARD_INSET }
        }
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: horizontal ? { x: scrollPos } : { y: scrollPos } } }],
          { useNativeDriver: true }
        )}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        scrollEventThrottle={16}
        // Keep cards mounted so photos don't pop in during a swipe or loop jump
        windowSize={21}
        initialNumToRender={3}
        removeClippedSubviews={false}
        disableIntervalMomentum
        nestedScrollEnabled
        getItemLayout={(_, index) => ({ length: ITEM_SIZE, offset: ITEM_SIZE * index, index })}
        renderItem={({ item, index }) => {
          const inputRange = [
            (index - 1) * ITEM_SIZE,
            index * ITEM_SIZE,
            (index + 1) * ITEM_SIZE,
          ];
          const scale = scrollPos.interpolate({
            inputRange,
            outputRange: [0.72, 1, 0.72],
            extrapolate: 'clamp',
          });
          const opacity = scrollPos.interpolate({
            inputRange,
            outputRange: [0.3, 1, 0.3],
            extrapolate: 'clamp',
          });

          return (
            <Animated.View
              style={{
                height: CARD_HEIGHT,
                ...(horizontal
                  ? { width: CARD_WIDTH }
                  : { marginBottom: CARD_GAP }),
                transform: [{ scale }],
                opacity,
              }}
            >
              <MediaCard
                item={item}
                isActive={index === middleRepeatStart}
                onPress={() => onPressImage(item)}
                onActiveImageReady={onActiveImageReady}
              />
            </Animated.View>
          );
        }}
      />
    </View>
  );
}

function MediaCard({
  item,
  isActive,
  onPress,
  onActiveImageReady,
}: {
  item: MediaItem;
  isActive: boolean;
  onPress: () => void;
  onActiveImageReady: () => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [imageLoaded, setImageLoaded] = React.useState(false);
  const [imageFailed, setImageFailed] = React.useState(false);
  const imageSource = item.key
    ? (IMAGE_MAP[item.key] ?? FALLBACK_IMAGE)
    : item.type === 'image' && item.uri
      ? { uri: item.uri }
      : undefined;

  React.useEffect(() => {
    if (isActive && (imageLoaded || imageFailed)) {
      onActiveImageReady();
    }
  }, [isActive, imageLoaded, imageFailed, onActiveImageReady]);

  return (
    <View style={styles.cardShadowWrap}>
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        style={styles.card}
      >
        {item.type === 'video' ? (
          <View style={styles.cardMediaFill}>
            <Ionicons name="videocam-outline" size={24} color={colors.accent} />
            <Text style={styles.heroPlaceholderText}>Video</Text>
          </View>
        ) : imageSource ? (
          <>
            {!imageLoaded && (
              <View style={[styles.cardMediaFill, StyleSheet.absoluteFill]}>
                <Ionicons
                  name={imageFailed ? 'alert-circle-outline' : 'image-outline'}
                  size={24}
                  color={colors.accent}
                />
                {imageFailed && (
                  <Text style={styles.heroPlaceholderText}>Image unavailable</Text>
                )}
              </View>
            )}
            {!imageFailed && (
              <ExpoImage
                source={imageSource}
                style={[styles.cardImage, !imageLoaded && styles.hiddenCardImage]}
                contentFit="cover"
                cachePolicy="memory-disk"
                transition={0}
                onLoad={() => setImageLoaded(true)}
                onError={() => setImageFailed(true)}
              />
            )}
          </>
        ) : (
          <View style={styles.cardMediaFill}>
            <Ionicons name="image-outline" size={24} color={colors.accent} />
          </View>
        )}

        {item.type === 'video' && (
          <View style={styles.mediaTypeTag}>
            <Ionicons name="videocam" size={11} color={colors.background} />
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
}

const HIKER_SCALE = 0.75;

/** Little backpacker: strides while the page scrolls, sits when it stops. */
function TrailHiker({ walking, facingBack }: { walking: boolean; facingBack: boolean }) {
  const colors = useThemeStore((state) => state.colors);
  const step = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    if (!walking) return;
    const stride = Animated.loop(Animated.sequence([
      Animated.timing(step, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(step, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]));
    stride.start();
    return () => stride.stop();
  }, [walking, step]);

  const swing = (from: string, to: string) => ({
    transform: [{ rotate: step.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }],
  });
  const part = (left: number, top: number, width: number, height: number, color: string = colors.text) =>
    ({ position: 'absolute' as const, left, top, width, height, borderRadius: Math.min(width, height) / 2, backgroundColor: color });
  // A limb pivots at the middle of its box, so it is drawn in the lower half
  const limb = (left: number, pivotY: number, length: number, from: string, to: string) => (
    <Animated.View style={[{ position: 'absolute', left, top: pivotY - length, width: 2, height: length * 2 }, swing(from, to)]}>
      <View style={part(0, length, 2, length)} />
    </Animated.View>
  );

  return (
    <View style={{
      width: 22,
      height: 27,
      // Shrinking works from the centre, so shift down to stay on the line
      transform: [{ translateY: (27 * (1 - HIKER_SCALE)) / 2 }, { scaleX: facingBack ? -HIKER_SCALE : HIKER_SCALE }, { scaleY: HIKER_SCALE }],
    }}>
      {walking && limb(10, 17, 10, '32deg', '-32deg')}
      <View style={{ position: 'absolute', width: 22, height: 27, transform: [{ translateY: walking ? 0 : 8 }] }}>
        <View style={part(10, 2, 6, 6)} />
        <View style={part(9, 1, 9, 2, colors.accent)} />
        <View style={part(11, 8, 4, 11)} />
        <View style={[part(6, 8, 5, 9, colors.accent), { borderRadius: 2 }]} />
      </View>
      {walking ? (
        <>
          {limb(12, 17, 10, '-32deg', '32deg')}
          {limb(13, 11, 7, '25deg', '-45deg')}
        </>
      ) : (
        <>
          <View style={part(12, 25, 10, 2)} />
          <View style={part(20, 22, 2, 5)} />
          <View style={part(14, 20, 5, 2)} />
        </>
      )}
    </View>
  );
}

/** Dashed footpath with a flag at the end, used between sections. */
function TrailBreak() {
  const colors = useThemeStore((state) => state.colors);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 20, marginTop: 24 }}>
      {Array.from({ length: 14 }, (_, i) => (
        <View
          key={i}
          style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.accent, opacity: 0.2 + i * 0.05, transform: [{ translateY: i % 4 < 2 ? -3 : 3 }] }}
        />
      ))}
      <Ionicons name="flag" size={16} color={colors.accent} />
    </View>
  );
}

function StatChip({ icon, label, value }: StatChipProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.statChip}>
      <Ionicons name={icon as any} size={14} color={colors.accent} />
      <Text style={styles.statChipLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.statChipValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────
function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    introHead: { paddingHorizontal: 20, paddingBottom: 0, paddingRight: 110 },
    introEyebrow: { color: colors.accent, fontSize: 13, fontStyle: 'italic' },
    introTitle: { color: colors.text, fontSize: 28, lineHeight: 33, fontWeight: '900' },
    stickyHead: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: colors.surface, borderBottomWidth: 0, borderColor: 'transparent' },
    stickyText: { paddingHorizontal: 20, paddingRight: 110 },
    stickyEyebrow: { color: colors.accent, fontSize: 11, fontWeight: '700' },
    stickyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1, paddingRight: 24 },
    stickyTitle: { color: colors.text, fontSize: 18, fontWeight: '900', flexShrink: 1 },
    stickyInfoRow: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 2, paddingRight: 24 },
    stickyInfo: { color: colors.textMuted, fontSize: 12 },
    walkTrack: { marginHorizontal: 20, marginTop: 2, marginBottom: 3, height: 8, borderBottomWidth: 2, borderColor: colors.accentBorder },
    walkFlag: { position: 'absolute', right: 0, top: -1 },
    headHelp: { position: 'absolute', right: 20, zIndex: 11 },
    trHead: { paddingHorizontal: 20, paddingTop: 16 },
    trBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: colors.accent, transform: [{ rotate: '-2deg' }] },
    trBadgeText: { color: colors.background, fontSize: 12, fontWeight: '800' },
    trTitle: { color: colors.text, fontSize: 30, lineHeight: 35, fontWeight: '900', marginTop: 10 },
    trSign: { flexDirection: 'row', marginTop: 16, paddingVertical: 12, borderRadius: 16, borderWidth: 2, borderColor: colors.accentBorder, backgroundColor: colors.surface },
    trStory: { color: colors.textSecondary, fontSize: 15, lineHeight: 23, marginTop: 16 },
    trSection: { paddingHorizontal: 20, marginTop: 20 },
    trHeading: { color: colors.text, fontSize: 20, fontWeight: '900', marginBottom: 14 },
    trStep: { flexDirection: 'row', gap: 12 },
    trRail: { alignItems: 'center' },
    trMarker: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    trPath: { flex: 1, minHeight: 14, width: 0, borderLeftWidth: 2, borderColor: colors.accentBorder, marginVertical: 3 },
    trStepText: { flex: 1, color: colors.textSecondary, fontSize: 14, lineHeight: 20, paddingTop: 5, paddingBottom: 14 },
    trTip: { marginTop: 6, padding: 16, gap: 8, borderRadius: 18, borderTopLeftRadius: 4, backgroundColor: colors.surfaceAlt },
    trTipHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    trTipTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
    trTipText: { color: colors.textSecondary, fontSize: 13, lineHeight: 20 },
  container: { flex: 1, backgroundColor: colors.background },

  errorContainer: {
    flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12,
    backgroundColor: colors.background, paddingHorizontal: 32,
  },
  errorIcon: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.accentBorder,
    alignItems: 'center', justifyContent: 'center',
  },
  errorTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  errorSub: { fontSize: 12, color: colors.textFaint, textAlign: 'center' },
  errorBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 16, borderRadius: PC.radiusBtn,
    backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.borderSubtle, marginTop: 4,
  },
  errorBtnText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },

  viewpointHeader: {
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
  },
  viewpointHeaderTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // Sits beside the map button (32px, top 22), vertically centred on it
  tutorialBtn: { position: 'absolute', right: 20, backgroundColor: colors.surface },
  scroll: { flex: 1 },
  heroMediaContainer: { marginTop: 8 },
  offlineSlot: { position: 'absolute', zIndex: 11, right: 52 },
  emptyMediaState: {
    width: '100%', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingHorizontal: 10, backgroundColor: colors.surfaceAlt,
  },
  heroPlaceholderText: { fontSize: 11, fontWeight: '700', color: colors.accent, textAlign: 'center' },
  cardShadowWrap: {
    flex: 1, borderRadius: 20,
    shadowColor: '#000', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35, shadowRadius: 10, elevation: 8,
  },
  card: {
    flex: 1, borderRadius: 20, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt,
  },
  cardImage: { width: '100%', height: '100%' },
  hiddenCardImage: { opacity: 0 },
  cardMediaFill: {
    width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center',
    gap: 8, backgroundColor: colors.surfaceAlt,
  },
  mediaTypeTag: {
    position: 'absolute', top: 10, right: 10, width: 20, height: 20, borderRadius: 10,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  headerCard: { paddingHorizontal: 8, paddingTop: 16 },
  headerTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  subtitleText: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  titleText: { fontSize: 24, fontWeight: '800', color: colors.text, lineHeight: 29 },
  statsGridInline: {
    flexDirection: 'row', marginTop: 14, paddingVertical: 10,
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.borderSubtle,
  },
  statChip: { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 2 },
  statChipLabel: { fontSize: 10, color: colors.textMuted },
  statChipValue: { fontSize: 12, color: colors.text, fontWeight: '700', textAlign: 'center' },
  panel: { paddingHorizontal: 8 },
  innerDivider: { height: 1, backgroundColor: colors.border, marginVertical: 10 },
  panelHeader: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 8 },
  panelAccent: { width: 3, height: 14, borderRadius: 2, backgroundColor: colors.accent },
  panelTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  description: { fontSize: 14, color: colors.textSecondary, lineHeight: 22 },
  featuresList: { gap: 0 },
  featureRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  featureRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  featureIcon: { width: 20, alignItems: 'center', flexShrink: 0 },
  featureText: { fontSize: 13, color: colors.textSecondary, flex: 1, lineHeight: 18 },
  actionsRow: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 10,
  },
  mapFooterBtn: {
    flex: 1, height: 40, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderSubtle,
    borderRadius: PC.radiusBtn,
  },
  scheduleFooterBtn: {
    flex: 1, height: 40, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.accent, borderRadius: PC.radiusBtn,
  },
  addPhotoFooterSlot: { height: 40, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  addPhotoFooterBtn: {
    width: 58, height: 40, alignItems: 'center', justifyContent: 'center',
    borderRadius: PC.radiusBtn, backgroundColor: colors.accent,
  },
  cameraWithPlus: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  cameraPlusBadge: {
    position: 'absolute', right: -2, bottom: -1, width: 13, height: 13,
    borderRadius: 7, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.background, borderWidth: 1, borderColor: colors.accent,
  },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 6 },
  noteText: { fontSize: 13, color: colors.textSecondary, flex: 1, lineHeight: 19 },
  imageModalBackdrop: {
    flex: 1, backgroundColor: '#000000',
  },
  imageModalCard: {
    width: '100%', height: '100%', backgroundColor: '#000000', overflow: 'hidden',
  },
  imageModalImage: { width: '100%', height: '100%' },
  imageModalPlaceholder: {
    width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#000000', gap: 10,
  },
  imageModalPlaceholderText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
  imageModalClose: {
    position: 'absolute', width: 34, height: 34, borderRadius: 17, zIndex: 2, elevation: 3,
    backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center',
  },
  });
}