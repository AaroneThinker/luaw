import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../core/auth/models.dart';
import '../core/auth/session.dart';
import '../features/agent/cash/cash_screen.dart';
import '../features/agent/cash/day_end_screen.dart';
import '../features/agent/cash/handover_screen.dart';
import '../features/agent/collections/find_saver_screen.dart';
import '../features/agent/collections/receipt_screen.dart';
import '../features/agent/collections/record_collection_screen.dart';
import '../features/agent/home/agent_home_screen.dart';
import '../features/agent/registrations/register_saver_screen.dart';
import '../features/agent/registrations/registration_screen.dart';
import '../features/auth/change_password_screen.dart';
import '../features/auth/login_screen.dart';
import '../features/auth/set_pin_screen.dart';
import '../features/auth/splash_screen.dart';
import '../features/auth/unlock_screen.dart';
import '../features/saver/home/saver_home_screen.dart';

abstract final class Routes {
  static const splash = '/splash';
  static const login = '/login';
  static const unlock = '/unlock';
  static const changePassword = '/change-password';
  static const setPin = '/set-pin';
  static const agent = '/agent';
  static const saver = '/saver';
}

/// Where someone belongs for this session state, or null to stay on
/// [location]. Kept apart from the router so it can be tested on its own.
String? redirectFor(SessionState session, String location) {
  String? goTo(String path) => location == path ? null : path;
  switch (session) {
    case SessionLoading():
      return goTo(Routes.splash);
    case SignedOut():
      return goTo(Routes.login);
    case Locked():
      return goTo(Routes.unlock);
    case SignedIn(:final me, :final mustSetPin):
      if (me.mustChangePassword) return goTo(Routes.changePassword);
      if (mustSetPin) return goTo(Routes.setPin);
      final home = me.role.isStaff ? Routes.agent : Routes.saver;
      // Keep people inside their own side of the app.
      return location.startsWith(home) ? null : home;
  }
}

final routerProvider = Provider<GoRouter>((ref) {
  final session = ValueNotifier<SessionState>(ref.read(sessionProvider));
  ref
    ..listen(sessionProvider, (_, next) => session.value = next)
    ..onDispose(session.dispose);
  return GoRouter(
    initialLocation: Routes.splash,
    refreshListenable: session,
    redirect: (context, state) =>
        redirectFor(session.value, state.matchedLocation),
    routes: [
      GoRoute(path: Routes.splash, builder: (_, _) => const SplashScreen()),
      GoRoute(path: Routes.login, builder: (_, _) => const LoginScreen()),
      GoRoute(path: Routes.unlock, builder: (_, _) => const UnlockScreen()),
      GoRoute(
        path: Routes.changePassword,
        builder: (_, _) => const ChangePasswordScreen(),
      ),
      GoRoute(path: Routes.setPin, builder: (_, _) => const SetPinScreen()),
      GoRoute(
        path: Routes.agent,
        builder: (_, _) => const AgentHomeScreen(),
        routes: [
          GoRoute(
            path: 'collect',
            builder: (_, _) => const FindSaverScreen(),
            routes: [
              GoRoute(
                path: ':saverId',
                builder: (_, state) => RecordCollectionScreen(
                  saverId: state.pathParameters['saverId']!,
                ),
              ),
            ],
          ),
          GoRoute(
            path: 'cash',
            builder: (_, _) => const CashScreen(),
            routes: [
              GoRoute(
                path: 'handover',
                builder: (_, _) => const HandoverScreen(),
              ),
              GoRoute(path: 'day-end', builder: (_, _) => const DayEndScreen()),
            ],
          ),
          GoRoute(
            path: 'register',
            builder: (_, state) =>
                RegisterSaverScreen(again: state.uri.queryParameters['again']),
          ),
          GoRoute(
            path: 'registrations/:key',
            builder: (_, state) => RegistrationScreen(
              registrationKey: state.pathParameters['key']!,
            ),
          ),
          GoRoute(
            path: 'receipts/:key',
            builder: (_, state) =>
                ReceiptScreen(collectionKey: state.pathParameters['key']!),
          ),
        ],
      ),
      GoRoute(path: Routes.saver, builder: (_, _) => const SaverHomeScreen()),
    ],
  );
});
