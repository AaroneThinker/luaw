import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth/models.dart';
import '../../core/auth/session.dart';
import 'auth_layout.dart';

/// Sign in with a username or email and password. Staff on a phone or
/// terminal that isn't linked yet also enter the setup code.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _identifier = TextEditingController();
  final _password = TextEditingController();
  final _code = TextEditingController();
  bool _showCode = false;
  bool _busy = false;
  bool _hidePassword = true;
  String? _error;

  @override
  void dispose() {
    _identifier.dispose();
    _password.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(sessionProvider.notifier)
          .signIn(
            _identifier.text,
            _password.text,
            setupCode: _showCode ? _code.text : null,
          );
    } on SignInProblem catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        if (e.needsSetupCode) _showCode = true;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final notice = session is SignedOut ? session.message : null;
    final linked = ref.read(sessionProvider.notifier).hasLinkedDevice;

    return AuthLayout(
      title: 'Sign in',
      subtitle: linked
          ? 'This device is linked. Sign in with your password.'
          : null,
      children: [
        Form(
          key: _form,
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (notice != null && _error == null) ...[
                  FormError(notice),
                  const SizedBox(height: 16),
                ],
                TextFormField(
                  controller: _identifier,
                  decoration: const InputDecoration(
                    labelText: 'Username or email',
                    helperText:
                        'Registered by an Admin? Your username is your '
                        'customer number.',
                    helperMaxLines: 2,
                  ),
                  autofillHints: const [AutofillHints.username],
                  autocorrect: false,
                  textInputAction: TextInputAction.next,
                  validator: (v) => (v ?? '').trim().isEmpty
                      ? 'Enter your username or email'
                      : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _password,
                  obscureText: _hidePassword,
                  decoration: InputDecoration(
                    labelText: 'Password',
                    suffixIcon: IconButton(
                      tooltip: _hidePassword
                          ? 'Show password'
                          : 'Hide password',
                      icon: Icon(
                        _hidePassword ? Icons.visibility : Icons.visibility_off,
                      ),
                      onPressed: () =>
                          setState(() => _hidePassword = !_hidePassword),
                    ),
                  ),
                  autofillHints: const [AutofillHints.password],
                  textInputAction: _showCode
                      ? TextInputAction.next
                      : TextInputAction.done,
                  onFieldSubmitted: (_) => _showCode ? null : _submit(),
                  validator: (v) =>
                      (v ?? '').isEmpty ? 'Enter your password' : null,
                ),
                if (_showCode) ...[
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _code,
                    decoration: const InputDecoration(
                      labelText: 'Setup code',
                      helperText:
                          'The 8-character code the Super Admin gave you for '
                          'this phone or terminal.',
                      helperMaxLines: 2,
                    ),
                    textCapitalization: TextCapitalization.characters,
                    autocorrect: false,
                    inputFormatters: [
                      FilteringTextInputFormatter.allow(
                        RegExp(r'[A-Za-z0-9 -]'),
                      ),
                      LengthLimitingTextInputFormatter(10),
                    ],
                    onFieldSubmitted: (_) => _submit(),
                    validator: (v) {
                      final code = (v ?? '').replaceAll(RegExp(r'[\s-]'), '');
                      return code.length == 8
                          ? null
                          : 'Enter the 8-character setup code';
                    },
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  FormError(_error!),
                ],
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : _submit,
                  child: Text(_busy ? 'Signing in…' : 'Sign in'),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _busy
                      ? null
                      : () => context.go('/forgot-password'),
                  child: const Text('Forgot password or first time?'),
                ),
                if (!linked)
                  TextButton(
                    onPressed: _busy ? null : () => context.go('/sign-up'),
                    child: const Text('New saver? Sign up'),
                  ),
                if (!_showCode) ...[
                  TextButton(
                    onPressed: () => setState(() => _showCode = true),
                    child: Text(
                      linked
                          ? 'Link this device again with a new setup code'
                          : 'Staff: first time on this phone or terminal?',
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}
