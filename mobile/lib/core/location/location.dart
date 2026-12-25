import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

/// A place on the map, for collections and registrations.
class GeoPoint {
  const GeoPoint(this.latitude, this.longitude);

  final double latitude;
  final double longitude;
}

/// Where the device is now, or null when that can't be known (GPS off,
/// permission refused, no fix in time). A collection is still recorded
/// without it: the cash has been taken either way.
abstract class LocationService {
  Future<GeoPoint?> current();
}

class DeviceLocation implements LocationService {
  @override
  Future<GeoPoint?> current() async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return null;
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        return null;
      }
      Position? position;
      try {
        position = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.high,
            timeLimit: Duration(seconds: 10),
          ),
        );
      } catch (_) {
        // No fix in time (indoors, say): the last one is close enough.
        position = await Geolocator.getLastKnownPosition();
      }
      if (position == null) return null;
      return GeoPoint(position.latitude, position.longitude);
    } catch (_) {
      return null;
    }
  }
}

/// Replaced in tests.
final locationProvider = Provider<LocationService>((ref) => DeviceLocation());

/// The time now; replaced in tests.
final clockProvider = Provider<DateTime Function()>((ref) => DateTime.now);
