import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';

/// Takes photos with the camera and keeps them in the app's own folder
/// until they are uploaded. Replaced in tests.
abstract class PhotoTaker {
  /// Opens the camera. Returns where the photo was saved, or null if the
  /// Admin backed out. [name] names the file (no extension).
  Future<String?> take(String name);

  /// Deletes a photo saved by [take]. Missing files are fine.
  Future<void> discard(String? path);
}

/// The phone's camera. Photos are shrunk to about 1200 px on the long side,
/// which is plenty for a face or an ID card and well under the API's 5 MB.
class CameraPhotoTaker implements PhotoTaker {
  final _picker = ImagePicker();

  @override
  Future<String?> take(String name) async {
    final shot = await _picker.pickImage(
      source: ImageSource.camera,
      maxWidth: 1200,
      maxHeight: 1200,
      imageQuality: 80,
    );
    if (shot == null) return null;
    final dir = Directory(
      '${(await getApplicationDocumentsDirectory()).path}/saver_photos',
    );
    await dir.create(recursive: true);
    final path = '${dir.path}/$name.jpg';
    await shot.saveTo(path);
    return path;
  }

  @override
  Future<void> discard(String? path) async {
    if (path == null) return;
    final file = File(path);
    if (await file.exists()) await file.delete();
  }
}

final photoTakerProvider = Provider<PhotoTaker>((ref) => CameraPhotoTaker());
