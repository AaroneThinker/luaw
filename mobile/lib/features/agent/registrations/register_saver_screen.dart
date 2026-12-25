import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../../../core/photos/photo_taker.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/phone.dart';
import '../../auth/auth_layout.dart' show FormError;
import '../collections/collections_repo.dart' show currenciesProvider;
import '../savers/saver_directory.dart';
import 'registrations_repo.dart';

/// Registers a saver in the field, online or not. [again] is a refused
/// registration to correct: the form starts filled in from it.
class RegisterSaverScreen extends ConsumerStatefulWidget {
  const RegisterSaverScreen({super.key, this.again});

  final String? again;

  @override
  ConsumerState<RegisterSaverScreen> createState() =>
      _RegisterSaverScreenState();
}

class _RegisterSaverScreenState extends ConsumerState<RegisterSaverScreen> {
  final _form = GlobalKey<FormState>();

  /// Made once, so a second tap can't register the saver twice.
  final _key = const Uuid().v4();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _nationalId = TextEditingController();
  final _area = TextEditingController();
  final _email = TextEditingController();
  final _kinName = TextEditingController();
  final _kinPhone = TextEditingController();
  final _kinRelationship = TextEditingController();

  /// In the order chosen; the first is the preferred one.
  List<String> _currencies = [];
  String? _photoPath;
  String? _idPhotoPath;
  String? _phoneTaken;
  String? _error;
  String? _refusedBecause;
  bool _busy = false;
  bool _registered = false;

  /// Read once: providers can't be read in [dispose].
  late final PhotoTaker _photos;

  @override
  void initState() {
    super.initState();
    _photos = ref.read(photoTakerProvider);
    if (widget.again != null) Future.microtask(_loadRefused);
  }

  Future<void> _loadRefused() async {
    final old = await ref.read(registrationProvider(widget.again!).future);
    if (old == null || !mounted) return;
    final d = old.draft;
    setState(() {
      _name.text = d.fullName;
      _phone.text = d.phone;
      _nationalId.text = d.nationalId ?? '';
      _area.text = d.area ?? '';
      _email.text = d.email ?? '';
      _kinName.text = d.nextOfKinName ?? '';
      _kinPhone.text = d.nextOfKinPhone ?? '';
      _kinRelationship.text = d.nextOfKinRelationship ?? '';
      _currencies = [...d.currencies];
      _photoPath = old.photoPath;
      _idPhotoPath = old.idPhotoPath;
      _refusedBecause = old.error;
    });
  }

  @override
  void dispose() {
    // Photos taken for a saver who wasn't registered after all.
    if (!_registered) {
      for (final p in [_photoPath, _idPhotoPath]) {
        if (p != null && p.contains(_key)) _photos.discard(p);
      }
    }
    for (final c in [
      _name,
      _phone,
      _nationalId,
      _area,
      _email,
      _kinName,
      _kinPhone,
      _kinRelationship,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _takePhoto({required bool idCard}) async {
    final photos = _photos;
    final path = await photos.take(idCard ? '${_key}_id' : '${_key}_photo');
    if (path == null || !mounted) return;
    final old = idCard ? _idPhotoPath : _photoPath;
    // A retake replaces this form's own photo; one reused from a refused
    // registration stays until that is removed.
    if (old != null && old != path && old.contains(_key)) photos.discard(old);
    setState(() => idCard ? _idPhotoPath = path : _photoPath = path);
  }

  Future<void> _submit() async {
    setState(() {
      _error = null;
      _phoneTaken = null;
    });
    if (!_form.currentState!.validate()) return;
    if (_currencies.isEmpty) {
      setState(() => _error = 'Choose at least one currency.');
      return;
    }
    final phone = normalizePhone(_phone.text)!;
    final existing = await ref.read(saverDirectoryProvider).byPhone(phone);
    if (existing != null) {
      final who = [
        existing.fullName,
        existing.customerNumber,
      ].whereType<String>().join(', ');
      setState(() => _phoneTaken = 'Already registered: $who');
      _form.currentState!.validate();
      return;
    }

    setState(() => _busy = true);
    try {
      await ref
          .read(registrationsRepoProvider)
          .register(
            key: _key,
            draft: RegistrationDraft(
              fullName: _name.text,
              phone: phone,
              currencies: _currencies,
              email: _email.text,
              nationalId: _nationalId.text,
              area: _area.text,
              nextOfKinName: _kinName.text,
              nextOfKinPhone: normalizePhone(_kinPhone.text),
              nextOfKinRelationship: _kinRelationship.text,
            ),
            photoPath: _photoPath,
            idPhotoPath: _idPhotoPath,
            replacing: widget.again,
          );
      _registered = true;
      if (mounted) context.go('/agent/registrations/$_key');
    } on RegistrationRefused catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final currencies = ref.watch(currenciesProvider).value;
    if (currencies != null && currencies.isNotEmpty && _currencies.isEmpty) {
      // Start with the first currency ticked; done after this frame.
      final first = currencies.containsKey('UGX')
          ? 'UGX'
          : currencies.keys.first;
      Future.microtask(() {
        if (mounted && _currencies.isEmpty) {
          setState(() => _currencies = [first]);
        }
      });
    }
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Register a saver')),
      // A scroll view, not a ListView: a ListView drops fields scrolled out
      // of sight, and the form only checks fields that are built.
      body: Form(
        key: _form,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_refusedBecause != null) ...[
                Card(
                  color: theme.colorScheme.errorContainer,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      'This registration was refused: $_refusedBecause\n'
                      'Correct it and send it again.',
                      style: TextStyle(
                        color: theme.colorScheme.onErrorContainer,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
              ],
              TextFormField(
                controller: _name,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(labelText: 'Full name'),
                validator: (v) {
                  final t = v?.trim() ?? '';
                  if (t.length < 2) return 'Enter the saver\'s full name';
                  if (t.length > 150) return 'At most 150 characters';
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'Phone number',
                  hintText: '0700 123 456',
                ),
                onChanged: (_) {
                  if (_phoneTaken != null) setState(() => _phoneTaken = null);
                },
                validator: (v) {
                  if (normalizePhone(v ?? '') == null) {
                    return 'Enter a phone number, like 0700 123 456';
                  }
                  return _phoneTaken;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _nationalId,
                textCapitalization: TextCapitalization.characters,
                decoration: const InputDecoration(
                  labelText: 'National ID number (optional)',
                ),
                validator: (v) {
                  final t = v?.trim() ?? '';
                  if (t.isNotEmpty && (t.length < 5 || t.length > 30)) {
                    return 'A national ID number has 5 to 30 characters';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _area,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(
                  labelText: 'Area (optional)',
                  hintText: 'Where the saver lives or works',
                ),
                validator: (v) {
                  final t = v?.trim() ?? '';
                  if (t.isNotEmpty && (t.length < 2 || t.length > 100)) {
                    return 'Between 2 and 100 characters';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(
                  labelText: 'Email (optional)',
                ),
                validator: (v) {
                  final t = v?.trim() ?? '';
                  if (t.isNotEmpty &&
                      !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(t)) {
                    return 'Enter a valid email, or leave it empty';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 24),
              Text('Savings accounts', style: theme.textTheme.titleSmall),
              const SizedBox(height: 4),
              if (currencies == null || currencies.isEmpty)
                const Text(
                  'No currencies on this phone yet. Connect to the internet and '
                  'pull down on the home screen first.',
                )
              else ...[
                Wrap(
                  spacing: 8,
                  children: [
                    for (final c in currencies.values)
                      FilterChip(
                        label: Text(c.code),
                        tooltip: c.name,
                        selected: _currencies.contains(c.code),
                        onSelected: (on) => setState(
                          () => on
                              ? _currencies = [..._currencies, c.code]
                              : _currencies = [
                                  for (final x in _currencies)
                                    if (x != c.code) x,
                                ],
                        ),
                      ),
                  ],
                ),
                if (_currencies.length > 1)
                  Text(
                    'Preferred: ${_currencies.first}',
                    style: theme.textTheme.bodySmall,
                  ),
              ],
              const SizedBox(height: 24),
              Text('Photos (optional)', style: theme.textTheme.titleSmall),
              _PhotoRow(
                label: "Saver's photo",
                path: _photoPath,
                onTake: _busy ? null : () => _takePhoto(idCard: false),
              ),
              _PhotoRow(
                label: 'National ID card',
                path: _idPhotoPath,
                onTake: _busy ? null : () => _takePhoto(idCard: true),
              ),
              const SizedBox(height: 16),
              Text('Next of kin (optional)', style: theme.textTheme.titleSmall),
              const SizedBox(height: 8),
              TextFormField(
                controller: _kinName,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(labelText: 'Name'),
                validator: (v) {
                  final t = v?.trim() ?? '';
                  if (t.isNotEmpty && (t.length < 2 || t.length > 150)) {
                    return 'Between 2 and 150 characters';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _kinPhone,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Phone number'),
                validator: (v) {
                  final t = v?.trim() ?? '';
                  if (t.isNotEmpty && normalizePhone(t) == null) {
                    return 'Enter a phone number, like 0700 123 456';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _kinRelationship,
                textCapitalization: TextCapitalization.sentences,
                inputFormatters: [LengthLimitingTextInputFormatter(50)],
                decoration: const InputDecoration(
                  labelText: 'Relationship',
                  hintText: 'Brother, mother, friend…',
                ),
                validator: (v) {
                  final t = v?.trim() ?? '';
                  if (t.length == 1) return 'At least 2 characters';
                  return null;
                },
              ),
              const SizedBox(height: 16),
              if (_error != null) FormError(_error!),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: _busy || currencies == null || currencies.isEmpty
                    ? null
                    : _submit,
                child: Text(_busy ? 'Registering…' : 'Register saver'),
              ),
              const SizedBox(height: 8),
              Text(
                'No signal? The registration is kept on this phone and sent '
                'later. You can still take the first deposit now.',
                style: theme.textTheme.bodySmall,
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PhotoRow extends StatelessWidget {
  const _PhotoRow({
    required this.label,
    required this.path,
    required this.onTake,
  });

  final String label;
  final String? path;
  final VoidCallback? onTake;

  @override
  Widget build(BuildContext context) {
    final fallback = Icon(
      path == null ? Icons.photo_camera_outlined : Icons.check_circle_outline,
    );
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: SizedBox(
        width: 48,
        height: 48,
        child: path == null
            ? fallback
            : ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: Image.file(
                  File(path!),
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => fallback,
                ),
              ),
      ),
      title: Text(label),
      subtitle: Text(path == null ? 'Not taken' : 'Taken'),
      trailing: TextButton(
        onPressed: onTake,
        child: Text(path == null ? 'Take photo' : 'Retake'),
      ),
    );
  }
}

/// Used by the home screen and the registration screen.
String registrationStatus(LocalRegistration r) => switch (r.state) {
  RegistrationState.waiting => 'Waiting to be sent',
  RegistrationState.refused => 'Refused: tap to see why',
  _ => r.customerNumber ?? 'Registered',
};
