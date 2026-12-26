import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/utils/dates.dart';
import '../../../core/utils/paged.dart';
import '../saver_api.dart';
import '../saver_shell.dart';

/// Where a message leads, from the ids it carries.
({String to, String label})? linkFor(Message m, {bool staff = false}) =>
    staff ? staffLink(m.data) : saverLink(m.data);

/// The signed-in person's messages. For a saver: receipts, approvals,
/// statements and news, as a tab. For staff ([staff]): flagged cash,
/// reversals and news, over the home screen.
class MessagesScreen extends ConsumerStatefulWidget {
  const MessagesScreen({super.key, this.staff = false});

  final bool staff;

  @override
  ConsumerState<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends ConsumerState<MessagesScreen> {
  late final Paged<Message> _list;
  int _unread = 0;

  @override
  void initState() {
    super.initState();
    final api = ref.read(saverApiProvider);
    _list = Paged((cursor) async {
      final (page, unread) = await api.messages(cursor);
      if (cursor == null) _unread = unread;
      return page;
    })..load();
  }

  @override
  void dispose() {
    _list.dispose();
    super.dispose();
  }

  /// Marks [m] read here at once, then on the server. A failure is left
  /// for the next load to put right.
  void _markRead(Message m) {
    if (m.read) return;
    setState(() {
      _list.items = [
        for (final x in _list.items) x.id == m.id ? x.markedRead() : x,
      ];
      if (_unread > 0) _unread--;
    });
    ref
        .read(saverApiProvider)
        .markRead(m.id)
        .then(
          (_) => ref.invalidate(unreadCountProvider),
          onError: (Object _) {},
        );
  }

  Future<void> _markAll() async {
    try {
      await ref.read(saverApiProvider).markAllRead();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text("Couldn't reach the server.")),
        );
      }
      return;
    }
    ref.invalidate(unreadCountProvider);
    await _list.load();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: _list,
    builder: (context, _) => Scaffold(
      appBar: AppBar(
        title: const Text('Messages'),
        actions: [
          if (_unread > 0)
            TextButton(
              onPressed: _markAll,
              child: const Text('Mark all as read'),
            ),
        ],
      ),
      body: PagedListView<Message>(
        list: _list,
        empty: 'No messages yet.',
        header: [
          if (_list.loaded)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(
                _unread > 0
                    ? '$_unread unread'
                    : widget.staff
                    ? 'Flagged cash, reversals and news from the office.'
                    : 'Receipts, approvals and news from the office.',
              ),
            ),
        ],
        itemBuilder: (context, m) => _MessageCard(
          m,
          link: linkFor(m, staff: widget.staff),
          onOpen: () {
            _markRead(m);
            final link = linkFor(m, staff: widget.staff);
            if (link != null) context.go(link.to);
          },
          onRead: () => _markRead(m),
        ),
      ),
    ),
  );
}

class _MessageCard extends StatelessWidget {
  const _MessageCard(
    this.m, {
    required this.link,
    required this.onOpen,
    required this.onRead,
  });

  final Message m;
  final ({String to, String label})? link;
  final VoidCallback onOpen;
  final VoidCallback onRead;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final link = this.link;
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      color: m.read ? null : scheme.primaryContainer.withValues(alpha: 0.35),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Semantics(
              label: m.read ? null : 'Unread',
              child: Text(
                m.title,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: m.read ? FontWeight.normal : FontWeight.w700,
                ),
              ),
            ),
            Text(
              formatDateTime(m.createdAt),
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 4),
            Text(m.body),
            SizedBox(
              width: double.infinity,
              child: Wrap(
                alignment: WrapAlignment.end,
                children: [
                  if (link != null)
                    TextButton(onPressed: onOpen, child: Text(link.label)),
                  if (!m.read)
                    TextButton(
                      onPressed: onRead,
                      child: const Text('Mark as read'),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
