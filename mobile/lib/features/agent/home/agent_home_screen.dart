import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/models.dart';
import '../../../core/auth/session.dart';

/// The field Admin's home. Collections, registering savers and cash in hand
/// come in the next slices.
class AgentHomeScreen extends ConsumerWidget {
  const AgentHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final name = session is SignedIn ? session.me.firstName : '';
    return Scaffold(
      appBar: AppBar(
        title: const Text('LUAW Field'),
        actions: [
          IconButton(
            tooltip: 'Sign out',
            icon: const Icon(Icons.logout),
            onPressed: () => ref.read(sessionProvider.notifier).signOut(),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            'Hello, $name',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          const Text(
            'Collections, registering savers and your cash in hand are on '
            'their way to this app.',
          ),
        ],
      ),
    );
  }
}
