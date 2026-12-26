import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app/push_controller.dart';
import 'app/router.dart';
import 'core/theme/app_theme.dart';

void main() {
  runApp(const ProviderScope(child: LuawApp()));
}

class LuawApp extends ConsumerWidget {
  const LuawApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Registers this phone for push once someone signs in.
    ref.watch(pushControllerProvider);
    return MaterialApp.router(
      scaffoldMessengerKey: ref.watch(messengerKeyProvider),
      title: 'LUAW Savings',
      theme: appTheme(),
      darkTheme: appTheme(brightness: Brightness.dark),
      routerConfig: ref.watch(routerProvider),
      debugShowCheckedModeBanner: false,
    );
  }
}
