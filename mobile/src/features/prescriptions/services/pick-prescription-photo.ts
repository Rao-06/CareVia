import * as ImagePicker from 'expo-image-picker';

export type PhotoSource = 'camera' | 'library';

export type PickPhotoResult =
  | { status: 'picked'; uri: string }
  | { status: 'cancelled' }
  | { status: 'denied'; message: string }
  | { status: 'error'; message: string };

/**
 * Takes a photo of a prescription, or chooses one from the gallery.
 * The camera needs permission; the system gallery picker does not.
 * The photo stays on this device.
 */
export async function pickPrescriptionPhoto(source: PhotoSource): Promise<PickPhotoResult> {
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return {
          status: 'denied',
          message:
            'Carevia needs camera access to photograph your prescription. You can allow it in your phone settings, or choose a photo from your gallery instead.',
        };
      }
    }

    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      // Keep the whole page: cropping can cut off part of a prescription.
      allowsEditing: false,
      // Handwriting needs a sharp photo: at 0.6 a 13 MP page became ~0.5 MB and thin
      // pen strokes smudged, so names were misread. 0.85 stays well under the
      // server's 8 MB upload limit.
      quality: 0.85,
    };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

    if (result.canceled || !result.assets[0]) return { status: 'cancelled' };
    return { status: 'picked', uri: result.assets[0].uri };
  } catch {
    return {
      status: 'error',
      message:
        source === 'camera'
          ? 'The camera could not be opened. Please try again, or choose a photo from your gallery.'
          : 'Your photos could not be opened. Please try again.',
    };
  }
}
