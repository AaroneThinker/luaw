import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:screen_brightness/screen_brightness.dart';

/// Turns this app's screen brightness up while a QR code is showing, so a
/// collector's camera reads it outdoors, and back afterwards.
abstract class ScreenLight {
  Future<void> raise();
  Future<void> restore();
}

class DeviceScreenLight implements ScreenLight {
  @override
  Future<void> raise() => _quietly(
    () => ScreenBrightness.instance.setApplicationScreenBrightness(1),
  );

  @override
  Future<void> restore() =>
      _quietly(ScreenBrightness.instance.resetApplicationScreenBrightness);

  /// A phone that won't change it still shows the code.
  Future<void> _quietly(Future<void> Function() change) async {
    try {
      await change();
    } catch (e) {
      debugPrint('Screen brightness not changed: $e');
    }
  }
}

final screenLightProvider = Provider<ScreenLight>((ref) => DeviceScreenLight());
