import 'package:material_ui/material_ui.dart';

/// Shown for a moment while the app reads the saved session.
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('LUAW Savings', style: TextStyle(fontSize: 22)),
            SizedBox(height: 16),
            CircularProgressIndicator(semanticsLabel: 'Loading'),
          ],
        ),
      ),
    );
  }
}
