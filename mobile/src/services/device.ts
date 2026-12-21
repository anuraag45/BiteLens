import * as Notifications from 'expo-notifications';
import * as Picker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { api, Session } from '../api/diary';
export async function remind(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Use 24-hour time, for example 19:30.');
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('meal', {
      name: 'Meal reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  if (!(await Notifications.requestPermissionsAsync()).granted)
    throw Error('Enable notifications in device settings.');
  const [hour, minute] = time.split(':').map(Number);
  await Notifications.scheduleNotificationAsync({
    identifier: 'meal',
    content: { title: 'BiteLens', body: 'Ready to update your diary?' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'meal' },
  });
}
export const silence = () => Notifications.cancelScheduledNotificationAsync('meal');
export async function steps(day: string) {
  const hc = await import('react-native-health-connect');
  if (!(await hc.initialize())) throw Error('Enable Health Connect on this device.');
  const grant = await hc.requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
  if (!grant.length) throw Error('Steps permission was not granted.');
  const start = new Date(day + 'T00:00:00');
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const result = await hc.aggregateRecord({
    recordType: 'Steps',
    timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
  });
  return result.COUNT_TOTAL;
}
export async function photo(s: Session, camera: boolean) {
  if (camera && !(await Picker.requestCameraPermissionsAsync()).granted)
    throw Error('Allow camera access or choose a photo.');
  const res = await (camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync)({
    quality: 0.8,
  });
  if (res.canceled) return [];
  const a = res.assets[0];
  const { base64 } = await manipulateAsync(
    a.uri,
    [{ resize: a.width > a.height ? { width: 960 } : { height: 960 } }],
    { format: SaveFormat.JPEG, compress: 0.65, base64: true },
  );
  const result = await api<{ foods: { name: string; grams: number }[] }>(s, 'photo', 'POST', {
    image: base64,
  });
  if (!result.foods?.length) throw Error('No clear match. Try another photo or search.');
  return result.foods;
}
