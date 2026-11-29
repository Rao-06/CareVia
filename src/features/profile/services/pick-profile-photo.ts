import * as ImagePicker from 'expo-image-picker';

export type PickPhotoResult =
  { status: 'picked'; uri: string } | { status: 'cancelled' } | { status: 'error'; message: string };

/**
 * Opens the photo gallery so the patient can choose a square profile picture.
 * The system photo picker does not need a permission prompt on Android or iOS.
 * The returned URI is local to this device; nothing is uploaded.
 */
export async function pickProfilePhoto(): Promise<PickPhotoResult> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) return { status: 'cancelled' };
    return { status: 'picked', uri: result.assets[0].uri };
  } catch {
    return {
      status: 'error',
      message: 'Your photos could not be opened. Please try again.',
    };
  }
}
