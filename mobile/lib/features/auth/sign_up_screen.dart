import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../../core/api/api_client.dart';
import '../../core/photos/photo_row.dart';
import '../../core/photos/photo_taker.dart';
import '../../core/utils/phone.dart';
import '../saver/saver_api.dart';
import 'auth_layout.dart';
import 'change_password_screen.dart' show passwordMax, passwordMin;

/// The account opened at sign-up when the currency list can't be had, and
/// the one ticked first when it can.
const signUpCurrency = 'UGX';

/// The API's username rule (backend `patterns.ts`).
final usernamePattern = RegExp(r'^[a-z0-9._]{3,50}$');

/// A saver signs up from the app. The sign-up waits for the office to
/// approve it; meanwhile they confirm their phone with a code.
class SignUpScreen extends ConsumerStatefulWidget {
  const SignUpScreen({super.key});

  @override
  ConsumerState<SignUpScreen> createState() => _SignUpScreenState();
}

class _SignUpScreenState extends ConsumerState<SignUpScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _username = TextEditingController();
  final _email = TextEditingController();
  final _nationalId = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  final _code = TextEditingController();

  /// Names this form's photo files.
  final _key = const Uuid().v4();
  late final PhotoTaker _photos;
  String? _photoPath;
  String? _idPhotoPath;

  SignUp? _signUp;
  String? _sentTo;
  bool _phoneConfirmed = false;

  /// Photos the server didn't take, said once the sign-up is in.
  String? _photoNote;

  /// Currencies ticked; null until the saver changes them.
  List<String>? _chosen;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _photos = ref.read(photoTakerProvider);
  }

  @override
  void dispose() {
    for (final c in [
      _name,
      _phone,
      _username,
      _email,
      _nationalId,
      _password,
      _confirm,
      _code,
    ]) {
      c.dispose();
    }
    _photos
      ..discard(_photoPath)
      ..discard(_idPhotoPath);
    super.dispose();
  }

  Future<void> _take({required bool idCard}) async {
    final path = await _photos.take(idCard ? '${_key}_id' : '${_key}_photo');
    if (path == null || !mounted) return;
    setState(() => idCard ? _idPhotoPath = path : _photoPath = path);
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => _error = apiErrorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Map<String, dynamic> _body() {
    String? optional(TextEditingController c) =>
        c.text.trim().isEmpty ? null : c.text.trim();
    return {
      'fullName': _name.text.trim(),
      'phone': normalizePhone(_phone.text),
      'username': _username.text.trim().toLowerCase(),
      'email': ?optional(_email),
      'nationalId': ?optional(_nationalId),
      'password': _password.text,
      'currencies': _currencies(_offered()),
    };
  }

  /// Active currencies from the server; empty while loading or offline.
  List<String> _offered() => ref.read(signUpCurrenciesProvider).value ?? [];

  /// What sign-up opens accounts in. The first is the preferred one.
  List<String> _currencies(List<String> offered) {
    final chosen = _chosen?.where(offered.contains).toList();
    if (chosen != null && chosen.isNotEmpty) return chosen;
    if (offered.isEmpty || offered.contains(signUpCurrency)) {
      return [signUpCurrency];
    }
    return [offered.first];
  }

  void _toggle(List<String> offered, String code, bool on) {
    final now = _currencies(offered);
    // One account at least: the last one ticked stays ticked.
    if (!on && now.length == 1) return;
    setState(
      () => _chosen = on
          ? [...now, code]
          : [
              for (final c in now)
                if (c != code) c,
            ],
    );
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    await _run(() async {
      final api = ref.read(publicApiProvider);
      final signUp = await api.signUp(_body());
      final failed = <String>[];
      for (final (kind, path, label) in [
        ('photo', _photoPath, 'your photo'),
        ('id-photo', _idPhotoPath, 'your ID card'),
      ]) {
        if (path == null) continue;
        try {
          await api.uploadSignUpPhoto(signUp.id, kind, path);
        } catch (_) {
          failed.add(label);
        }
      }
      await _photos.discard(_photoPath);
      await _photos.discard(_idPhotoPath);
      if (!mounted) return;
      setState(() {
        _photoPath = _idPhotoPath = null;
        _signUp = signUp;
        _sentTo = signUp.code.sentTo;
        _photoNote = failed.isEmpty
            ? null
            : "We couldn't send ${failed.join(' or ')}. Bring your national "
                  'ID to the office instead.';
      });
    });
  }

  Future<void> _confirmPhone() async {
    final code = _code.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _error = 'Enter the 6 digits from the SMS');
      return;
    }
    await _run(() async {
      await ref.read(publicApiProvider).confirmSignUpPhone(_signUp!.id, code);
      if (mounted) setState(() => _phoneConfirmed = true);
    });
  }

  Future<void> _resend() => _run(() async {
    final sent = await ref
        .read(publicApiProvider)
        .resendSignUpCode(_signUp!.id);
    if (mounted) setState(() => _sentTo = sent.sentTo ?? _sentTo);
  });

  @override
  Widget build(BuildContext context) {
    if (_signUp != null) return _afterSignUp(context);
    final offered = ref.watch(signUpCurrenciesProvider).value ?? const [];
    final chosen = _currencies(offered);
    final choose = offered.length > 1;
    return AuthLayout(
      title: 'Sign up',
      subtitle: choose
          ? 'The office checks your details and approves your account.'
          : 'The office checks your details and approves your account. Your '
                'savings account opens in ${chosen.first}.',
      children: [
        Form(
          key: _form,
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  controller: _name,
                  decoration: const InputDecoration(labelText: 'Full name'),
                  textCapitalization: TextCapitalization.words,
                  autofillHints: const [AutofillHints.name],
                  validator: (v) {
                    final n = (v ?? '').trim().length;
                    return n < 2 || n > 150 ? 'Enter your full name' : null;
                  },
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _phone,
                  decoration: const InputDecoration(
                    labelText: 'Phone number',
                    helperText: 'We text a code to check it, e.g. 0700 123 456',
                  ),
                  keyboardType: TextInputType.phone,
                  autofillHints: const [AutofillHints.telephoneNumber],
                  validator: (v) => normalizePhone(v ?? '') == null
                      ? 'Enter a phone number like 0700 123 456'
                      : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _username,
                  decoration: const InputDecoration(
                    labelText: 'Username',
                    helperText:
                        'You sign in with it. Letters, digits, dot or '
                        'underscore.',
                    helperMaxLines: 2,
                  ),
                  autocorrect: false,
                  autofillHints: const [AutofillHints.newUsername],
                  validator: (v) =>
                      usernamePattern.hasMatch((v ?? '').trim().toLowerCase())
                      ? null
                      : 'Use 3 to 50 letters, digits, dots or underscores',
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _email,
                  decoration: const InputDecoration(
                    labelText: 'Email (optional)',
                  ),
                  keyboardType: TextInputType.emailAddress,
                  autocorrect: false,
                  autofillHints: const [AutofillHints.email],
                  validator: (v) {
                    final e = (v ?? '').trim();
                    return e.isEmpty || RegExp(r'^\S+@\S+\.\S+$').hasMatch(e)
                        ? null
                        : 'Enter an email like name@example.com';
                  },
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _nationalId,
                  decoration: const InputDecoration(
                    labelText: 'National ID number (optional)',
                  ),
                  textCapitalization: TextCapitalization.characters,
                  autocorrect: false,
                  validator: (v) {
                    final n = (v ?? '').trim().length;
                    return n == 0 || (n >= 5 && n <= 30)
                        ? null
                        : 'Use 5 to 30 characters';
                  },
                ),
                const SizedBox(height: 8),
                PhotoRow(
                  label: 'Your photo (optional)',
                  path: _photoPath,
                  onTake: _busy ? null : () => _take(idCard: false),
                ),
                PhotoRow(
                  label: 'National ID card (optional)',
                  path: _idPhotoPath,
                  onTake: _busy ? null : () => _take(idCard: true),
                ),
                if (choose) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Save in',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final code in offered)
                        FilterChip(
                          label: Text(code),
                          selected: chosen.contains(code),
                          onSelected: _busy
                              ? null
                              : (on) => _toggle(offered, code, on),
                        ),
                    ],
                  ),
                  if (chosen.length > 1) ...[
                    const SizedBox(height: 4),
                    Text(
                      'An account in each. Preferred: ${chosen.first}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                  const SizedBox(height: 8),
                ],
                const SizedBox(height: 8),
                TextFormField(
                  controller: _password,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    helperText: 'At least $passwordMin characters',
                  ),
                  autofillHints: const [AutofillHints.newPassword],
                  validator: (v) => (v ?? '').length < passwordMin
                      ? 'Use at least $passwordMin characters'
                      : (v ?? '').length > passwordMax
                      ? 'Use at most $passwordMax characters'
                      : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _confirm,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Password again',
                  ),
                  autofillHints: const [AutofillHints.newPassword],
                  validator: (v) => v == _password.text
                      ? null
                      : 'The two passwords are different',
                ),
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  FormError(_error!),
                ],
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : _submit,
                  child: Text(_busy ? 'Sending…' : 'Sign up'),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _busy ? null : () => context.go('/login'),
                  child: const Text('I have an account: sign in'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  /// The phone check, then what happens next.
  Widget _afterSignUp(BuildContext context) {
    if (_phoneConfirmed) {
      return AuthLayout(
        title: 'Thank you',
        subtitle:
            'Your phone is confirmed. The office checks your details and '
            'approves your account; then sign in with '
            '${_username.text.trim().toLowerCase()} and your password. Until '
            'then, signing in says your registration is waiting for approval.',
        children: [
          if (_photoNote != null) ...[
            Text(_photoNote!),
            const SizedBox(height: 16),
          ],
          FilledButton(
            onPressed: () => context.go('/login'),
            child: const Text('Back to sign in'),
          ),
        ],
      );
    }
    return AuthLayout(
      title: 'Confirm your phone',
      subtitle:
          'We sent a code${_sentTo == null ? '' : ' to $_sentTo'}. Enter it '
          'here. It works for 10 minutes.',
      children: [
        if (_photoNote != null) ...[
          Text(_photoNote!),
          const SizedBox(height: 16),
        ],
        TextField(
          controller: _code,
          decoration: const InputDecoration(labelText: 'Code from the SMS'),
          keyboardType: TextInputType.number,
          autofillHints: const [AutofillHints.oneTimeCode],
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(6),
          ],
          onSubmitted: (_) => _busy ? null : _confirmPhone(),
        ),
        if (_error != null) ...[const SizedBox(height: 16), FormError(_error!)],
        const SizedBox(height: 24),
        FilledButton(
          onPressed: _busy ? null : _confirmPhone,
          child: Text(_busy ? 'Checking…' : 'Confirm'),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: _busy ? null : _resend,
          child: const Text('Send another code'),
        ),
        TextButton(
          onPressed: _busy ? null : () => context.go('/login'),
          child: const Text('Skip this step'),
        ),
      ],
    );
  }
}
