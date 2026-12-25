import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api/api_client.dart';
import '../../core/utils/paged.dart';
import '../auth/auth_layout.dart';
import 'saver_api.dart';

/// The saver's tabs. Each tab's screen has its own app bar.
const saverTabs = [
  (path: '/saver', label: 'Home', icon: Icons.home_outlined),
  (
    path: '/saver/withdrawals',
    label: 'Withdraw',
    icon: Icons.account_balance_wallet_outlined,
  ),
  (path: '/saver/messages', label: 'Messages', icon: Icons.mail_outline),
  (path: '/saver/profile', label: 'You', icon: Icons.person_outline),
];

/// The frame around the saver's tabs: the bar along the bottom, with the
/// number of unread messages.
class SaverShell extends ConsumerWidget {
  const SaverShell({super.key, required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unread = ref.watch(unreadCountProvider).value ?? 0;
    final index = saverTabs.lastIndexWhere(
      (t) => location == t.path || location.startsWith('${t.path}/'),
    );
    return Scaffold(
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: index < 0 ? 0 : index,
        onDestinationSelected: (i) => context.go(saverTabs[i].path),
        destinations: [
          for (final t in saverTabs)
            NavigationDestination(
              icon: t.label == 'Messages' && unread > 0
                  ? Badge(label: Text('$unread'), child: Icon(t.icon))
                  : Icon(t.icon),
              label: t.label,
              tooltip: t.label == 'Messages' && unread > 0
                  ? 'Messages, $unread unread'
                  : t.label,
            ),
        ],
      ),
    );
  }
}

/// A load that failed, with a way to try again.
class LoadFailed extends StatelessWidget {
  const LoadFailed(
    this.error, {
    super.key,
    required this.onRetry,
    this.fallback = "Couldn't load this. Check your connection.",
  });

  final Object error;
  final VoidCallback onRetry;
  final String fallback;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      FormError(apiErrorMessage(error, fallback: fallback)),
      const SizedBox(height: 16),
      OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
    ],
  );
}

/// The end of a list loaded in pages: "Show older", a spinner, or what
/// went wrong.
class PagedFooter extends StatelessWidget {
  const PagedFooter(this.list, {super.key});

  final Paged<Object?> list;

  @override
  Widget build(BuildContext context) {
    if (list.loading) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (list.error != null && list.loaded) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: LoadFailed(list.error!, onRetry: list.more),
      );
    }
    if (!list.hasMore) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: OutlinedButton(
        onPressed: list.more,
        child: const Text('Show older'),
      ),
    );
  }
}

/// The body of a screen that shows a [Paged] list: a spinner first, what
/// went wrong, [empty] when there is nothing, or the rows and the footer.
/// Pull down to load again.
class PagedListView<T> extends StatelessWidget {
  const PagedListView({
    super.key,
    required this.list,
    required this.itemBuilder,
    required this.empty,
    this.header = const [],
  });

  final Paged<T> list;
  final Widget Function(BuildContext, T) itemBuilder;
  final String empty;

  /// Shown above the rows.
  final List<Widget> header;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: list,
    builder: (context, _) => RefreshIndicator(
      onRefresh: list.load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ...header,
          if (!list.loaded && list.error != null)
            LoadFailed(list.error!, onRetry: list.load)
          else if (!list.loaded)
            const Padding(
              padding: EdgeInsets.all(32),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (list.items.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 32),
              child: Text(empty, textAlign: TextAlign.center),
            )
          else ...[
            for (final item in list.items) itemBuilder(context, item),
            PagedFooter(list),
          ],
        ],
      ),
    ),
  );
}
