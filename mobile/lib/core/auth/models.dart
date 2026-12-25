/// Who is signed in, and how the session stands.
library;

enum Role {
  superAdmin('SUPER_ADMIN'),
  admin('ADMIN'),
  saver('SAVER');

  const Role(this.code);
  final String code;

  static Role parse(String code) =>
      Role.values.firstWhere((r) => r.code == code, orElse: () => Role.saver);

  /// Staff work in the field and sign in on a linked device.
  bool get isStaff => this != Role.saver;
}

/// GET /auth/me
class Me {
  const Me({
    required this.id,
    required this.role,
    required this.fullName,
    required this.username,
    required this.phone,
    required this.mustChangePassword,
    required this.hasPin,
    this.email,
    this.phoneVerified = false,
  });

  factory Me.fromJson(Map<String, dynamic> json) => Me(
    id: json['id'] as String,
    role: Role.parse(json['role'] as String),
    fullName: json['fullName'] as String,
    username: json['username'] as String?,
    phone: json['phone'] as String?,
    mustChangePassword: json['mustChangePassword'] as bool? ?? false,
    hasPin: json['pinSetAt'] != null,
    email: json['email'] as String?,
    phoneVerified: json['phoneVerifiedAt'] != null,
  );

  final String id;
  final Role role;
  final String fullName;
  final String? username;
  final String? phone;

  /// On a temporary password: they choose their own before anything else.
  final bool mustChangePassword;
  final bool hasPin;
  final String? email;

  /// The phone was confirmed with an SMS code.
  final bool phoneVerified;

  String get firstName => fullName.trim().split(RegExp(r'\s+')).first;
}

/// Where the app stands. The router shows the screen for each.
sealed class SessionState {
  const SessionState();
}

/// Reading what was kept from last time.
class SessionLoading extends SessionState {
  const SessionLoading();
}

class SignedOut extends SessionState {
  const SignedOut({this.message});

  /// Why, when the app signed them out itself (an expired session, say).
  final String? message;
}

/// A staff device whose session locked (15 minutes without use, or the app
/// restarted): unlock with the PIN, or sign in with the password again.
class Locked extends SessionState {
  const Locked({this.name, this.message});

  final String? name;
  final String? message;
}

class SignedIn extends SessionState {
  const SignedIn(this.me, {this.mustSetPin = false});

  final Me me;

  /// An Admin on a linked device without a PIN yet: nothing else works
  /// until they choose one.
  final bool mustSetPin;
}

/// Sign-in refused, with what to do about it.
class SignInProblem implements Exception {
  const SignInProblem(this.message, {this.needsSetupCode = false});

  final String message;

  /// Staff on a device that isn't linked: they need the setup code.
  final bool needsSetupCode;

  @override
  String toString() => message;
}
