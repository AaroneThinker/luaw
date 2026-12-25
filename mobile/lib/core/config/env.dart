/// Build settings, passed with `--dart-define`.
///
/// `flutter run --dart-define=API_BASE_URL=https://api.example.com/api/v1`
library;

/// The NestJS API. The default reaches a server on the developer's computer
/// from the Android emulator (10.0.2.2 is the host machine there).
const apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:3000/api/v1',
);
