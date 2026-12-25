import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api/api_client.dart';
import '../../core/utils/phone.dart';
import '../saver/saver_api.dart';
import 'auth_layout.dart';
import 'change_password_screen.dart' show passwordMax, passwordMin;

/// A phone number typed the local way becomes +256...; a username,
/// customer number or email is sent as typed.
String resetIdentifier(String input) {
  final typed = input.trim();
  if (RegExp(r'^[+\d][\d\s-]*$').hasMatch(typed)) {
    return normalizePhone(typed) ?? typed;
  }
  return typed;
}

/// Forgot password: a code by SMS, then a new password. It is also how a
/// saver registered by an Admin chooses their first password.
class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _form = GlobalKey<FormState>();
  final _identifier = TextEditingController();
  final _code = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();

  /// What the server said after sending a code; null until then.
  String? _sentMessage;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _identifier.dispose();
    _code.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    if (!_form.currentState!.validate()) return;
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

  Future<void> _request() => _run(() async {
    final message = await ref
        .read(publicApiProvider)
        .requestReset(resetIdentifier(_identifier.text));
    if (mounted) {
      setState(
        () => _sentMessage =
            message ?? 'If the details match an account, a code was sent.',
      );
    }
  });

  Future<void> _confirmReset() => _run(() async {
    await ref
        .read(publicApiProvider)
        .confirmReset(
          identifier: resetIdentifier(_identifier.text),
          code: _code.text.trim(),
          newPassword: _next.text,
        );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Password set. Sign in with it now.')),
    );
    context.go('/login');
  });

  @override
  Widget build(BuildContext context) {
    final sent = _sentMessage != null;
    return AuthLayout(
      title: 'Forgot password',
      subtitle: sent
          ? _sentMessage
          : 'We text a code to the phone number on your account. Registered '
                'by an Admin? This is how you choose your first password.',
      children: [
        Form(
          key: _form,
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  controller: _identifier,
                  enabled: !sent,
                  decoration: const InputDecoration(
                    labelText: 'Phone number, customer number or username',
                    helperText: 'For example 0700 123 456 or C000000123',
                  ),
                  autocorrect: false,
                  autofillHints: const [AutofillHints.username],
                  textInputAction: TextInputAction.done,
                  onFieldSubmitted: (_) => sent ? null : _request(),
                  validator: (v) => (v ?? '').trim().length < 3
                      ? 'Enter your phone number, customer number or username'
                      : null,
                ),
                if (sent) ...[
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _code,
                    decoration: const InputDecoration(
                      labelText: 'Code from the SMS',
                    ),
                    keyboardType: TextInputType.number,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                      LengthLimitingTextInputFormatter(6),
                    ],
                    validator: (v) => RegExp(r'^\d{6}$').hasMatch(v ?? '')
                        ? null
                        : 'Enter the 6 digits from the SMS',
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _next,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'New password',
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
                      labelText: 'New password again',
                    ),
                    autofillHints: const [AutofillHints.newPassword],
                    onFieldSubmitted: (_) => _confirmReset(),
                    validator: (v) => v == _next.text
                        ? null
                        : 'The two passwords are different',
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  FormError(_error!),
                ],
                const SizedBox(height: 24),
                if (!sent)
                  FilledButton(
                    onPressed: _busy ? null : _request,
                    child: Text(_busy ? 'Sending…' : 'Text me a code'),
                  )
                else ...[
                  FilledButton(
                    onPressed: _busy ? null : _confirmReset,
                    child: Text(_busy ? 'Saving…' : 'Set password'),
                  ),
                  const SizedBox(height: 8),
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () => setState(() {
                            _sentMessage = null;
                            _error = null;
                            _code.clear();
                          }),
                    child: const Text('No code? Send another'),
                  ),
                ],
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _busy ? null : () => context.go('/login'),
                  child: const Text('Back to sign in'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
