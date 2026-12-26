import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/scanning/qr_scanner.dart';
import '../../../core/storage/local_db.dart';
import '../savers/saver_directory.dart';
import 'field_sync.dart';

/// Step 1 of a collection: find the saver in the list kept on the phone,
/// so it works offline: scan the QR code on their phone's card, or search
/// by name or number for savers without a smartphone.
class FindSaverScreen extends ConsumerStatefulWidget {
  const FindSaverScreen({super.key});

  @override
  ConsumerState<FindSaverScreen> createState() => _FindSaverScreenState();
}

class _FindSaverScreenState extends ConsumerState<FindSaverScreen> {
  final _query = TextEditingController();
  Timer? _debounce;
  List<LocalSaver>? _results;
  int _searchId = 0;

  @override
  void dispose() {
    _debounce?.cancel();
    _query.dispose();
    super.dispose();
  }

  void _onChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 250), () => _search(value));
  }

  Future<void> _search(String value) async {
    final id = ++_searchId;
    final dir = ref.read(saverDirectoryProvider);
    final found = searchWords(value).isEmpty ? null : await dir.search(value);
    if (mounted && id == _searchId) setState(() => _results = found);
  }

  /// Scans the saver's card and opens them, or says why it can't.
  Future<void> _scan() async {
    final code = await ref.read(qrScanProvider)(context);
    if (code == null || !mounted) return;
    final saver = await ref.read(saverDirectoryProvider).lookup(code);
    if (!mounted) return;
    final problem = switch (saver?.status) {
      null =>
        'No saver with this card on this phone. Update the saver list from '
            'the home screen, or search by name.',
      'ACTIVE' => null,
      'PENDING' => "${saver!.fullName}'s sign-up isn't approved yet.",
      _ => "${saver!.fullName}'s account isn't active. Ask the office.",
    };
    if (problem == null) {
      context.go('/agent/collect/${saver!.id}');
    } else {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(problem)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final sync = ref.watch(fieldSyncProvider);
    final results = _results;

    return Scaffold(
      appBar: AppBar(
        title: const Text('New collection'),
        leading: BackButton(onPressed: () => context.go('/agent')),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              controller: _query,
              autofocus: true,
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(
                labelText: 'Find the saver',
                hintText: 'Name, phone, customer or account number',
                prefixIcon: Icon(Icons.search),
              ),
              onChanged: _onChanged,
              onSubmitted: _search,
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: OutlinedButton.icon(
              onPressed: _scan,
              icon: const Icon(Icons.qr_code_scanner),
              label: const Text('Scan card'),
            ),
          ),
          Expanded(
            child: switch (results) {
              null => _Hint(
                sync.saverCount == 0 && !sync.busy
                    ? 'No savers on this phone yet. Connect to the internet '
                          'and pull down on the home screen to download them.'
                    : 'Type at least part of a name, phone number, customer '
                          'number or account number.',
              ),
              [] => const _Hint(
                'No active saver matches. Check the spelling, or update the '
                'saver list from the home screen if they joined recently.',
              ),
              _ => ListView.separated(
                itemCount: results.length,
                separatorBuilder: (_, _) => const Divider(height: 1),
                itemBuilder: (_, i) => _SaverTile(results[i]),
              ),
            },
          ),
        ],
      ),
    );
  }
}

class _SaverTile extends StatelessWidget {
  const _SaverTile(this.saver);

  final LocalSaver saver;

  @override
  Widget build(BuildContext context) {
    final details = [
      saver.customerNumber ??
          (isLocalId(saver.id) ? 'New, not sent yet' : null),
      saver.phone,
      saver.area,
    ].whereType<String>().join(' · ');
    return ListTile(
      leading: CircleAvatar(child: Text(_initials(saver.fullName))),
      title: Text(saver.fullName),
      subtitle: details.isEmpty ? null : Text(details),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => context.go('/agent/collect/${saver.id}'),
    );
  }
}

String _initials(String name) {
  final parts = name.trim().split(RegExp(r'\s+'));
  final first = parts.first.isEmpty ? '?' : parts.first[0];
  final last = parts.length > 1 ? parts.last[0] : '';
  return (first + last).toUpperCase();
}

class _Hint extends StatelessWidget {
  const _Hint(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(24),
    child: Text(
      text,
      textAlign: TextAlign.center,
      style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
    ),
  );
}
