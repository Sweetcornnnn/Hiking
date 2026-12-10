import { ImageSourcePropType } from 'react-native';

export type MountainMap = {
  source: ImageSourcePropType;
};

// IDs are checked first; slugs also match the corresponding mountain names.
const BUNGSOD_HILLS_MAP: MountainMap = {
  source: require('../../assets/maps/mt-m.png'),
};

export const MOUNTAIN_MAPS: Record<string, MountainMap> = {
  balinsayaw:     { source: require('../../assets/maps/balinsayaw.png') },
  'd39ff04a-069b-4d90-b448-f66e6ae05772': BUNGSOD_HILLS_MAP,
  'bungsod-hills': BUNGSOD_HILLS_MAP,
  'mt-m': BUNGSOD_HILLS_MAP,
  madjaas:        { source: require('../../assets/maps/madjaas.png') },
  nangtud:        { source: require('../../assets/maps/nangtud.png') },
  'pandan-hills': { source: require('../../assets/maps/pandan-hills.png') },
};

const normalizeMountainName = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]/g, '');

export const getMountainMap = (
  mountainId?: string,
  mountainName?: string
): MountainMap | undefined => {
  if (mountainId && MOUNTAIN_MAPS[mountainId]) {
    return MOUNTAIN_MAPS[mountainId];
  }

  if (!mountainName) return undefined;

  const normalizedName = normalizeMountainName(mountainName);
  const matchingEntry = Object.entries(MOUNTAIN_MAPS).find(([key]) =>
    normalizedName.endsWith(normalizeMountainName(key))
  );

  return matchingEntry?.[1];
};