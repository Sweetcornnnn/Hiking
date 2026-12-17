export interface MountainInfo {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

export const MOUNTAINS_INFO: MountainInfo[] = [
  { id: '219d0ca0-dba5-41cd-b6cd-414c5d7e98e6', name: 'Mt. Madja-as', latitude: 11.3892, longitude: 122.1629 },
  { id: '2cd5666c-1deb-4499-812e-eb95a992ef68', name: 'Mt. Balinsayaw', latitude: 11.7590778, longitude: 122.1247444 },
  { id: 'e8dbcdf2-2120-4ed4-a677-69f9a2c7dc65', name: 'Mt. Nangtud', latitude: 11.2682472, longitude: 122.2069417 },
  { id: 'f2173971-80bf-40dd-96e9-c6b015be194b', name: 'Pandan Hills', latitude: 11.6066417, longitude: 122.448975 },
  { id: 'd39ff04a-069b-4d90-b448-f66e6ae05772', name: 'Bungsod Hills', latitude: 11.7328111, longitude: 122.2328306 },
];

export const getMountainById = (mountainId: string): MountainInfo | null => {
  return MOUNTAINS_INFO.find((mountain) => mountain.id === mountainId) || null;
};
